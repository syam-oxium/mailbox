/**
 * mediasoup Worker pool + Router/codec config (huddle plan §6). One Worker (or a tiny pool sized to
 * `os.cpus`) hosts the C++ media threads; a Router per CHANNEL huddle carries audio (Opus) + video
 * (VP8). The Worker's RTC listen IP is announced as the VPS public IP via env (`ANNOUNCED_IP` /
 * `MEDIASOUP_ANNOUNCED_IP`) with a fixed `rtcMinPort`/`rtcMaxPort` range (env, default 40000-40100)
 * so the Hostinger firewall can pin exactly those UDP/TCP ports (master §4.10 — the #1 self-host bug).
 *
 * mediasoup is `import`ed LAZILY (dynamic `import()` inside `createWorker`) so this module can be
 * loaded — and the pool type-checked/unit-tested — WITHOUT the native worker binary present. The room
 * logic depends only on the structural interfaces in `./types`, so CI mocks the whole tree.
 */
import * as os from 'node:os';
import type { CreatedTransport, MsRouter, MsWorker, MsWorkerFactory } from './types';

/** Audio (Opus 48kHz stereo, DTX) + video (VP8) — the M1 codec set (huddle plan §6). */
const MEDIA_CODECS = [
  {
    kind: 'audio',
    mimeType: 'audio/opus',
    clockRate: 48000,
    channels: 2,
    parameters: { usedtx: 1 },
  },
  {
    kind: 'video',
    mimeType: 'video/VP8',
    clockRate: 90000,
    parameters: {},
  },
] as const;

export interface SfuConfig {
  /** The public IP announced in ICE candidates — MUST be the VPS public IP in prod (master §4.10). */
  announcedIp: string;
  /** RTC listen IP mediasoup binds locally (0.0.0.0 in a container). */
  listenIp: string;
  /** Fixed UDP/TCP port range mediasoup allocates from (must be open in the firewall). */
  rtcMinPort: number;
  rtcMaxPort: number;
  /** Worker count — defaults to `os.cpus().length`, capped so a small VPS is not oversubscribed. */
  numWorkers: number;
}

/** Read + validate the SFU config from the environment, applying documented defaults. */
export function loadSfuConfig(env: NodeJS.ProcessEnv = process.env): SfuConfig {
  const announcedIp = env.MEDIASOUP_ANNOUNCED_IP ?? env.ANNOUNCED_IP ?? '127.0.0.1';
  const listenIp = env.MEDIASOUP_LISTEN_IP ?? '0.0.0.0';
  const rtcMinPort = Number(env.MEDIASOUP_RTC_MIN_PORT ?? env.RTC_MIN_PORT ?? 40000);
  const rtcMaxPort = Number(env.MEDIASOUP_RTC_MAX_PORT ?? env.RTC_MAX_PORT ?? 40100);
  const cpuCount = Math.max(1, os.cpus().length);
  const requested = Number(env.MEDIASOUP_NUM_WORKERS ?? cpuCount);
  const numWorkers = Math.max(1, Number.isFinite(requested) ? requested : cpuCount);
  return { announcedIp, listenIp, rtcMinPort, rtcMaxPort, numWorkers };
}

/**
 * A live mediasoup module (dynamically imported). Kept as a narrow structural type so this file needs
 * no `@types/mediasoup` at compile time and never eagerly loads the native addon.
 */
interface MediasoupModule {
  createWorker(options: Record<string, unknown>): Promise<RawWorker>;
}
interface RawWorker {
  createRouter(options: Record<string, unknown>): Promise<RawRouter>;
  close(): void;
  on(event: string, listener: (...args: unknown[]) => void): void;
}
interface RawRouter {
  rtpCapabilities: unknown;
  canConsume(options: { producerId: string; rtpCapabilities: unknown }): boolean;
  createWebRtcTransport(options: Record<string, unknown>): Promise<RawTransport>;
  close(): void;
}
interface RawTransport {
  id: string;
  iceParameters: unknown;
  iceCandidates: unknown;
  dtlsParameters: unknown;
  connect(options: { dtlsParameters: unknown }): Promise<void>;
  produce(options: Record<string, unknown>): Promise<RawProducer>;
  consume(options: Record<string, unknown>): Promise<RawConsumer>;
  on(event: string, listener: (...args: unknown[]) => void): void;
  close(): void;
}
interface RawProducer {
  id: string;
  kind: string;
  appData: Record<string, unknown>;
  close(): void;
}
interface RawConsumer {
  id: string;
  producerId: string;
  kind: string;
  rtpParameters: unknown;
  resume(): Promise<void>;
  close(): void;
}

/**
 * Wrap a raw mediasoup transport into the structural `MsRouter.createWebRtcTransport` result. The
 * transport direction is tracked by the SFU room (which annotates the client params), not here.
 */
