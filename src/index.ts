export {
  NnnSocketClient,
  createNnnClient,
  buildRoom,
} from "./client";

export { RoomHandle } from "./room";

export {
  NnnSocketError,
  NnnRoomError,
  NnnAckTimeoutError,
} from "./errors";

export type {
  NnnSocketClientOptions,
  RoomAck,
  RoomParams,
  RoomJoinResult,
  Socket,
} from "./types";

export { createNnnClient as default } from "./client";
