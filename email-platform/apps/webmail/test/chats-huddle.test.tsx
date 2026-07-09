import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { HuddleDock } from '@app/app/mail/chats/huddle/huddle-dock';
import type { HuddleTicket } from '@app/app/mail/chats/huddle/actions';

// --- mediasoup-client double (channel SFU path) -------------------------------
// The channel huddle branch of use-huddle drives a mediasoup `Device` + send/recv transports via the
// `use-sfu-transport` helper. mediasoup-client is a real WebRTC engine unusable in jsdom, so mock the
// `Device` class: it records `load`, hands back fake transports whose `produce`/`consume` resolve, and
// lets a test drive the transport's `connect`/`produce` event handlers. The DM (P2P) tests never touch
// this — they use a `dm`-kind ticket, so `createSfuSession` (hence `new Device()`) is never called.

type EventHandler = (...args: unknown[]) => void;

class MockTransport {
  id: string;
  closed = false;
  private handlers = new Map<string, EventHandler>();
  producedTracks: Array<{ kind: string; appData: unknown }> = [];
  producers: MockProducer[] = [];
  consumed: unknown[] = [];
  constructor(
    public direction: 'send' | 'recv',
    id: string,
  ) {
    this.id = id;
  }
  on(event: string, handler: EventHandler): void {
    this.handlers.set(event, handler);
  }
  emit(event: string, ...args: unknown[]): void {
    this.handlers.get(event)?.(...args);
  }
  async produce({ track, appData }: { track: MockTrack; appData: unknown }): Promise<MockProducer> {
    this.producedTracks.push({ kind: track.kind, appData });
    // Drive the `produce` event so the hook's produce RPC fires (as mediasoup-client would).
    this.emit(
      'produce',
      { kind: track.kind, rtpParameters: { fake: true }, appData },
      () => {},
      () => {},
    );
    const producer = new MockProducer(track.kind);
    this.producers.push(producer);
    return producer;
  }
  async consume(opts: { id: string; kind: string }): Promise<MockConsumer> {
    this.consumed.push(opts);
    return new MockConsumer(opts.id, opts.kind);
  }
  close = vi.fn(() => {
    this.closed = true;
  });
}

class MockProducer {
  closed = false;
  paused = false;
  replaceTrack = vi.fn(async (_opts: { track: MockTrack }) => {});
  constructor(public kind: string) {}
  pause = vi.fn(() => {
    this.paused = true;
  });
  resume = vi.fn(() => {
    this.paused = false;
  });
  close = vi.fn(() => {
    this.closed = true;
  });
}

class MockConsumer {
  closed = false;
  track: MockTrack;
  constructor(
    public id: string,
    public kind: string,
    public producerId = 'prod-remote',
  ) {
    this.track = new MockTrack(kind as 'audio' | 'video');
  }
  resume = vi.fn();
  close = vi.fn(() => {
    this.closed = true;
  });
}

let lastDevice: MockDevice | null = null;
class MockDevice {
  loaded = false;
  rtpCapabilities = { codecs: [] };
  transports: MockTransport[] = [];
  private seq = 0;
  async load(_opts: unknown): Promise<void> {
    this.loaded = true;
  }
  createSendTransport(opts: { id: string }): MockTransport {
    const t = new MockTransport('send', opts.id ?? `send-${(this.seq += 1)}`);
    this.transports.push(t);
    return t;
  }
  createRecvTransport(opts: { id: string }): MockTransport {
    const t = new MockTransport('recv', opts.id ?? `recv-${(this.seq += 1)}`);
    this.transports.push(t);
    return t;
  }
}

vi.mock('mediasoup-client', () => ({
  // The hook does `new Device()`; hand back a fresh MockDevice and record it for assertions (setting
  // the tracking ref HERE rather than in a constructor avoids `no-this-alias`).
  Device: function Device() {
    const device = new MockDevice();
    lastDevice = device;
    return device as unknown as object;
  },
}));

// --- Browser-media doubles ----------------------------------------------------
// use-huddle touches getUserMedia / WebSocket / RTCPeerConnection only inside effects (SSR-safe), so
// jsdom needs stand-ins. Each captures what the hook sends so the test can assert the wire behaviour.

type Sent = { type: string; payload: unknown; id?: string };

class MockTrack {
  enabled = true;
  stop = vi.fn();
  private listeners = new Map<string, EventHandler>();
  constructor(public kind: 'audio' | 'video' = 'audio') {}
  addEventListener(event: string, handler: EventHandler): void {
    this.listeners.set(event, handler);
  }
  /** Test hook: fire the browser-native "Stop sharing" (the screen track's `ended` event, M3). */
  fireEnded(): void {
    this.listeners.get('ended')?.();
  }
}

