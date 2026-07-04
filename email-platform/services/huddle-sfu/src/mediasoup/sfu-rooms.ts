/**
 * Registry of live SFU rooms for CHANNEL huddles (huddle plan §6) — `huddleId → SfuRoom`, mirroring
 * the M0 `Rooms` roster shape. A room's Router is minted lazily from the worker pool on first join and
 * the whole room is closed + dropped when its last participant leaves, so mediasoup resources track
 * live channel huddles only. DM huddles never reach here — the gateway branches on `huddle.kind` and
 * keeps DMs on the untouched M0 P2P relay path.
 */
import { SfuRoom } from './sfu-room';
import type { SfuWorkerPool } from './worker';

export class SfuRooms {
  private readonly rooms = new Map<string, SfuRoom>();
  /** Guards against two concurrent first-joins racing to create the same Router. */
  private readonly pending = new Map<string, Promise<SfuRoom>>();

  constructor(private readonly pool: SfuWorkerPool) {}

  /** The live SFU room for a huddle, if one exists. */
  get(huddleId: string): SfuRoom | undefined {
    return this.rooms.get(huddleId);
  }

  /**
   * Get the existing room or create one (with a fresh Router from the pool). Concurrent callers for
   * the same `huddleId` share a single in-flight creation so exactly one Router is minted per huddle.
   */
  async ensure(huddleId: string): Promise<SfuRoom> {
    const existing = this.rooms.get(huddleId);
    if (existing) return existing;
    const inflight = this.pending.get(huddleId);
    if (inflight) return inflight;
    const creating = (async () => {
      const router = await this.pool.createRouter();
      const room = new SfuRoom(huddleId, router);
      this.rooms.set(huddleId, room);
      this.pending.delete(huddleId);
      return room;
    })();
    this.pending.set(huddleId, creating);
    return creating;
  }

  /**
   * Remove a peer from a huddle's SFU room; when the room empties, close its Router and drop it.
   * Returns the producer ids that closed (for `producerClosed` fan-out) — empty if no room/peer.
   */
  removePeer(huddleId: string, peerId: string): string[] {
    const room = this.rooms.get(huddleId);
    if (!room) return [];
    const closed = room.removePeer(peerId);
    if (room.isEmpty()) {
      room.close();
      this.rooms.delete(huddleId);
    }
    return closed;
  }

  /** Close every room's Router (process shutdown). */
  closeAll(): void {
    for (const room of this.rooms.values()) room.close();
    this.rooms.clear();
  }
}
