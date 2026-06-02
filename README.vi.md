# nnn-socket.io-client

[English](./README.md) | **Tiếng Việt**

> **Phiên bản:** 0.0.1 · **Peer dep:** [socket.io-client](https://socket.io/docs/v4/client-api/) ^4

Client chính thức cho server [nnn-socket.io](../nnn-socket.io/). Bọc `socket.io-client` để bạn không phải tự gõ `room:join`, prefix `chat:message`, hay join lại sau reconnect.

---

## Package này làm gì?

Server `nnn-socket.io` quy ước:

1. Client phải **vào phòng** bằng `room:join` (có ack).
2. Event trong phòng gửi dạng **`tên-phòng:tên-event`** (vd `chat:message`).
3. Room động trên server là file `room/[id]/index.ts` → client join chuỗi `"room/alpha"`.

Package client giúp:

| Việc thủ công (raw Socket.IO) | Với `nnn-socket.io-client` |
|-------------------------------|----------------------------|
| `socket.emit("room:join", { room: "chat" }, ack => …)` | `await chat.join()` |
| `socket.emit("chat:message", data)` | `chat.emit("message", data)` |
| Tự join lại sau mất mạng | `autoRejoin: true` (mặc định) |
| Tự ghép `"room/" + id` | `client.room("room/[id]", { id })` |

**Không bắt buộc:** app vẫn dùng `socket.io-client` thuần nếu implement đúng protocol. Package này chỉ giảm lỗi và boilerplate.

---

## Dành cho ai?

Bạn nên:

- Đã có (hoặc sẽ có) server dùng **`nnn-socket.io`**
- Biết cơ bản `async/await` và `socket.on` / `emit`

Chưa cần đọc hết README server — phần [Hướng dẫn 5 phút](#2-hướng-dẫn-5-phút) bên dưới đủ để chạy chat đơn giản.

---

## Mục lục

1. [Cài đặt](#1-cài-đặt)
2. [Hướng dẫn 5 phút](#2-hướng-dẫn-5-phút)
3. [Ba quy tắc cần nhớ](#3-ba-quy-tắc-cần-nhớ)
4. [Luồng kết nối](#4-luồng-kết-nối)
5. [Ánh xạ server ↔ client](#5-ánh-xạ-server--client)
6. [Ví dụ chat đầy đủ](#6-ví-dụ-chat-đầy-đủ)
7. [Room động](#7-room-động-param)
8. [Reconnect](#8-reconnect)
9. [API tham khảo](#9-api-tham-khảo)
10. [Lỗi & xử lý sự cố](#10-lỗi--xử-lý-sự-cố)
11. [Browser & bundler](#11-browser--bundler)
12. [FAQ](#12-faq)
13. [Liên kết & License](#13-liên-kết--license)

---

## 1. Cài đặt

```bash
bun add nnn-socket.io-client socket.io-client
# hoặc: npm install nnn-socket.io-client socket.io-client
```

`socket.io-client` là **peer dependency** — bạn phải cài cùng (npm 7+ thường tự gợi ý).

**Yêu cầu:** Node.js ≥ 18 hoặc Bun; TypeScript là tùy chọn (`peerDependenciesMeta`).

Chạy demo server (nếu clone monorepo):

```bash
cd ../nnn-socket.io && bun install && bun run demo
# http://localhost:3000/chat
```

---

## 2. Hướng dẫn 5 phút

Giả sử server đã có file `sockets/chat/index.ts` với handler `on.message` (xem [nnn-socket.io](../nnn-socket.io/README.vi.md)).

### Bước 1 — Tạo client

```ts
import { createNnnClient } from "nnn-socket.io-client";

const client = createNnnClient({
  url: "http://localhost:3000", // không gồn path namespace
  socketOptions: {
    auth: { username: "alice" }, // server có thể đọc trong beforeJoin
  },
});
```

### Bước 2 — Đăng ký listener (trước khi connect)

```ts
const chat = client.room("chat"); // "chat" = tên folder sockets/chat/

chat.on("message", (payload) => {
  console.log("Tin nhắn:", payload);
});
```

### Bước 3 — Kết nối và vào phòng

```ts
await client.connect();
await chat.join(); // gửi room:join, đợi ack { ok: true }
```

### Bước 4 — Gửi event

```ts
chat.emit("message", { text: "Xin chào!" });
// Trên dây thực tế là event "chat:message"
```

### Bước 5 — Rời phòng / ngắt kết nối

```ts
await chat.leave();
client.disconnect(); // xóa danh sách room đã join (không auto re-join)
```

---

## 3. Ba quy tắc cần nhớ

| # | Quy tắc | Hậu quả nếu sai |
|---|---------|------------------|
| 1 | **`connect()` trước `join()`** | Join có thể treo hoặc lỗi |
| 2 | **`join()` thành công trước `emit()` room** | Server bỏ qua event (im lặng) |
| 3 | **Tên room khớp server** (`"chat"` ↔ `sockets/chat/`) | Ack `{ ok: false, error: "unknown room" }` |

**Event namespace** (vd `ping` trong `sockets/index.ts`): dùng `client.emit` / `client.on` — **không** qua `room()`.

**Event broadcast tùy tên** (vd server emit `chat:welcome`): dùng `client.on("welcome", …)` hoặc đúng tên wire — không tự prefix thêm lần nữa.

---

## 4. Luồng kết nối

```
  App                    nnn-socket.io-client          Server nnn-socket.io
   │                              │                              │
   │  room("chat").on("message")  │                              │
   │─────────────────────────────►│  socket.on("chat:message")   │
   │                              │                              │
   │  connect()                   │──── WebSocket connect ────────►│
   │                              │                              │
   │  chat.join()                 │── room:join { room:"chat" }─►│
   │                              │◄── ack { ok, params } ───────│
   │                              │                              │
   │  chat.emit("message", data)  │── emit "chat:message" ───────►│ on.message
   │                              │◄── (server có thể broadcast) │
```

---

## 5. Ánh xạ server ↔ client

| Server | Client |
|--------|--------|
| `room:join` + ack | `await room.join()` hoặc `await client.join("chat")` |
| `room:leave` + ack | `await room.leave()` |
| `on.message` trong `sockets/chat/index.ts` | `chat.emit("message", x)` → wire `chat:message` |
| `on.ping` trong `sockets/index.ts` | `client.emit("ping", x)` |
| `sockets/room/[id]/index.ts` | `client.room("room/[id]", { id: "abc" })` |

`joinEvent`, `leaveEvent`, `namespace` phải **giống** server nếu bạn đổi mặc định.

---

## 6. Ví dụ chat đầy đủ

```ts
import { createNnnClient, NnnRoomError } from "nnn-socket.io-client";

const client = createNnnClient({
  url: "http://localhost:3000",
  socketOptions: { auth: { username: "alice" } },
});

const chat = client.room("chat");

chat.on("message", (payload) => console.log("Nhận:", payload));
chat.on("welcome", (data) => console.log("Welcome:", data)); // nếu server emit chat:welcome

await client.connect();

try {
  const { room, params } = await chat.join();
  console.log("Đã vào", room, params); // params thường {} với room tĩnh
  chat.emit("message", { text: "Xin chào!" });
} catch (err) {
  if (err instanceof NnnRoomError) {
    console.error("Join bị từ chối:", err.ack.error);
  } else {
    throw err;
  }
}

// Khi xong
await chat.leave();
client.disconnect();
```

---

## 7. Room động `[param]`

Trên server, file `sockets/room/[id]/index.ts` nghĩa là mỗi phòng cụ thể có tên **`room/<giá-trị-id>`**, không phải chuỗi `"room/[id]"`.

| File server | Bạn join | `params` sau ack |
|-------------|----------|------------------|
| `sockets/room/[id]/index.ts` | `"room/abc"` | `{ id: "abc" }` |
| `sockets/game/[matchId]/lobby/index.ts` | `"game/m1/lobby"` | `{ matchId: "m1" }` |

### Cách dùng (khuyến nghị)

```ts
const room = client.room("room/[id]", { id: "alpha" });
// room.room === "room/alpha"

room.on("said", console.log);

await client.connect();
await room.join();
console.log(room.params); // { id: "alpha" }

room.emit("say", "Hi"); // wire: "room/alpha:say"
```

### Cách khác

```ts
import { buildRoom } from "nnn-socket.io-client";

const name = buildRoom("room/[id]", { id: "alpha" });
await client.join(name);
// hoặc: await client.join("room/[id]", { id: "alpha" });
```

### Đổi phòng (một phòng tại một thời điểm)

```ts
async function switchRoom(id: string) {
  const next = client.room("room/[id]", { id });
  const prev = client.joinedRooms.find((r) => r.startsWith("room/"));
  if (prev) await client.leave(prev);
  return next.join();
}
```

### Lưu ý

- Giá trị `[param]` **không chứa `/`**.
- Tên phòng **không chứa `:`** (server tách `phòng:event` bằng dấu `:`).
- Chi tiết server: [Room động](../nnn-socket.io/README.vi.md#9-room-động-param) · Demo: [room.html](../nnn-socket.io/demo/room.html)

---

## 8. Reconnect

| Hành động | `autoRejoin` (mặc định `true`) |
|-----------|-------------------------------|
| Mất mạng / `socket.disconnect()` rồi connect lại | Tự `room:join` lại các phòng trong `joinedRooms` |
| `client.disconnect()` | Xóa `joinedRooms` — **không** re-join |

```ts
const client = createNnnClient({
  url: "http://localhost:3000",
  onRejoinError(room, err) {
    console.warn("Không vào lại được", room, err);
    // room đã bị xóa khỏi joinedRooms — có thể join() thủ công
  },
  // hoặc: logRejoinErrors: true
});
```

Tắt auto re-join: `autoRejoin: false`.

---

## 9. API tham khảo

### `createNnnClient(options)`

| Option | Mặc định | Mô tả |
|--------|----------|-------|
| `url` | *(bắt buộc)* | URL server, vd `http://localhost:3000` |
| `namespace` | `"/"` | Khớp `nnnSocketIo({ namespace })` |
| `joinEvent` | `"room:join"` | Khớp server |
| `leaveEvent` | `"room:leave"` | Khớp server |
| `autoRejoin` | `true` | Join lại sau reconnect |
| `ackTimeout` | `10000` | Timeout ack join/leave (ms) |
| `socketOptions` | `{}` | Truyền vào `io()` — `auth`, `transports`, … |
| `onRejoinError` | — | Callback khi re-join thất bại |
| `logRejoinErrors` | `false` | `console.warn` nếu không có callback |

### `NnnSocketClient`

| Thành viên | Mô tả |
|------------|-------|
| `connect()` | Mở kết nối (socket `autoConnect: false`) |
| `disconnect()` | Ngắt và xóa `joinedRooms` |
| `room(name)` / `room(template, params)` | Lấy `RoomHandle` |
| `join` / `leave` | Shortcut giống `room(...).join()` |
| `on` / `once` / `off` / `emit` | Event **namespace** (không prefix room) |
| `joinedRooms` | Danh sách tên phòng đã join thành công |
| `socket` | Instance `socket.io-client` gốc |

### `RoomHandle` (`client.room("chat")`)

| Method / prop | Mô tả |
|---------------|-------|
| `join()` / `leave()` | Protocol + ack; lỗi → `NnnRoomError` |
| `emit(event, ...args)` | Gửi `chat:event` |
| `emitJoined(event, ...args)` | `join()` rồi `emit` |
| `on` / `once` / `off` | Nghe `chat:event`; `on` trả hàm unsubscribe |
| `.joined` | Đã join phía client |
| `.params` | Params từ ack (room động) |
| `.room` | Tên phòng đã resolve |

### `buildRoom(template, params)`

```ts
buildRoom("room/[id]", { id: "abc" }); // "room/abc"
```

Thiếu key → `NnnSocketError`.

---

## 10. Lỗi & xử lý sự cố

### Các class lỗi

| Class | Khi nào |
|-------|---------|
| `NnnRoomError` | Server ack `{ ok: false, error }` |
| `NnnAckTimeoutError` | Không nhận ack (sai namespace, server tắt, …) |
| `NnnSocketError` | Cấu hình client (thiếu `url`, thiếu param `buildRoom`, …) |

### Checklist (theo thứ tự)

1. Server chạy và log có `Registered … room(s): chat, …`?
2. `await client.connect()` thành công? (không `connect_error`)
3. `await room.join()` — ack `ok: true`? (bắt `NnnRoomError`)
4. `namespace` client = server?
5. Đã `join()` trước `emit()`?
6. Tên event: `chat.emit("message")` không phải `emit("chat:message")` trên handle (handle đã prefix).

| Triệu chứng | Nguyên nhân thường gặp |
|-------------|-------------------------|
| Không nhận tin nhắn | Chưa join / listener đăng ký sau emit |
| `NnnRoomError: unknown room` | Sai tên room hoặc thiếu file server |
| `NnnAckTimeoutError` on join | Sai namespace hoặc server không có `room:join` |
| Sau reconnect không nhận event | Re-join fail — xem `onRejoinError` |

---

## 11. Browser & bundler

Vite / React / Vue:

```bash
npm install nnn-socket.io-client socket.io-client
```

```ts
import { createNnnClient } from "nnn-socket.io-client";
```

Build package target browser; `socket.io-client` phải có trong bundle (peer dep).

HTML + CDN `socket.io` + ESM bundle từ `dist/index.js` — xem [socket.io-client](https://socket.io/docs/v4/client-api/).

---

## 12. FAQ

**Có dùng được không có server nnn-socket.io?**  
Chỉ khi server khác implement đúng `room:join` / `room:leave` và prefix `room:event`.

**Có cần TypeScript?**  
Không. Import từ `dist/index.js` hoặc types tùy chọn.

**Một client nhiều phòng?**  
Có — `await client.join("chat")` rồi `await client.join("game/lobby")`.

**Ack trên `chat:save`?**  
Room `emit` không hỗ trợ ack. Dùng `client.socket.on("chat:save", (data, ack) => …)` thủ công.

**Khác gì `socket.io-client` thuần?**  
Thuần: bạn tự protocol. Package này: convention của `nnn-socket.io` có sẵn.

---

## 13. Liên kết & License

- Server: [nnn-socket.io](../nnn-socket.io/) · [README server (VI)](../nnn-socket.io/README.vi.md)
- [socket.io-client docs](https://socket.io/docs/v4/client-api/)

MIT