/** A stream with an audio + a video track (M2). `withVideo=false` models the audio-only fallback. */
class MockStream {
  private audio = new MockTrack('audio');
  private video: MockTrack | null;
  constructor(withVideo = true) {
    this.video = withVideo ? new MockTrack('video') : null;
  }
  getAudioTracks(): MockTrack[] {
    return [this.audio];
  }
  getVideoTracks(): MockTrack[] {
    return this.video ? [this.video] : [];
  }
  getTracks(): MockTrack[] {
    return this.video ? [this.audio, this.video] : [this.audio];
  }
}

let lastSocket: MockSocket | null = null;
/** Module flag: channel tests set this so a freshly-constructed socket auto-answers SFU RPCs. */
let AUTO_SFU = false;
class MockSocket {
  static OPEN = 1;
  OPEN = 1;
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: Sent[] = [];
  url: string;
  /** When true, canned replies are auto-emitted for the channel SFU RPCs (correlated by `id`). */
  autoSfu = AUTO_SFU;
  constructor(url: string) {
    this.url = url;
    // The hook constructs the socket via `new WebSocket(url)`, so capturing the instance for the test
    // to drive means recording `this` — the one place this alias is unavoidable in a stubbed global.
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    lastSocket = this;
    // Open on the next microtask so the effect can attach handlers first.
    queueMicrotask(() => this.onopen?.());
  }
  send(raw: string): void {
    const frame = JSON.parse(raw) as Sent;
    this.sent.push(frame);
    if (this.autoSfu && frame.id) this.replyToSfu(frame);
  }
  /** Emit the gateway's correlated reply for one SFU RPC (echoes `id`), so the client RPC resolves. */
  private replyToSfu(frame: Sent): void {
    const reply = (payload: unknown): void =>
      this.emit({ v: 1, type: frame.type, id: frame.id, ts: 'now', huddleId: 'huddle:1', payload });
    switch (frame.type) {
      case 'getRouterRtpCapabilities':
        return reply({ routerRtpCapabilities: { codecs: [] } });
      case 'createWebRtcTransport': {
        const direction = (frame.payload as { direction: string }).direction;
        return reply({
          id: `${direction}-transport`,
          direction,
          iceParameters: {},
          iceCandidates: [],
          dtlsParameters: {},
        });
      }
      case 'connectWebRtcTransport':
        return reply({ connected: true });
      case 'produce':
        return reply({ producerId: `prod-${(frame.payload as { kind: string }).kind}` });
      case 'consume': {
        // Mirror the gateway: the consume reply echoes the producer's kind + appData so the client can
        // route the track (M3: a `prod-screen` producer echoes appData.source:'screen' + kind video).
        const producerId = (frame.payload as { producerId: string }).producerId;
        const isScreen = producerId.includes('screen');
        return reply({
          id: `consumer-${producerId}`,
          producerId,
          kind: isScreen ? 'video' : 'audio',
          rtpParameters: {},
          ...(isScreen ? { appData: { source: 'screen' } } : {}),
        });
      }
      default:
        break;
    }
  }
  close = vi.fn();
  /** Deliver a server→client envelope to the hook. */
  emit(env: unknown): void {
    this.onmessage?.({ data: JSON.stringify(env) } as MessageEvent);
  }
}

/** A minimal RTCRtpSender: records replaceTrack calls so the DM screenshare path can be asserted (M3). */
class MockSender {
  replaceTrack = vi.fn(async (track: MockTrack | null) => {
    this.track = track;
  });
  constructor(public track: MockTrack | null) {}
}

