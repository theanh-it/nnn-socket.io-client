import type { RoomAck } from "./types";

export class NnnSocketError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NnnSocketError";
  }
}

/** Thrown when the server rejects `room:join` / `room:leave` via ack. */
export class NnnRoomError extends NnnSocketError {
  readonly room: string;
  readonly ack: Extract<RoomAck, { ok: false }>;

  constructor(room: string, ack: Extract<RoomAck, { ok: false }>) {
    super(ack.error);
    this.name = "NnnRoomError";
    this.room = room;
    this.ack = ack;
  }
}

/** Thrown when an ack callback times out. */
export class NnnAckTimeoutError extends NnnSocketError {
  readonly event: string;
  readonly room?: string;

  constructor(event: string, timeoutMs: number, room?: string) {
    super(
      room
        ? `Ack timeout (${timeoutMs}ms) for "${event}" on room "${room}"`
        : `Ack timeout (${timeoutMs}ms) for "${event}"`
    );
    this.name = "NnnAckTimeoutError";
    this.event = event;
    this.room = room;
  }
}
