import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { HuddleDock } from '@app/app/mail/chats/huddle/huddle-dock';
import type { HuddleTicket } from '@app/app/mail/chats/huddle/actions';

// --- Browser-media doubles ----------------------------------------------------
// use-huddle touches getUserMedia / WebSocket / RTCPeerConnection only inside effects (SSR-safe), so
// jsdom needs stand-ins. Each captures what the hook sends so the test can assert the wire behaviour.

type Sent = { type: string; payload: unknown };

class MockTrack {
  enabled = true;
  stop = vi.fn();
  constructor(public kind: 'audio' | 'video' = 'audio') {}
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
  constructor(url: string) {
    this.url = url;
    lastSocket = this;
    // Open on the next microtask so the effect can attach handlers first.
    queueMicrotask(() => this.onopen?.());
  }
  send(raw: string): void {
    this.sent.push(JSON.parse(raw) as Sent);
  }
  close = vi.fn();
  /** Deliver a server→client envelope to the hook. */
  emit(env: unknown): void {
    this.onmessage?.({ data: JSON.stringify(env) } as MessageEvent);
  }
}

class MockPeerConnection {
  iceServers: unknown;
  ontrack: ((e: RTCTrackEvent) => void) | null = null;
  onicecandidate: ((e: RTCPeerConnectionIceEvent) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  connectionState = 'new';
  localDescription: unknown = null;
  constructor(config: { iceServers: unknown }) {
    this.iceServers = config.iceServers;
  }
  addTrack = vi.fn();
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

const ticket: HuddleTicket = {
  token: 'signed.ticket.value',
  wsUrl: '/huddle/ws',
  iceServers: [{ urls: 'stun:localhost:3478' }],
};

beforeEach(() => {
  lastSocket = null;
  getUserMedia.mockClear();
  getUserMedia.mockResolvedValue(new MockStream() as unknown as MediaStream);
  // jsdom does not implement <video> playback; stub so the tile's srcObject/play() are silent no-ops.
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', {
    configurable: true,
    set: () => {},
    get: () => null,
  });
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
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
});