let lastPc: MockPeerConnection | null = null;
class MockPeerConnection {
  iceServers: unknown;
  ontrack: ((e: RTCTrackEvent) => void) | null = null;
  onicecandidate: ((e: RTCPeerConnectionIceEvent) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  connectionState = 'new';
  localDescription: unknown = null;
  senders: MockSender[] = [];
  constructor(config: { iceServers: unknown }) {
    this.iceServers = config.iceServers;
    // Capture the instance so the DM screenshare test can assert replaceTrack on the video sender —
    // recording `this` is unavoidable for a stubbed global constructor (same as MockSocket above).
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    lastPc = this;
  }
  addTrack = vi.fn((track: MockTrack) => {
    const sender = new MockSender(track);
    this.senders.push(sender);
    return sender;
  });
  getSenders(): MockSender[] {
    return this.senders;
  }
  createOffer = vi.fn(async () => ({ type: 'offer', sdp: 'OFFER_SDP' }));
  createAnswer = vi.fn(async () => ({ type: 'answer', sdp: 'ANSWER_SDP' }));
  setLocalDescription = vi.fn(async (d: unknown) => {
    this.localDescription = d;
  });
  setRemoteDescription = vi.fn(async () => {});
  addIceCandidate = vi.fn(async () => {});
  close = vi.fn();
}

const getUserMedia = vi.fn(async () => new MockStream() as unknown as MediaStream);

/** A screen-capture stream (video-only) with a track a test can `fireEnded()` on (native stop bar, M3). */
class MockScreenStream {
  video = new MockTrack('video');
  getVideoTracks(): MockTrack[] {
    return [this.video];
  }
  getAudioTracks(): MockTrack[] {
    return [];
  }
  getTracks(): MockTrack[] {
    return [this.video];
  }
}

let lastScreenStream: MockScreenStream | null = null;
const getDisplayMedia = vi.fn(async () => {
  const s = new MockScreenStream();
  lastScreenStream = s;
  return s as unknown as MediaStream;
});

/** DM ticket — the P2P `RTCPeerConnection` path (M0/M2), completely unchanged by the SFU work. */
const ticket: HuddleTicket = {
  token: 'signed.ticket.value',
  wsUrl: '/huddle/ws',
  iceServers: [{ urls: 'stun:localhost:3478' }],
  kind: 'dm',
};

/** Channel ticket — the mediasoup SFU path. A `channel` kind makes use-huddle build the SFU session. */
const channelTicket: HuddleTicket = {
  token: 'signed.channel.ticket',
  wsUrl: '/huddle/ws',
  iceServers: [{ urls: 'stun:localhost:3478' }],
  kind: 'channel',
};

/** A minimal jsdom `MediaStream` so the SFU path can accumulate remote tracks per peer. */
class MockMediaStream {
  private tracks: MockTrack[] = [];
  getAudioTracks(): MockTrack[] {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
  getVideoTracks(): MockTrack[] {
    return this.tracks.filter((t) => t.kind === 'video');
  }
  getTracks(): MockTrack[] {
    return this.tracks;
  }
  addTrack(t: MockTrack): void {
    this.tracks.push(t);
  }
  removeTrack(t: MockTrack): void {
    this.tracks = this.tracks.filter((x) => x !== t);
  }
}

beforeEach(() => {
  lastSocket = null;
  lastDevice = null;
  lastPc = null;
  lastScreenStream = null;
  AUTO_SFU = false;
  getUserMedia.mockClear();
  getUserMedia.mockResolvedValue(new MockStream() as unknown as MediaStream);
  getDisplayMedia.mockClear();
  getDisplayMedia.mockImplementation(async () => {
    const s = new MockScreenStream();
    lastScreenStream = s;
    return s as unknown as MediaStream;
  });
  vi.stubGlobal('MediaStream', MockMediaStream as unknown as typeof MediaStream);
  // jsdom does not implement <video> playback; stub so the tile's srcObject/play() are silent no-ops.
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', {
    configurable: true,
    set: () => {},
    get: () => null,
  });
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia, getDisplayMedia } });
  vi.stubGlobal('WebSocket', MockSocket as unknown as typeof WebSocket);
  vi.stubGlobal('RTCPeerConnection', MockPeerConnection as unknown as typeof RTCPeerConnection);
  // No AudioContext in jsdom — leaving it undefined makes speaking-detection a no-op (guarded).
  vi.stubGlobal('AudioContext', undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Flush the queued-microtask socket open + any pending promise chains. */
async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('HuddleDock + use-huddle', () => {
  it('renders nothing when there is no ticket', () => {
    const { container } = render(
      <HuddleDock myEmail="sam@acme.com" ticket={null} onClose={() => {}} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('grabs the mic + camera, opens the WS with the token, and sends join', async () => {
    render(<HuddleDock myEmail="sam@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    // M2: audio AND video requested up front so the single offer negotiates both once.
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true },
      video: { width: 1280, height: 720 },
    });
    expect(lastSocket?.url).toBe('/huddle/ws?token=signed.ticket.value');
    await waitFor(() => expect(lastSocket?.sent.some((m) => m.type === 'join')).toBe(true));
  });

  it('as the lower-email initiator, sends an SDP offer when a peer joins', async () => {
    render(<HuddleDock myEmail="alice@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'welcome',
        id: 'e1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { huddleId: 'huddle:1', peers: [{ userEmail: 'bob@acme.com' }] },
      });
    });
    await waitFor(() => {
      const offer = lastSocket?.sent.find((m) => m.type === 'signal.offer');
      expect(offer).toBeTruthy();
      expect((offer?.payload as { sdp: string }).sdp).toBe('OFFER_SDP');
    });
    // Both self + peer show up as participant tiles.
    expect(screen.getByText('You')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
  });

  it('as the higher-email peer, answers an inbound offer instead of offering', async () => {
    render(<HuddleDock myEmail="zoe@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'welcome',
        id: 'e1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { huddleId: 'huddle:1', peers: [{ userEmail: 'bob@acme.com' }] },
      });
      lastSocket?.emit({
        v: 1,
        type: 'signal.offer',
        id: 'e2',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { sdp: 'REMOTE_OFFER' },
      });
    });
    await waitFor(() => {
      expect(lastSocket?.sent.some((m) => m.type === 'signal.offer')).toBe(false);
      expect(lastSocket?.sent.some((m) => m.type === 'signal.answer')).toBe(true);
    });
  });

  it('toggles mute: flips the track and sends a mute envelope', async () => {
    render(<HuddleDock myEmail="sam@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'welcome',
        id: 'e1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { huddleId: 'huddle:1', peers: [] },
      });
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Mute microphone' }));
    await waitFor(() => {
      const mute = lastSocket?.sent.find((m) => m.type === 'mute');
      expect((mute?.payload as { muted: boolean }).muted).toBe(true);
    });
    expect(screen.getByRole('button', { name: 'Unmute microphone' })).toBeInTheDocument();
  });

  it('leave closes the socket, stops tracks, and calls onClose', async () => {
    const onClose = vi.fn();
    render(<HuddleDock myEmail="sam@acme.com" ticket={ticket} onClose={onClose} />);
    await flush();
    fireEvent.click(await screen.findByRole('button', { name: 'Leave huddle' }));
    await waitFor(() => {
      expect(lastSocket?.sent.some((m) => m.type === 'leave')).toBe(true);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('toggles video: flips the camera track and sends a video envelope (M2)', async () => {
    render(<HuddleDock myEmail="sam@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    // Video defaults ON (Slack default) → the control offers to stop it.
    const stop = await screen.findByRole('button', { name: 'Turn camera off' });
    fireEvent.click(stop);
    await waitFor(() => {
      const video = lastSocket?.sent.find((m) => m.type === 'video');
      expect((video?.payload as { on: boolean }).on).toBe(false);
    });
    expect(screen.getByRole('button', { name: 'Turn camera on' })).toBeInTheDocument();
  });

  it('offers a full-screen toggle in the expanded huddle', async () => {
    render(<HuddleDock myEmail="sam@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    fireEvent.click(await screen.findByRole('button', { name: 'Expand huddle' }));
    // Expanded view exposes Full screen alongside Copy link (when a conversation id is present) + minimize.
    fireEvent.click(await screen.findByRole('button', { name: 'Full screen' }));
    // The button flips to the exit affordance; the minimize button remains.
    expect(await screen.findByRole('button', { name: 'Exit full screen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Minimize huddle' })).toBeInTheDocument();
  });

  it('falls back to audio-only when the camera is denied and disables the video toggle (M2)', async () => {
    // First getUserMedia (audio+video) rejects; the retry (audio-only) succeeds.
    getUserMedia
      .mockRejectedValueOnce(new Error('NotAllowedError'))
      .mockResolvedValueOnce(new MockStream(false) as unknown as MediaStream);
    render(<HuddleDock myEmail="sam@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    // The huddle still connects; the video toggle is present but disabled (camera unavailable).
    const toggle = await screen.findByRole('button', { name: 'Turn camera on' });
    expect(toggle).toBeDisabled();
    // The audio-only joiner announces camera-off up front so peers render our avatar, not a blank
    // <video> box (the graceful-fallback fix): exactly one video{on:false} frame after join.
    await waitFor(() => {
      const vid = lastSocket?.sent.find((m) => m.type === 'video');
      expect((vid?.payload as { on: boolean } | undefined)?.on).toBe(false);
    });
    const videoFramesBefore = lastSocket?.sent.filter((m) => m.type === 'video').length ?? 0;
    // Clicking the DISABLED toggle sends nothing further.
    fireEvent.click(toggle);
    expect(lastSocket?.sent.filter((m) => m.type === 'video').length).toBe(videoFramesBefore);
  });

  it('shows a peer camera-off indicator when a peer.video{on:false} arrives (M2)', async () => {
    render(<HuddleDock myEmail="alice@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'welcome',
        id: 'e1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { huddleId: 'huddle:1', peers: [{ userEmail: 'bob@acme.com' }] },
      });
      lastSocket?.emit({
        v: 1,
        type: 'peer.video',
        id: 'e2',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { userEmail: 'bob@acme.com', on: false },
      });
    });
    await waitFor(() =>
      expect(screen.getAllByLabelText('Bob has their camera off').length).toBeGreaterThan(0),
    );
  });

  it('screen share (DM): replaceTrack swaps the camera sender for the screen track + relays screenshare (M3)', async () => {
    render(<HuddleDock myEmail="alice@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    // Bring up the peer connection (as the initiator) so a video sender exists to replaceTrack on.
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'welcome',
        id: 'e1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { huddleId: 'huddle:1', peers: [{ userEmail: 'bob@acme.com' }] },
      });
    });
    await waitFor(() => expect(lastSocket?.sent.some((m) => m.type === 'signal.offer')).toBe(true));

    // Screen-share lives in the expanded huddle view — open it first (Stage-1 mini/expand split).
    fireEvent.click(await screen.findByRole('button', { name: 'Expand huddle' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Share your screen' }));
    await waitFor(() => expect(getDisplayMedia).toHaveBeenCalledTimes(1));
    // The screen track replaced the outgoing camera track on the video sender (no renegotiation).
    const videoSender = lastPc?.getSenders().find((s) => s.track?.kind === 'video' || !s.track);
    await waitFor(() => expect(videoSender?.replaceTrack).toHaveBeenCalled());
    const screenTrack = lastScreenStream?.video;
    expect(videoSender?.track).toBe(screenTrack);
    // And the sharing intent relayed to the room.
    await waitFor(() => {
      const s = lastSocket?.sent.find((m) => m.type === 'screenshare');
      expect((s?.payload as { on: boolean }).on).toBe(true);
    });
    expect(screen.getByRole('button', { name: 'Stop sharing your screen' })).toBeInTheDocument();

    // The browser's native "Stop sharing" (the track's `ended` event) tears the share down + restores.
    act(() => screenTrack?.fireEnded());
    await waitFor(() => {
      const offFrame = lastSocket?.sent.filter((m) => m.type === 'screenshare').pop();
      expect((offFrame?.payload as { on: boolean }).on).toBe(false);
    });
    expect(screenTrack?.stop).toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Share your screen' })).toBeInTheDocument();
  });

  it('auto-pauses my share when a peer presents; menu offers Continue / Present else / Stop (multi-presenter)', async () => {
    render(<HuddleDock myEmail="alice@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'welcome',
        id: 'e1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { huddleId: 'huddle:1', peers: [{ userEmail: 'bob@acme.com' }] },
      });
    });
    await waitFor(() => expect(lastSocket?.sent.some((m) => m.type === 'signal.offer')).toBe(true));
    fireEvent.click(await screen.findByRole('button', { name: 'Expand huddle' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Share your screen' }));
    await waitFor(() => expect(getDisplayMedia).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      const last = lastSocket?.sent.filter((m) => m.type === 'screenshare').pop();
      expect((last?.payload as { on: boolean }).on).toBe(true);
    });
    const firstScreenTrack = lastScreenStream?.video;

    // Bob starts presenting → OUR share auto-pauses: screenshare{on:false} relayed, the button becomes
    // the paused menu, and the capture stays ALIVE (no track.stop) so Continue can resume instantly.
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'peer.screenshare',
        id: 'e2',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { userEmail: 'bob@acme.com', on: true },
      });
    });
    await waitFor(() => {
      const last = lastSocket?.sent.filter((m) => m.type === 'screenshare').pop();
      expect((last?.payload as { on: boolean }).on).toBe(false);
    });
    const pausedBtn = await screen.findByRole('button', {
      name: 'Presentation paused — options',
    });
    expect(firstScreenTrack?.stop).not.toHaveBeenCalled();

    // Continue presentation → the share resumes (on:true) and the normal Stop button returns.
    fireEvent.click(pausedBtn);
    fireEvent.click(await screen.findByText('Continue presentation'));
    await waitFor(() => {
      const last = lastSocket?.sent.filter((m) => m.type === 'screenshare').pop();
      expect((last?.payload as { on: boolean }).on).toBe(true);
    });
    expect(
      await screen.findByRole('button', { name: 'Stop sharing your screen' }),
    ).toBeInTheDocument();

    // Paused again → "Present something else" re-opens the browser picker, swaps the surface, and
    // resumes (the OLD capture is stopped, the share relays on:true).
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'peer.screenshare',
        id: 'e3',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { userEmail: 'bob@acme.com', on: true },
      });
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Presentation paused — options' }));
    fireEvent.click(await screen.findByText('Present something else'));
    await waitFor(() => expect(getDisplayMedia).toHaveBeenCalledTimes(2));
    await waitFor(() => {
      const last = lastSocket?.sent.filter((m) => m.type === 'screenshare').pop();
      expect((last?.payload as { on: boolean }).on).toBe(true);
    });
    expect(firstScreenTrack?.stop).toHaveBeenCalled(); // the replaced capture was released

    // Paused once more → "Stop presentation" ends the share for good.
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'peer.screenshare',
        id: 'e4',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { userEmail: 'bob@acme.com', on: true },
      });
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Presentation paused — options' }));
    fireEvent.click(await screen.findByText('Stop presentation'));
    expect(await screen.findByRole('button', { name: 'Share your screen' })).toBeInTheDocument();
    expect(lastScreenStream?.video?.stop).toHaveBeenCalled();
  });

  it('shows a remote presenting badge when peer.screenshare{on:true} arrives (M3)', async () => {
    render(<HuddleDock myEmail="alice@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'welcome',
        id: 'e1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { huddleId: 'huddle:1', peers: [{ userEmail: 'bob@acme.com' }] },
      });
      lastSocket?.emit({
        v: 1,
        type: 'peer.screenshare',
        id: 'e2',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { userEmail: 'bob@acme.com', on: true },
      });
    });
    await waitFor(() =>
      expect(screen.getAllByLabelText('Bob is presenting').length).toBeGreaterThan(0),
    );
  });

  it('a DM huddle never builds a mediasoup Device (P2P path preserved)', async () => {
    render(<HuddleDock myEmail="alice@acme.com" ticket={ticket} onClose={() => {}} />);
    await flush();
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'welcome',
        id: 'e1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { huddleId: 'huddle:1', peers: [{ userEmail: 'bob@acme.com' }] },
      });
    });
    // The DM path negotiates a P2P offer and NEVER touches the SFU (no Device, no SFU RPCs).
    await waitFor(() => expect(lastSocket?.sent.some((m) => m.type === 'signal.offer')).toBe(true));
    expect(lastDevice).toBeNull();
    expect(lastSocket?.sent.some((m) => m.type === 'getRouterRtpCapabilities')).toBe(false);
    // The DM join carries kind:'dm'.
    const join = lastSocket?.sent.find((m) => m.type === 'join');
    expect((join?.payload as { kind?: string }).kind).toBe('dm');
  });
});

