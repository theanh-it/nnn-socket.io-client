import { describe, it, expect, beforeAll, afterAll, beforeEach } from "bun:test";
import {
  createNnnClient,
  buildRoom,
  NnnRoomError,
  NnnAckTimeoutError,
  NnnSocketError,
} from "../src/index";
import { existsSync, mkdirSync, rmSync } from "fs";
import {
  TEST_SOCKETS_DIR,
  startTestServer,
  writeChatRoom,
  writeDynamicRoom,
  writeNotesRoom,
  clearRequireCacheForFixtures,
} from "./helpers";

/** Shared fixture dir — `bun test --concurrency 1` avoids parallel wipes (see package.json). */
describe("nnn-socket.io-client", () => {
  beforeAll(() => {
    if (existsSync(TEST_SOCKETS_DIR)) {
      rmSync(TEST_SOCKETS_DIR, { recursive: true, force: true });
    }
    mkdirSync(TEST_SOCKETS_DIR, { recursive: true });
  });

  afterAll(() => {
    if (existsSync(TEST_SOCKETS_DIR)) {
      rmSync(TEST_SOCKETS_DIR, { recursive: true, force: true });
    }
  });

  beforeEach(() => {
    if (existsSync(TEST_SOCKETS_DIR)) {
      rmSync(TEST_SOCKETS_DIR, { recursive: true, force: true });
    }
    mkdirSync(TEST_SOCKETS_DIR, { recursive: true });
    clearRequireCacheForFixtures();
  });

  it("connect và join room thành công", async () => {
    writeChatRoom();
    const { port, stop } = await startTestServer();

    try {
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        socketOptions: { auth: { user: "alice" } },
      });

      const welcome = new Promise<any>((resolve) =>
        client.room("chat").once("welcome", resolve)
      );

      await client.connect();
      const result = await client.join("chat");

      expect(result.room).toBe("chat");
      expect(result.params).toEqual({});
      expect(client.joinedRooms).toContain("chat");

      const data = await welcome;
      expect(data.room).toBe("chat");

      client.disconnect();
    } finally {
      await stop();
    }
  });

  it("join bị từ chối → NnnRoomError", async () => {
    writeChatRoom();
    const { port, stop } = await startTestServer();

    try {
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        ackTimeout: 3000,
      });
      await client.connect();

      await expect(client.join("chat")).rejects.toBeInstanceOf(NnnRoomError);
      client.disconnect();
    } finally {
      await stop();
    }
  });

  it("emit/on room event với auto-prefix", async () => {
    writeChatRoom();
    const { port, stop } = await startTestServer();

    try {
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        socketOptions: { auth: { user: "bob" } },
      });

      const chat = client.room("chat");
      const received = new Promise<any>((resolve) =>
        chat.on("message", resolve)
      );

      await client.connect();
      await chat.join();
      chat.emit("message", { text: "hello" });

      const payload = await received;
      expect(payload.text).toBe("hello");

      client.disconnect();
    } finally {
      await stop();
    }
  });

  it("emitJoined tự join rồi emit", async () => {
    writeChatRoom();
    const { port, stop } = await startTestServer();

    try {
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        socketOptions: { auth: { user: "carol" } },
      });

      const chat = client.room("chat");
      const received = new Promise<any>((resolve) =>
        chat.on("message", resolve)
      );

      await client.connect();
      await chat.emitJoined("message", { text: "auto" });

      expect((await received).text).toBe("auto");
      expect(chat.joined).toBe(true);

      client.disconnect();
    } finally {
      await stop();
    }
  });

  it("leave room và nhận chat:bye", async () => {
    writeChatRoom();
    const { port, stop } = await startTestServer();

    try {
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        socketOptions: { auth: { user: "dave" } },
      });

      const chat = client.room("chat");
      const bye = new Promise<any>((resolve) => chat.once("bye", resolve));

      await client.connect();
      await chat.join();
      await chat.leave();

      expect(chat.joined).toBe(false);
      expect(client.joinedRooms).not.toContain("chat");

      const payload = await bye;
      expect(payload.room).toBe("chat");

      client.disconnect();
    } finally {
      await stop();
    }
  });

  it("buildRoom cho room động", () => {
    expect(buildRoom("room/[id]", { id: "abc" })).toBe("room/abc");
    expect(buildRoom("game/[matchId]/lobby", { matchId: "m1" })).toBe(
      "game/m1/lobby"
    );
  });

  it("room(template, params) trùng handle với room đã resolve", () => {
    const client = createNnnClient({ url: "http://localhost:0" });
    const a = client.room("room/[id]", { id: "alpha" });
    const b = client.room("room/alpha");
    expect(a).toBe(b);
    expect(a.room).toBe("room/alpha");
  });

  it("room(template, params) thiếu param → NnnSocketError", () => {
    const client = createNnnClient({ url: "http://localhost:0" });
    expect(() => client.room("room/[id]", {})).toThrow(NnnSocketError);
  });

  it("E2E room động: join params + emit/on", async () => {
    writeDynamicRoom();
    const { port, stop } = await startTestServer();

    try {
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        ackTimeout: 3000,
      });
      const room = client.room("room/[id]", { id: "alpha" });
      const received = new Promise<any>((resolve) =>
        room.once("echo", resolve)
      );

      await client.connect();
      const result = await room.join();

      expect(result.room).toBe("room/alpha");
      expect(result.params).toEqual({ id: "alpha" });
      expect(room.params).toEqual({ id: "alpha" });
      expect(client.joinedRooms).toContain("room/alpha");

      room.emit("say", "hello");
      const payload = await received;
      expect(payload.roomId).toBe("alpha");
      expect(payload.text).toBe("hello");

      client.disconnect();
    } finally {
      await stop();
    }
  });

  it("join(template, params) E2E room động", async () => {
    writeDynamicRoom();
    const { port, stop } = await startTestServer();

    try {
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        ackTimeout: 3000,
      });
      await client.connect();
      const result = await client.join("room/[id]", { id: "beta" });

      expect(result.room).toBe("room/beta");
      expect(result.params).toEqual({ id: "beta" });
      expect(client.room("room/beta").joined).toBe(true);

      client.disconnect();
    } finally {
      await stop();
    }
  });

  it("connect() reject khi connect_error", async () => {
    const client = createNnnClient({
      url: "http://127.0.0.1:1",
      socketOptions: {
        transports: ["websocket"],
        timeout: 500,
        reconnection: false,
      },
    });

    await expect(client.connect()).rejects.toBeDefined();
  });

  it("namespace client khác server → join timeout", async () => {
    writeChatRoom();
    const { port, stop } = await startTestServer({ namespace: "/app" });

    try {
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        namespace: "/",
        ackTimeout: 800,
        socketOptions: { auth: { user: "ns-test" } },
      });

      await client.connect();
      await expect(client.join("chat")).rejects.toBeInstanceOf(
        NnnAckTimeoutError
      );

      client.disconnect();
    } finally {
      await stop();
    }
  });

  it("onRejoinError khi re-join thất bại sau reconnect", async () => {
    (globalThis as { __nnnClientTestBlockJoin?: boolean }).__nnnClientTestBlockJoin =
      false;
    writeChatRoom({ blockRejoin: true });
    const { port, stop } = await startTestServer();

    try {
      const errors: { room: string; error: unknown }[] = [];
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        socketOptions: { auth: { user: "rejoin-err" } },
        autoRejoin: true,
        onRejoinError: (room, error) => errors.push({ room, error }),
      });

      await client.connect();
      await client.join("chat");
      expect(client.joinedRooms).toContain("chat");

      (globalThis as { __nnnClientTestBlockJoin?: boolean }).__nnnClientTestBlockJoin =
        true;
      client.socket.disconnect();
      await new Promise((r) => setTimeout(r, 80));

      const reconnected = new Promise<void>((resolve) =>
        client.socket.once("connect", () => resolve())
      );
      client.socket.connect();
      await reconnected;

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("onRejoinError not called")),
          3000
        );
        const check = () => {
          if (errors.length > 0) {
            clearTimeout(timer);
            resolve();
          } else {
            setTimeout(check, 50);
          }
        };
        check();
      });

      expect(errors[0].room).toBe("chat");
      expect(errors[0].error).toBeInstanceOf(NnnRoomError);
      expect(client.joinedRooms).not.toContain("chat");
      expect(client.room("chat").joined).toBe(false);

      client.disconnect();
    } finally {
      (globalThis as { __nnnClientTestBlockJoin?: boolean }).__nnnClientTestBlockJoin =
        false;
      await stop();
    }
  });

  it("emitAck trên room event (notes:save)", async () => {
    writeNotesRoom();
    const { port, stop } = await startTestServer();

    try {
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        ackTimeout: 3000,
      });
      const notes = client.room("notes");

      await client.connect();
      await notes.join();

      const res = await notes.emitAck<{ ok: boolean; id?: string; title?: string }>(
        "save",
        { title: "Hello" }
      );
      expect(res.ok).toBe(true);
      expect(res.id).toBe("note-1");
      expect(res.title).toBe("Hello");

      client.disconnect();
    } finally {
      await stop();
    }
  });

  it("emitJoinedAck tự join rồi emitAck", async () => {
    writeNotesRoom();
    const { port, stop } = await startTestServer();

    try {
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        ackTimeout: 3000,
      });
      const notes = client.room("notes");

      await client.connect();
      const res = await notes.emitJoinedAck<{ ok: boolean; title?: string }>(
        "save",
        { title: "Auto" }
      );
      expect(res.ok).toBe(true);
      expect(res.title).toBe("Auto");
      expect(notes.joined).toBe(true);

      client.disconnect();
    } finally {
      await stop();
    }
  });

  it("autoRejoin sau reconnect", async () => {
    writeChatRoom();
    const { port, stop } = await startTestServer();

    try {
      const client = createNnnClient({
        url: `http://localhost:${port}`,
        socketOptions: { auth: { user: "eve" } },
        autoRejoin: true,
      });

      await client.connect();
      await client.join("chat");
      expect(client.room("chat").joined).toBe(true);

      client.socket.disconnect();
      await new Promise((r) => setTimeout(r, 100));

      const reconnected = new Promise<void>((resolve) =>
        client.socket.once("connect", () => resolve())
      );
      client.socket.connect();
      await reconnected;
      await new Promise((r) => setTimeout(r, 150));

      expect(client.room("chat").joined).toBe(true);
      expect(client.joinedRooms).toContain("chat");

      client.disconnect();
    } finally {
      await stop();
    }
  });
});
