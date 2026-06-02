import { io, type Socket } from "socket.io-client";
import type {
  NnnSocketClientOptions,
  RoomJoinResult,
  RoomParams,
} from "./types";
import { RoomHandle } from "./room";
import { NnnSocketError } from "./errors";

const normalizeNamespace = (namespace: string): string => {
  if (!namespace || namespace === "/") return "/";
  return namespace.startsWith("/") ? namespace : `/${namespace}`;
};

const buildUrl = (baseUrl: string, namespace: string): string => {
  const base = baseUrl.replace(/\/$/, "");
  const nsp = normalizeNamespace(namespace);
  if (nsp === "/") return base;
  return `${base}${nsp}`;
};

/**
 * Client wrapper compatible with the `nnn-socket.io` server protocol.
 */
export class NnnSocketClient {
  readonly joinEvent: string;
  readonly leaveEvent: string;
  readonly ackTimeout: number;
  readonly autoRejoin: boolean;

  private readonly _onRejoinError?: (room: string, error: unknown) => void;
  private readonly _logRejoinErrors: boolean;

  private readonly _socket: Socket;
  private readonly _rooms = new Map<string, RoomHandle>();
  private readonly _joinedRooms = new Set<string>();

  constructor(options: NnnSocketClientOptions) {
    if (!options.url) {
      throw new NnnSocketError("options.url is required");
    }

    const namespace = normalizeNamespace(options.namespace ?? "/");
    this.joinEvent = options.joinEvent ?? "room:join";
    this.leaveEvent = options.leaveEvent ?? "room:leave";
    this.ackTimeout = options.ackTimeout ?? 10_000;
    this.autoRejoin = options.autoRejoin !== false;
    this._onRejoinError = options.onRejoinError;
    this._logRejoinErrors = options.logRejoinErrors === true;

    const endpoint = buildUrl(options.url, namespace);

    this._socket = io(endpoint, {
      autoConnect: false,
      ...options.socketOptions,
    });

    this._socket.on("connect", () => {
      void this._rejoinAll();
    });

    this._socket.on("disconnect", () => {
      for (const handle of this._rooms.values()) {
        handle._markLeft();
      }
    });
  }

  get socket(): Socket {
    return this._socket;
  }

  get connected(): boolean {
    return this._socket.connected;
  }

  get joinedRooms(): string[] {
    return [...this._joinedRooms];
  }

  /**
   * Open the WebSocket connection. Resolves on first `connect`.
   */
  connect(): Promise<void> {
    if (this._socket.connected) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve, reject) => {
      const onConnect = () => {
        cleanup();
        resolve();
      };
      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };
      const cleanup = () => {
        this._socket.off("connect", onConnect);
        this._socket.off("connect_error", onError);
      };

      this._socket.once("connect", onConnect);
      this._socket.once("connect_error", onError);
      this._socket.connect();
    });
  }

  disconnect(): void {
    this._joinedRooms.clear();
    for (const handle of this._rooms.values()) {
      handle._markLeft();
    }
    this._socket.disconnect();
  }

  /**
   * Get a handle for a room. Pass `params` to resolve a dynamic template
   * (same as `buildRoom(template, params)`).
   *
   * @example client.room("chat")
   * @example client.room("room/[id]", { id: "alpha" }) // → "room/alpha"
   */
  room(room: string): RoomHandle;
  room(template: string, params: RoomParams): RoomHandle;
  room(roomOrTemplate: string, params?: RoomParams): RoomHandle {
    const roomName =
      params !== undefined
        ? buildRoom(roomOrTemplate, params)
        : roomOrTemplate;
    return this._roomHandle(roomName);
  }

  join(room: string): Promise<RoomJoinResult>;
  join(template: string, params: RoomParams): Promise<RoomJoinResult>;
  join(roomOrTemplate: string, params?: RoomParams): Promise<RoomJoinResult> {
    return params !== undefined
      ? this.room(roomOrTemplate, params).join()
      : this.room(roomOrTemplate).join();
  }

  leave(room: string): Promise<RoomJoinResult | null>;
  leave(template: string, params: RoomParams): Promise<RoomJoinResult | null>;
  leave(
    roomOrTemplate: string,
    params?: RoomParams
  ): Promise<RoomJoinResult | null> {
    return params !== undefined
      ? this.room(roomOrTemplate, params).leave()
      : this.room(roomOrTemplate).leave();
  }

  private _roomHandle(room: string): RoomHandle {
    if (!this._rooms.has(room)) {
      const handle = new RoomHandle(() => this._socket, room, {
        joinEvent: this.joinEvent,
        leaveEvent: this.leaveEvent,
        ackTimeout: this.ackTimeout,
        onJoined: (r) => this._joinedRooms.add(r),
        onLeft: (r) => this._joinedRooms.delete(r),
      });
      this._rooms.set(room, handle);
    }
    return this._rooms.get(room)!;
  }

  on(event: string, handler: (...args: any[]) => void): () => void {
    this._socket.on(event, handler);
    return () => this._socket.off(event, handler);
  }

  once(event: string, handler: (...args: any[]) => void): () => void {
    this._socket.once(event, handler);
    return () => this._socket.off(event, handler);
  }

  off(event: string, handler?: (...args: any[]) => void): void {
    if (handler) this._socket.off(event, handler);
    else this._socket.off(event);
  }

  emit(event: string, ...args: unknown[]): void {
    this._socket.emit(event, ...args);
  }

  private _handleRejoinError(room: string, error: unknown): void {
    this._joinedRooms.delete(room);
    if (this._onRejoinError) {
      this._onRejoinError(room, error);
      return;
    }
    if (this._logRejoinErrors) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[nnn-socket.io-client] Re-join failed for "${room}": ${msg}`);
    }
  }

  private async _rejoinAll(): Promise<void> {
    if (!this.autoRejoin || this._joinedRooms.size === 0) return;

    const rooms = [...this._joinedRooms];
    for (const room of rooms) {
      try {
        const result = await this.room(room).join();
        this.room(room)._markJoined(result.params);
      } catch (error) {
        this._handleRejoinError(room, error);
      }
    }
  }
}

export const createNnnClient = (
  options: NnnSocketClientOptions
): NnnSocketClient => new NnnSocketClient(options);

/**
 * Build a dynamic room name from a file-template style path.
 *
 * @example buildRoom("room/[id]", { id: "abc" }) // "room/abc"
 */
export const buildRoom = (
  template: string,
  params: Record<string, string>
): string => {
  return template.replace(/\[([^\]]+)\]/g, (_, key: string) => {
    const value = params[key];
    if (value === undefined) {
      throw new NnnSocketError(
        `Missing param "${key}" for room template "${template}"`
      );
    }
    return value;
  });
};