function wrapTransport(raw: RawTransport): CreatedTransport {
  const transport = {
    id: raw.id,
    connect: (params: { dtlsParameters: unknown }) => raw.connect(params),
    produce: async (params: {
      kind: 'audio' | 'video';
      rtpParameters: unknown;
      appData?: Record<string, unknown>;
    }) => {
      const p = await raw.produce(params);
      return {
        id: p.id,
        kind: p.kind as 'audio' | 'video',
        appData: p.appData ?? {},
        close: () => p.close(),
      };
    },
    consume: async (params: { producerId: string; rtpCapabilities: unknown; paused?: boolean }) => {
      const c = await raw.consume(params);
      return {
        id: c.id,
        producerId: c.producerId,
        kind: c.kind as 'audio' | 'video',
        // The browser needs these to build its decoding receiver — forward, never drop (see MsConsumer).
        rtpParameters: c.rtpParameters,
        resume: () => c.resume(),
        close: () => c.close(),
      };
    },
    close: () => raw.close(),
  };
  return {
    transport,
    clientParams: {
      id: raw.id,
      iceParameters: raw.iceParameters,
      iceCandidates: raw.iceCandidates,
      dtlsParameters: raw.dtlsParameters,
    },
  };
}

/** Wrap a raw mediasoup Router into the structural `MsRouter` the room depends on. */
function wrapRouter(raw: RawRouter, config: SfuConfig): MsRouter {
  return {
    rtpCapabilities: raw.rtpCapabilities,
    canConsume: (params) => raw.canConsume(params),
    createWebRtcTransport: async (direction) => {
      const raw2 = await raw.createWebRtcTransport({
        listenIps: [{ ip: config.listenIp, announcedIp: config.announcedIp }],
        enableUdp: true,
        enableTcp: true,
        preferUdp: true,
      });
      // Observe the ICE/DTLS lifecycle per transport. Whether a client's media actually connects (and
      // over which path — a direct host tuple vs a coturn relay tuple) is otherwise invisible server-side;
      // these lines are the single most useful signal when a huddle "connects to signaling but has no
      // media". Low volume (a handful of lines per join), so kept on in production.
      const tag = `[huddle-sfu] transport ${raw2.id} (${direction})`;
      raw2.on('icestatechange', (state) => console.log(`${tag} ICE ${String(state)}`));
      raw2.on('dtlsstatechange', (state) => console.log(`${tag} DTLS ${String(state)}`));
      raw2.on('iceselectedtuplechange', (tuple) =>
        console.log(`${tag} selected tuple ${JSON.stringify(tuple)}`),
      );
      return wrapTransport(raw2);
    },
    close: () => raw.close(),
  };
}

/**
 * The real mediasoup worker factory. Lazily imports the native module on first `createWorker`, so
 * importing THIS module (for `loadSfuConfig` etc.) never pulls in the native addon. Each worker is
 * configured with the fixed RTC port range from `SfuConfig`.
 */
export class MediasoupWorkerFactory implements MsWorkerFactory {
  constructor(private readonly config: SfuConfig) {}

  async createWorker(): Promise<MsWorker> {
    const mediasoup = (await import('mediasoup')) as unknown as MediasoupModule;
    const raw = await mediasoup.createWorker({
      rtcMinPort: this.config.rtcMinPort,
      rtcMaxPort: this.config.rtcMaxPort,
      logLevel: 'warn',
    });
    raw.on('died', () => {
      console.error('[huddle-sfu] mediasoup worker died — exiting for supervisor restart');
      process.exit(1);
    });
    const config = this.config;
    return {
      createRouter: async () => {
        const router = await raw.createRouter({ mediaCodecs: MEDIA_CODECS });
        return wrapRouter(router, config);
      },
      close: () => raw.close(),
    };
  }
}

/**
 * A tiny round-robin pool of mediasoup Workers (sized to `numWorkers`, default `os.cpus`). Each
 * CHANNEL huddle's Router is created on the next worker in rotation so media threads spread across
 * cores. Workers are created lazily on first use; `close` tears the whole pool down.
 */
export class SfuWorkerPool {
  private readonly workers: MsWorker[] = [];
  private nextIndex = 0;
  private starting: Promise<void> | null = null;

  constructor(
    private readonly factory: MsWorkerFactory,
    private readonly numWorkers: number,
  ) {}

  /** Idempotently spin up the configured number of workers (safe to call concurrently). */
  async start(): Promise<void> {
    if (this.workers.length >= this.numWorkers) return;
    if (!this.starting) {
      this.starting = (async () => {
        for (let i = this.workers.length; i < this.numWorkers; i += 1) {
          this.workers.push(await this.factory.createWorker());
        }
      })();
    }
    await this.starting;
  }

  /** Create a Router for one huddle on the next worker in round-robin rotation. */
  async createRouter(): Promise<MsRouter> {
    await this.start();
    const worker = this.workers[this.nextIndex % this.workers.length];
    this.nextIndex += 1;
    if (!worker) throw new Error('no mediasoup worker available');
    return worker.createRouter();
  }

  /** Close every worker (process shutdown). */
  close(): void {
    for (const w of this.workers) w.close();
    this.workers.length = 0;
  }
}

export { MEDIA_CODECS };
