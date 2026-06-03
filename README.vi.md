# nnn-socket.io-client

[English](https://github.com/theanh-it/nnn-socket.io-client/blob/main/README.md) | **Tiếng Việt**

> **Phiên bản:** 0.0.2 · **Server:** [nnn-socket.io](https://www.npmjs.com/package/nnn-socket.io) ≥ 0.0.2 · **Peer:** [socket.io-client](https://socket.io/docs/v4/client-api/) ^4

Client chính thức cho server [nnn-socket.io](https://www.npmjs.com/package/nnn-socket.io). Bọc `socket.io-client` — không cần tự gõ `room:join`, prefix `chat:message`, join lại sau reconnect, hay ack trên room event.

---

## Package này làm gì?

Server `nnn-socket.io` quy ước:

1. Client **vào phòng** bằng `room:join` (có ack).
2. Event trong phòng dạng **`tên-phòng:tên-event`** (vd `chat:message`).
3. Room động `room/[id]/index.ts` → client join `"room/alpha"`.

| Thủ công (Socket.IO thuần) | Với client này |
|----------------------------|----------------|
| `socket.emit("room:join", …)` | `await chat.join()` |
| `socket.emit("chat:message", data)` | `chat.emit("message", data)` |
| `socket.emit("notes:save", data, ack)` | `await notes.emitAck("save", data)` |
| Tự join lại sau mất mạng | `autoRejoin: true` (mặc định) |
| Ghép `"room/" + id` | `client.room("room/[id]", { id })` |

---

## Dành cho ai?

- Server chạy **[nnn-socket.io](https://www.npmjs.com/package/nnn-socket.io) ≥ 0.0.2**
- Biết `async/await` và `socket.on` / `emit`

Phần [Hướng dẫn 5 phút](#2-hướng-dẫn-5-phút) đủ để chạy chat đơn giản.

---

## Mục lục

1. [Cài đặt](#1-cài-đặt)
2. [Hướng dẫn 5 phút](#2-hướng-dẫn-5-phút)
3. [Ba quy tắc](#3-ba-quy-tắc-cần-nhớ)
4. [Luồng kết nối](#4-luồng-kết-nối)
5. [Ánh xạ server ↔ client](#5-ánh-xạ-server--client)
6. [Ví dụ chat](#6-ví-dụ-chat-đầy-đủ)
7. [Room động](#7-room-động-param)
8. [Reconnect](#8-reconnect)
9. [API](#9-api-tham-khảo)
10. [Lỗi & debug](#10-lỗi--xử-lý-sự-cố)
11. [Browser](#11-browser--bundler)
12. [FAQ](#12-faq)
13. [Liên kết](#13-liên-kết--license)

---

## 1. Cài đặt

```bash
bun add nnn-socket.io-client socket.io-client
# Server: bun add nnn-socket.io socket.io
```

`socket.io-client` là **peer dependency** — cài cùng package này.

**Yêu cầu:** Node.js ≥ 18 hoặc Bun; TypeScript tùy chọn.

Demo server:

```bash
git clone https://github.com/theanh-it/nnn-socket.io.git
cd nnn-socket.io && bun install && bun run demo
# http://localhost:3000/chat
```

---

## 2. Hướng dẫn 5 phút

Xem [README server (VI)](https://github.com/theanh-it/nnn-socket.io/blob/main/README.vi.md) cho cấu hình `sockets/chat/`.

```ts
import { createNnnClient } from "nnn-socket.io-client";

const client = createNnnClient({
  url: "http://localhost:3000",
  socketOptions: { auth: { username: "alice" } },
});

const chat = client.room("chat");
chat.on("message", (payload) => console.log(payload));

await client.connect();
await chat.join();
chat.emit("message", { text: "Xin chào!" });

await chat.leave();
client.disconnect();
```

---

## 3. Ba quy tắc cần nhớ

| # | Quy tắc | Hậu quả nếu sai |
|---|---------|------------------|
| 1 | **`connect()` trước `join()`** | Join treo / lỗi |
| 2 | **`join()` OK trước `emit()` room** | Server im lặng |
| 3 | **Tên room khớp server** | `unknown room` |

Event namespace (`ping`…): `client.on` / `client.emit` — không qua `room()`.

---

## 4. Luồng kết nối

```
App → connect() → chat.join() → room:join + ack → chat.emit("message") → chat:message
```

---

## 5. Ánh xạ server ↔ client

| Server | Client |
|--------|--------|
| `room:join` | `await room.join()` |
| `room:leave` | `await room.leave()` |
| `on.message` (`chat/`) | `chat.emit("message", x)` |
| `on.save` + ack | `await room.emitAck("save", payload)` |
| `room/[id]/` | `client.room("room/[id]", { id })` |

---

## 6. Ví dụ chat đầy đủ

```ts
import { createNnnClient, NnnRoomError } from "nnn-socket.io-client";

const client = createNnnClient({
  url: "http://localhost:3000",
  socketOptions: { auth: { username: "alice" } },
});

const chat = client.room("chat");
chat.on("message", console.log);

await client.connect();

try {
  await chat.join();
  chat.emit("message", { text: "Xin chào!" });
} catch (err) {
  if (err instanceof NnnRoomError) console.error(err.ack.error);
}

await chat.leave();
client.disconnect();
```

### Ack trên room event (server ≥ 0.0.2)

```ts
const notes = client.room("notes");
await client.connect();
await notes.join();

const res = await notes.emitAck<{ ok: boolean; id: string }>("save", {
  title: "Ghi chú",
});
console.log(res.id);
```

---

## 7. Room động `[param]`

```ts
const room = client.room("room/[id]", { id: "alpha" });
await client.connect();
await room.join();
room.emit("say", "Hi"); // wire: "room/alpha:say"
```

```ts
import { buildRoom } from "nnn-socket.io-client";
buildRoom("room/[id]", { id: "abc" }); // "room/abc"
```

Chi tiết: [Room động (server)](https://github.com/theanh-it/nnn-socket.io/blob/main/README.vi.md#9-room-động-param)

---

## 8. Reconnect

Mặc định `autoRejoin: true` — sau reconnect tự `room:join` lại các phòng trong `joinedRooms`.

```ts
createNnnClient({
  url: "http://localhost:3000",
  onRejoinError(room, err) {
    console.warn("Không vào lại được", room, err);
  },
});
```

`client.disconnect()` xóa `joinedRooms` — không re-join.

---

## 9. API tham khảo

### `RoomHandle`

| Method | Mô tả |
|--------|-------|
| `join()` / `leave()` | Protocol + ack |
| `emit` / `emitJoined` | Gửi event không đợi ack |
| `emitAck` / `emitJoinedAck` | Gửi event + đợi ack từ server |
| `on` / `once` / `off` | Nghe `room:event` |
| `.joined` / `.params` / `.room` | Trạng thái client |

### `createNnnClient`

| Option | Mặc định |
|--------|----------|
| `url` | *(bắt buộc)* |
| `namespace` | `"/"` |
| `autoRejoin` | `true` |
| `ackTimeout` | `10000` |

Xem [README EN](https://github.com/theanh-it/nnn-socket.io-client/blob/main/README.md#9-api-reference) cho bảng đầy đủ.

---

## 10. Lỗi & xử lý sự cố

| Class | Khi nào |
|-------|---------|
| `NnnRoomError` | Ack `{ ok: false }` |
| `NnnAckTimeoutError` | Hết timeout (sai namespace, server tắt, …) |
| `NnnSocketError` | Cấu hình / param thiếu |

1. Server **nnn-socket.io ≥ 0.0.2**?
2. `connect()` OK?
3. `join()` OK?
4. Đã join trước `emit()` / `emitAck()`?

---

## 11. Browser & bundler

```ts
import { createNnnClient } from "nnn-socket.io-client";
```

Vite / React / Vue — cài `socket.io-client` (peer dep).

---

## 12. FAQ

**Không dùng server nnn-socket.io?**  
Chỉ khi server khác implement cùng protocol.

**Ack trên `notes:save`?**  
`await room.emitAck("save", payload)` — cần server ≥ 0.0.2.

**Nhiều phòng?**  
`await client.join("chat")` rồi `await client.join("notes")`.

---

## 13. Liên kết & License

- Server: [npm](https://www.npmjs.com/package/nnn-socket.io) · [GitHub](https://github.com/theanh-it/nnn-socket.io)
- [socket.io-client](https://socket.io/docs/v4/client-api/)
- [Changelog](./CHANGELOG.md)

MIT
