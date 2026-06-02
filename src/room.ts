import type { Socket } from "socket.io-client";
import type { RoomAck, RoomJoinResult, RoomParams } from "./types";
import { NnnAckTimeoutError, NnnRoomError } from "./errors";

export type RoomHandleOptions = {
  joinEvent: string;
  leaveEvent: string;
  ackTimeout: number;
  onJoined?: (room: string, params: RoomParams) => void;
  onLeft?: (room: string) => void;
};

/**
 * Handle for one logical room on the server (matches one room module file).
 */
export class RoomHandle {
  readonly room: string;
  private _joined = false;
  private _params: RoomParams = {};

  constructor(
    private readonly getSocket: () => Socket,
    room: string,
    private readonly opts: RoomHandleOptions
  ) {
    this.room = room;
  }

  private get socket(): Socket {
    return this.getSocket();
  }

  get joined(): boolean {
    return this._joined;
  }

  get params(): RoomParams {
    return this._params;
  }

  eventName(event: string): string {
    return `${this.room}:${event}`;
  }

  async join(): Promise<RoomJoinResult> {
    if (this._joined) {
      return { room: this.room, params: this._params };
    }

    const ack = await this.emitAck<RoomAck>(this.opts.joinEvent, {
      room: this.room,
    });

    if (!ack.ok) {
      throw new NnnRoomError(this.room, ack);
    }

    this._joined = true;
    this._params = ack.params;
    this.opts.onJoined?.(this.room, this._params);
    return { room: ack.room, params: ack.params };
  }

  async leave(): Promise<RoomJoinResult | null> {
    if (!this._joined) return null;

    const ack = await this.emitAck<RoomAck>(this.opts.leaveEvent, {
      room: this.room,
    });

    if (!ack.ok) {
      throw new NnnRoomError(this.room, ack);
    }

    this._joined = false;
    this._params = {};
    this.opts.onLeft?.(this.room);
    return { room: ack.room, params: ack.params };
  }

  emit(event: string, ...args: unknown[]): void {
    this.socket.emit(this.eventName(event), ...args);
  }

  async emitJoined(event: string, ...args: unknown[]): Promise<void> {
    await this.join();
    this.emit(event, ...args);
  }

  on(event: string, handler: (...args: any[]) => void): () => void {
    const name = this.eventName(event);
    this.socket.on(name, handler);
    return () => this.socket.off(name, handler);
  }

  once(event: string, handler: (...args: any[]) => void): () => void {
    const name = this.eventName(event);
    this.socket.once(name, handler);
    return () => this.socket.off(name, handler);
  }

  off(event: string, handler?: (...args: any[]) => void): void {
    const name = this.eventName(event);
    if (handler) this.socket.off(name, handler);
    else this.socket.off(name);
  }

  private emitAck<T>(event: string, payload: unknown): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new NnnAckTimeoutError(event, this.opts.ackTimeout, this.room));
      }, this.opts.ackTimeout);

      this.socket.emit(event, payload, (response: T) => {
        clearTimeout(timer);
        resolve(response);
      });
    });
  }

  _markJoined(params: RoomParams = {}): void {
    this._joined = true;
    this._params = params;
  }

  _markLeft(): void {
    this._joined = false;
    this._params = {};
  }
}