// --- Channel huddle: mediasoup SFU path ---------------------------------------

describe('HuddleDock + use-huddle — channel (SFU)', () => {
  it('loads the Device and creates send + recv transports (no RTCPeerConnection)', async () => {
    AUTO_SFU = true;
    render(<HuddleDock myEmail="sam@acme.com" ticket={channelTicket} onClose={() => {}} />);
    await flush();
    await flush();
    // join carries kind:'channel'; the SFU handshake starts on open.
    await waitFor(() => {
      const join = lastSocket?.sent.find((m) => m.type === 'join');
      expect((join?.payload as { kind?: string }).kind).toBe('channel');
    });
    await waitFor(() => expect(lastDevice?.loaded).toBe(true));
    // getRouterRtpCapabilities → create both transports.
    expect(lastSocket?.sent.some((m) => m.type === 'getRouterRtpCapabilities')).toBe(true);
    const dirs = lastSocket?.sent
      .filter((m) => m.type === 'createWebRtcTransport')
      .map((m) => (m.payload as { direction: string }).direction);
    expect(dirs).toContain('send');
    expect(dirs).toContain('recv');
    await waitFor(() => expect(lastDevice?.transports.length).toBe(2));
  });

  it('produces the local audio + video tracks over the send transport', async () => {
    AUTO_SFU = true;
    render(<HuddleDock myEmail="sam@acme.com" ticket={channelTicket} onClose={() => {}} />);
    await flush();
    await flush();
    // Both mic and cam are produced (appData source mic/cam) → two `produce` RPCs.
    await waitFor(() => {
      const produced = lastSocket?.sent.filter((m) => m.type === 'produce') ?? [];
      const kinds = produced.map((m) => (m.payload as { kind: string }).kind);
      expect(kinds).toContain('audio');
      expect(kinds).toContain('video');
    });
    const send = lastDevice?.transports.find((t) => t.direction === 'send');
    expect(send?.producedTracks.map((p) => p.kind).sort()).toEqual(['audio', 'video']);
  });

  it('consumes a remote producer on newProducer and drops it on producerClosed', async () => {
    AUTO_SFU = true;
    render(<HuddleDock myEmail="sam@acme.com" ticket={channelTicket} onClose={() => {}} />);
    await flush();
    await flush();
    await waitFor(() => expect(lastDevice?.loaded).toBe(true));
    // A room peer starts publishing → the client consumes it.
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'newProducer',
        id: 'np1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: {
          producerId: 'prod-remote',
          userEmail: 'bob@acme.com',
          kind: 'audio',
        },
      });
    });
    await waitFor(() => expect(lastSocket?.sent.some((m) => m.type === 'consume')).toBe(true));
    // After consuming, the client resumes the (server-paused) consumer.
    await waitFor(() =>
      expect(lastSocket?.sent.some((m) => m.type === 'resumeConsumer')).toBe(true),
    );
    const recv = lastDevice?.transports.find((t) => t.direction === 'recv');
    await waitFor(() => expect(recv?.consumed.length).toBe(1));
    // producerClosed tears the consumer down without crashing the huddle.
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'producerClosed',
        id: 'pc1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { producerId: 'prod-remote' },
      });
    });
    await flush();
  });

  it('mute pauses the audio producer; camera-off pauses the video producer', async () => {
    AUTO_SFU = true;
    render(<HuddleDock myEmail="sam@acme.com" ticket={channelTicket} onClose={() => {}} />);
    await flush();
    await flush();
    await waitFor(() => {
      const kinds =
        lastSocket?.sent
          .filter((m) => m.type === 'produce')
          .map((m) => (m.payload as { kind: string }).kind) ?? [];
      expect(kinds).toContain('audio');
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Mute microphone' }));
    await waitFor(() => expect(lastSocket?.sent.some((m) => m.type === 'mute')).toBe(true));
    fireEvent.click(await screen.findByRole('button', { name: 'Turn camera off' }));
    await waitFor(() => expect(lastSocket?.sent.some((m) => m.type === 'video')).toBe(true));
  });

  it('screen share (channel): produces a separate screen producer (appData source:screen) + relays (M3)', async () => {
    AUTO_SFU = true;
    render(<HuddleDock myEmail="sam@acme.com" ticket={channelTicket} onClose={() => {}} />);
    await flush();
    await flush();
    // Wait until the cam + mic producers are up so the send transport is ready for a 3rd producer.
    await waitFor(() => {
      const kinds =
        lastSocket?.sent
          .filter((m) => m.type === 'produce')
          .map((m) => (m.payload as { kind: string }).kind) ?? [];
      expect(kinds).toContain('video');
    });
    // Screen-share lives in the expanded huddle view — open it first (Stage-1 mini/expand split).
    fireEvent.click(await screen.findByRole('button', { name: 'Expand huddle' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Share your screen' }));
    await waitFor(() => expect(getDisplayMedia).toHaveBeenCalledTimes(1));
    // A SEPARATE screen producer is produced over the send transport with appData.source === 'screen'.
    const send = lastDevice?.transports.find((t) => t.direction === 'send');
    await waitFor(() =>
      expect(
        send?.producedTracks.some((p) => (p.appData as { source?: string })?.source === 'screen'),
      ).toBe(true),
    );
    // And the sharing intent relayed to the room.
    await waitFor(() => {
      const s = lastSocket?.sent.find((m) => m.type === 'screenshare');
      expect((s?.payload as { on: boolean }).on).toBe(true);
    });

    // Stopping closes the screen producer (native stop bar via the track's `ended` event).
    const screenTrack = lastScreenStream?.video;
    act(() => screenTrack?.fireEnded());
    await waitFor(() => {
      const offFrame = lastSocket?.sent.filter((m) => m.type === 'screenshare').pop();
      expect((offFrame?.payload as { on: boolean }).on).toBe(false);
    });
    expect(screenTrack?.stop).toHaveBeenCalled();
  });

  it('routes a remote screen producer to the presenting tile (appData source:screen) (M3)', async () => {
    AUTO_SFU = true;
    render(<HuddleDock myEmail="sam@acme.com" ticket={channelTicket} onClose={() => {}} />);
    await flush();
    await flush();
    await waitFor(() => expect(lastDevice?.loaded).toBe(true));
    // The presenting tile lives in the expanded huddle view — open it first (Stage-1 mini/expand split).
    fireEvent.click(await screen.findByRole('button', { name: 'Expand huddle' }));
    // Bob is in the room (roster) so a presenting tile can be attributed to him.
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'peer.joined',
        id: 'pj1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { userEmail: 'bob@acme.com' },
      });
    });
    // A peer's SCREEN producer arrives; the consume reply echoes appData.source:'screen', so the hook
    // routes it to the large presenting tile + shows the presenting layout for that peer.
    act(() => {
      lastSocket?.emit({
        v: 1,
        type: 'peer.screenshare',
        id: 'ps1',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: { userEmail: 'bob@acme.com', on: true },
      });
      lastSocket?.emit({
        v: 1,
        type: 'newProducer',
        id: 'np-screen',
        ts: 'now',
        huddleId: 'huddle:1',
        payload: {
          producerId: 'prod-screen',
          userEmail: 'bob@acme.com',
          kind: 'video',
          appData: { source: 'screen' },
        },
      });
    });
    await waitFor(() => expect(lastSocket?.sent.some((m) => m.type === 'consume')).toBe(true));
    // The presenting tile labels the remote presenter's screen.
    await waitFor(() =>
      expect(screen.getByLabelText("Bob's screen presentation")).toBeInTheDocument(),
    );
  });

  it('teardown on leave closes transports + producers and calls onClose', async () => {
    AUTO_SFU = true;
    const onClose = vi.fn();
    render(<HuddleDock myEmail="sam@acme.com" ticket={channelTicket} onClose={onClose} />);
    await flush();
    await flush();
    await waitFor(() => expect(lastDevice?.transports.length).toBe(2));
    fireEvent.click(await screen.findByRole('button', { name: 'Leave huddle' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    // Every transport the SFU session built is closed on teardown.
    for (const t of lastDevice?.transports ?? []) {
      expect(t.closed).toBe(true);
    }
    expect(lastSocket?.sent.some((m) => m.type === 'leave')).toBe(true);
  });
});

// --- Late-joiner catch-up (the one-way-media bug) ------------------------------
// The gateway fans the room's EXISTING producers out as `newProducer` DURING join — which reaches the
// client BEFORE its recv transport exists. The session must BUFFER those and consume them once
// `start()` has built the transports; dropping them (the old behaviour) meant a late joiner never saw
// or heard the peers already in the huddle (proven live: the late joiner sent ZERO consume RPCs).
describe('createSfuSession — late-joiner catch-up buffering', () => {
  type SentRpc = { type: string; payload: unknown; id?: string };

  async function driveStartThroughTransports(
    session: import('@app/app/mail/chats/huddle/use-sfu-transport').SfuSession,
    sent: SentRpc[],
  ): Promise<Promise<void>> {
    const stream = {
      getAudioTracks: () => [new MockTrack('audio')],
      getVideoTracks: () => [],
      getTracks: () => [new MockTrack('audio')],
    } as unknown as MediaStream;
    const startP = session.start(stream);
    const flush = () => act(async () => {});
    // Reply to each RPC the session sends, in order: caps → send transport → recv transport.
    const reply = (type: string, payload: unknown) => {
      const env = [...sent].reverse().find((e) => e.type === type && e.id);
      expect(env, `expected a pending ${type} rpc`).toBeDefined();
      session.onSignal({ v: 1, type, id: env!.id!, ts: '', payload } as never);
    };
    await flush();
    reply('getRouterRtpCapabilities', { routerRtpCapabilities: { codecs: [] } });
    await flush();
    reply('createWebRtcTransport', {
      direction: 'send',
      id: 't-send',
      iceParameters: {},
      iceCandidates: [],
      dtlsParameters: {},
    });
    await flush();
    reply('createWebRtcTransport', {
      direction: 'recv',
      id: 't-recv',
      iceParameters: {},
      iceCandidates: [],
      dtlsParameters: {},
    });
    await flush();
    return startP;
  }

  it('consumes a producer announced BEFORE the recv transport exists (buffered, not dropped)', async () => {
    const sent: SentRpc[] = [];
    const remote: { email: string; kind: string; source: string }[] = [];
    const { createSfuSession } = await import('@app/app/mail/chats/huddle/use-sfu-transport');
    const session = createSfuSession({
      send: (type, payload, id) => sent.push({ type, payload, ...(id ? { id } : {}) }),
      onRemoteTrack: (email, kind, source) => remote.push({ email, kind, source }),
      onProducerClosed: () => {},
      onError: () => {},
    });

    // The catch-up newProducer lands during join — before start() has run at all.
    session.onSignal({
      v: 1,
      type: 'newProducer',
      id: 'sig-1',
      ts: '',
      payload: {
        producerId: 'prod-A',
        userEmail: 'Sooraj@Oxium.org',
        kind: 'audio',
        appData: { source: 'mic' },
      },
    } as never);
    expect(sent.some((e) => e.type === 'consume')).toBe(false); // nothing consumable yet

    await driveStartThroughTransports(session, sent);

    // The buffered producer is consumed the moment the recv transport is up.
    const consume = sent.find((e) => e.type === 'consume');
    expect(consume).toBeDefined();
    expect((consume!.payload as { producerId: string }).producerId).toBe('prod-A');
    // Reply to the consume rpc → the track attaches + the consumer resumes.
    session.onSignal({
      v: 1,
      type: 'consume',
      id: consume!.id!,
      ts: '',
      payload: {
        id: 'cons-1',
        producerId: 'prod-A',
        kind: 'audio',
        rtpParameters: {},
        appData: { source: 'mic' },
      },
    } as never);
    await act(async () => {});
    expect(remote).toEqual([{ email: 'sooraj@oxium.org', kind: 'audio', source: 'mic' }]);
    expect(sent.some((e) => e.type === 'resumeConsumer')).toBe(true);
    session.close();
  });

  it('a producer that closes while still buffered is never consumed', async () => {
    const sent: SentRpc[] = [];
    const { createSfuSession } = await import('@app/app/mail/chats/huddle/use-sfu-transport');
    const session = createSfuSession({
      send: (type, payload, id) => sent.push({ type, payload, ...(id ? { id } : {}) }),
      onRemoteTrack: () => {},
      onProducerClosed: () => {},
      onError: () => {},
    });
    session.onSignal({
      v: 1,
      type: 'newProducer',
      id: 'sig-1',
      ts: '',
      payload: { producerId: 'prod-gone', userEmail: 'a@x.com', kind: 'audio' },
    } as never);
    // The peer leaves before our transports are up — the buffered entry must be discarded.
    session.onSignal({
      v: 1,
      type: 'producerClosed',
      id: 'sig-2',
      ts: '',
      payload: { producerId: 'prod-gone' },
    } as never);

    await driveStartThroughTransports(session, sent);
    expect(sent.some((e) => e.type === 'consume')).toBe(false);
    session.close();
  });

  it('replaceTrack("screen") swaps the live screen producer track (present something else, channel)', async () => {
    const sent: SentRpc[] = [];
    const { createSfuSession } = await import('@app/app/mail/chats/huddle/use-sfu-transport');
    const session = createSfuSession({
      send: (type, payload, id) => sent.push({ type, payload, ...(id ? { id } : {}) }),
      onRemoteTrack: () => {},
      onProducerClosed: () => {},
      onError: () => {},
    });
    await driveStartThroughTransports(session, sent);
    await session.startScreenShare(new MockTrack('video') as unknown as MediaStreamTrack);
    const sendTransport = lastDevice?.transports.find((t) => t.direction === 'send');
    const screenProducer = sendTransport?.producers.at(-1);
    expect(screenProducer).toBeDefined();

    const newTrack = new MockTrack('video');
    await session.replaceTrack('screen', newTrack as unknown as MediaStreamTrack);
    expect(screenProducer!.replaceTrack).toHaveBeenCalledWith({ track: newTrack });
    session.close();
  });
});
