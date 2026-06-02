# nnn-socket.io-client

**English** | [Tiếng Việt](./README.vi.md)

> **Version:** 0.0.1 · **Peer dep:** [socket.io-client](https://socket.io/docs/v4/client-api/) ^4

Official client for the [nnn-socket.io](../nnn-socket.io/) server. Wraps `socket.io-client` so you do not hand-roll `room:join`, `chat:message` prefixes, or re-join logic after reconnect.

---

## What does this package do?

The `nnn-socket.io` server expects:

1. Clients **enter a room** via `room:join` (with ack).
2. Room events use **`room-name:event-name`** (e.g. `chat:message`).
3. Dynamic server files like `room/[id]/index.ts` map to join strings such as `"room/alpha"`.

This client package provides:

| Manual (raw Socket.IO) | With `nnn-socket.io-client` |
|------------------------|------------------------------|
| `socket.emit("room:join", { room: "chat" }, ack => …)` | `await chat.join()` |
| `socket.emit("chat:message", data)` | `chat.emit("message", data)` |
| Re-join after disconnect yourself | `autoRejoin: true` (default) |
| Build `"room/" + id` by hand | `client.room("room/[id]", { id })` |

**Optional:** you can keep using plain `socket.io-client` if you implement the same protocol.

---

## Who is this for?

You should:

- Use (or plan to use) a server running **`nnn-socket.io`**
- Know basic `async/await` and Socket.IO `on` / `emit`

You do not need the full server README upfront — the [5-minute guide](#2-5-minute-guide) below is enough for a simple chat.

---

## Table of contents

1. [Install](#1-install)
2. [5-minute guide](#2-5-minute-guide)
3. [Three rules to remember](#3-three-rules-to-remember)
4. [Connection flow](#4-connection-flow)
5. [Server ↔ client mapping](#5-server--client-mapping)
6. [Full chat example](#6-full-chat-example)
7. [Dynamic rooms](#7-dynamic-rooms-param)
8. [Reconnect](#8-reconnect)
9. [API reference](#9-api-reference)
10. [Errors & troubleshooting](#10-errors--troubleshooting)
11. [Browser & bundlers](#11-browser--bundlers)
12. [FAQ](#12-faq)
13. [Links & license](#13-links--license)

---

## 1. Install

```bash
bun add nnn-socket.io-client socket.io-client
# or: npm install nnn-socket.io-client socket.io-client
```

`socket.io-client` is a **peer dependency** — install it alongside this package.

**Requirements:** Node.js ≥ 18 or Bun; TypeScript is optional.

To run the demo server (monorepo):

```bash
cd ../nnn-socket.io && bun install && bun run demo
# http://localhost:3000/chat
```

---

## 2. 5-minute guide

Assume the server already has `sockets/chat/index.ts` with `on.message` (see [nnn-socket.io](../nnn-socket.io/README.md)).

### Step 1 — Create the client

```ts
import { createNnnClient } from "nnn-socket.io-client";

const client = createNnnClient({
  url: "http://localhost:3000",
  socketOptions: {
    auth: { username: "alice" },
  },
});
```

### Step 2 — Register listeners (before connect)

```ts
const chat = client.room("chat"); // matches server folder sockets/chat/

chat.on("message", (payload) => {
  console.log("Message:", payload);
});
```

### Step 3 — Connect and join

```ts
await client.connect();
await chat.join();
```

### Step 4 — Emit

```ts
chat.emit("message", { text: "Hello!" });
// Wire event: "chat:message"
```

### Step 5 — Leave and disconnect

```ts
await chat.leave();
client.disconnect();
```

---

## 3. Three rules to remember

| # | Rule | If you break it |
|---|------|-----------------|
| 1 | Call **`connect()` before `join()`** | Join may hang or fail |
| 2 | **`join()` must succeed before room `emit()`** | Server ignores the event (silent) |
| 3 | **Room name must match the server** (`"chat"` ↔ `sockets/chat/`) | Ack `{ ok: false, error: "unknown room" }` |

**Namespace events** (e.g. `ping` in `sockets/index.ts`): use `client.emit` / `client.on` — not `room()`.

**Custom wire names** (e.g. server emits `chat:welcome`): use `client.on("welcome", …)` with the exact wire name — the room handle does not double-prefix server-chosen names.

---

## 4. Connection flow

```
  App                    nnn-socket.io-client          nnn-socket.io server
   │                              │                              │
   │  room("chat").on("message")  │                              │
   │─────────────────────────────►│  socket.on("chat:message")   │
   │                              │                              │
   │  connect()                   │──── WebSocket connect ────────►│
   │                              │                              │
   │  chat.join()                 │── room:join { room:"chat" }──►│
   │                              │◄── ack { ok, params } ────────│
   │                              │                              │
   │  chat.emit("message", data)  │── "chat:message" ────────────►│ on.message
```

---

## 5. Server ↔ client mapping

| Server | Client |
|--------|--------|
| `room:join` + ack | `await room.join()` or `await client.join("chat")` |
| `room:leave` + ack | `await room.leave()` |
| `on.message` in `sockets/chat/index.ts` | `chat.emit("message", x)` → `chat:message` |
| `on.ping` in `sockets/index.ts` | `client.emit("ping", x)` |
| `sockets/room/[id]/index.ts` | `client.room("room/[id]", { id: "abc" })` |

Keep `joinEvent`, `leaveEvent`, and `namespace` in sync if you change server defaults.

---

## 6. Full chat example

```ts
import { createNnnClient, NnnRoomError } from "nnn-socket.io-client";

const client = createNnnClient({
  url: "http://localhost:3000",
  socketOptions: { auth: { username: "alice" } },
});

const chat = client.room("chat");

chat.on("message", (payload) => console.log("Received:", payload));

await client.connect();

try {
  const { room, params } = await chat.join();
  console.log("Joined", room, params);
  chat.emit("message", { text: "Hello!" });
} catch (err) {
  if (err instanceof NnnRoomError) {
    console.error("Join rejected:", err.ack.error);
  } else {
    throw err;
  }
}

await chat.leave();
client.disconnect();
```

---

## 7. Dynamic rooms `[param]`

Server file `sockets/room/[id]/index.ts` means clients join **`room/<id-value>`**, not the literal string `"room/[id]"`.

| Server file | Join string | `params` from ack |
|-------------|-------------|-------------------|
| `sockets/room/[id]/index.ts` | `"room/abc"` | `{ id: "abc" }` |
| `sockets/game/[matchId]/lobby/index.ts` | `"game/m1/lobby"` | `{ matchId: "m1" }` |

### Recommended

```ts
const room = client.room("room/[id]", { id: "alpha" });

room.on("said", console.log);

await client.connect();
await room.join();
console.log(room.params); // { id: "alpha" }

room.emit("say", "Hi"); // wire: "room/alpha:say"
```

### Alternatives

```ts
import { buildRoom } from "nnn-socket.io-client";

await client.join("room/[id]", { id: "alpha" });
// or: await client.join(buildRoom("room/[id]", { id: "alpha" }));
```

### Switching rooms

```ts
async function switchRoom(id: string) {
  const next = client.room("room/[id]", { id });
  const prev = client.joinedRooms.find((r) => r.startsWith("room/"));
  if (prev) await client.leave(prev);
  return next.join();
}
```

### Caveats

- Param values **must not contain `/`**.
- Resolved room names **must not contain `:`**.
- Server docs: [Dynamic rooms](../nnn-socket.io/README.md#9-dynamic-rooms-param) · Demo: [room.html](../nnn-socket.io/demo/room.html)

---

## 8. Reconnect

| Action | Default `autoRejoin: true` |
|--------|---------------------------|
| Network drop / `socket.disconnect()` then connect again | Re-joins rooms in `joinedRooms` |
| `client.disconnect()` | Clears `joinedRooms` — no re-join |

```ts
createNnnClient({
  url: "http://localhost:3000",
  onRejoinError(room, err) {
    console.warn("Re-join failed", room, err);
  },
  // or: logRejoinErrors: true
});
```

Disable: `autoRejoin: false`.

---

## 9. API reference

### `createNnnClient(options)`

| Option | Default | Description |
|--------|---------|-------------|
| `url` | required | Server URL, e.g. `http://localhost:3000` |
| `namespace` | `"/"` | Must match server `namespace` |
| `joinEvent` | `"room:join"` | Must match server |
| `leaveEvent` | `"room:leave"` | Must match server |
| `autoRejoin` | `true` | Re-join after reconnect |
| `ackTimeout` | `10000` | Join/leave ack timeout (ms) |
| `socketOptions` | `{}` | Passed to `io()` |
| `onRejoinError` | — | Called when re-join fails |
| `logRejoinErrors` | `false` | `console.warn` without callback |

### `NnnSocketClient`

| Member | Description |
|--------|-------------|
| `connect()` / `disconnect()` | Open/close connection |
| `room(name)` / `room(template, params)` | Get a `RoomHandle` |
| `join` / `leave` | Shortcuts for `room(...).join()` / `leave()` |
| `on` / `once` / `off` / `emit` | Namespace-level events |
| `joinedRooms` | Names of successfully joined rooms |
| `socket` | Underlying `socket.io-client` instance |

### `RoomHandle`

| Method / property | Description |
|-----------------|----------------|
| `join()` / `leave()` | Protocol with ack; throws `NnnRoomError` on rejection |
| `emit` / `emitJoined` | Sends `room:event` |
| `on` / `once` / `off` | Listen for `room:event` |
| `.joined` / `.params` / `.room` | Client-side state |

### `buildRoom(template, params)`

```ts
buildRoom("room/[id]", { id: "abc" }); // "room/abc"
```

Missing keys throw `NnnSocketError`.

---

## 10. Errors & troubleshooting

| Class | When |
|-------|------|
| `NnnRoomError` | Server ack `{ ok: false, error }` |
| `NnnAckTimeoutError` | No ack in time (wrong namespace, server down, …) |
| `NnnSocketError` | Invalid client config |

### Checklist

1. Server running and logs show registered rooms?
2. `await client.connect()` OK?
3. `await room.join()` returns without `NnnRoomError`?
4. Client `namespace` matches server?
5. Joined before emitting?
6. Use `chat.emit("message")`, not `chat.emit("chat:message")` on the handle.

| Symptom | Common cause |
|---------|----------------|
| No messages | Not joined / listener registered too late |
| `unknown room` | Wrong room name or missing server file |
| Join timeout | Wrong namespace or no `room:join` handler |
| Dead after reconnect | Re-join failed — check `onRejoinError` |

---

## 11. Browser & bundlers

```bash
npm install nnn-socket.io-client socket.io-client
```

```ts
import { createNnnClient } from "nnn-socket.io-client";
```

Bundle with Vite/Webpack; `socket.io-client` must be included (peer dependency).

---

## 12. FAQ

**Without nnn-socket.io server?**  
Only if another server implements the same join/leave and `room:event` naming.

**TypeScript required?**  
No.

**Multiple rooms per client?**  
Yes — call `join()` for each room name.

**Ack on room events?**  
Use `client.socket.on("chat:save", (data, ack) => …)` manually.

---

## 13. Links & license

- Server: [nnn-socket.io](../nnn-socket.io/)
- [socket.io-client](https://socket.io/docs/v4/client-api/)

MIT
