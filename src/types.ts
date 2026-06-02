import type { ManagerOptions, Socket, SocketOptions } from "socket.io-client";

/**
 * Mirrors {@link RoomAck} from `nnn-socket.io` — ack payload of `room:join` / `room:leave`.
 */
export type RoomParams = Record<string, string>;

export type RoomAck =
  | { ok: true; room: string; params: RoomParams }
  | { ok: false; error: string };

export type RoomJoinResult = {
  room: string;
  params: RoomParams;
};

/**
 * Options for {@link createNnnClient} / {@link NnnSocketClient}.
 */
export type NnnSocketClientOptions = {
  /**
   * Server URL without namespace path.
   * @example "http://localhost:3000"
   */
  url: string;

  /**
   * Socket.IO namespace (must match server's `nnnSocketIo({ namespace })`).
   * @default "/"
   */
  namespace?: string;

  /**
   * Must match server's `joinEvent` (default on both sides: `"room:join"`).
   */
  joinEvent?: string;

  /**
   * Must match server's `leaveEvent` (default: `"room:leave"`).
   */
  leaveEvent?: string;

  /**
   * After reconnect, automatically re-join every room that was joined before
   * disconnect.
   * @default true
   */
  autoRejoin?: boolean;

  /** Passed to `io(url, options)` — auth, transports, etc. */
  socketOptions?: Partial<ManagerOptions & SocketOptions>;

  /**
   * Milliseconds to wait for `room:join` / `room:leave` ack before rejecting.
   * @default 10000
   */
  ackTimeout?: number;

  /**
   * Called when {@link autoRejoin} fails to re-join a room after reconnect.
   * The room is removed from {@link NnnSocketClient.joinedRooms}.
   */
  onRejoinError?: (room: string, error: unknown) => void;

  /**
   * Log re-join failures to `console.warn` when no `onRejoinError` is set.
   * @default false
   */
  logRejoinErrors?: boolean;
};

export type { Socket };
