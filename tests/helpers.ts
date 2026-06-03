import { createServer } from "http";
import { Server } from "socket.io";
import { nnnSocketIo } from "../../nnn-socket.io/src/index";
import path from "path";
import { mkdirSync, writeFileSync } from "fs";

/** Relative to package root — must match what `nnnSocketIo` resolves via `join(process.cwd(), dir)`. */
export const TEST_SOCKETS_REL = "tests/fixtures/test-sockets-client";

/** Absolute path for writing fixture files. */
export const TEST_SOCKETS_DIR = path.join(process.cwd(), TEST_SOCKETS_REL);

export const startTestServer = async (opts?: {
  namespace?: string;
  dir?: string;
}): Promise<{
  port: number;
  stop: () => Promise<void>;
}> => {
  const httpServer = createServer();
  const io = new Server(httpServer, { cors: { origin: "*" } });
  nnnSocketIo(io, {
    dir: opts?.dir ?? TEST_SOCKETS_REL,
    namespace: opts?.namespace ?? "/",
    silent: true,
  });

  const port: number = await new Promise((resolve) => {
    httpServer.listen(0, () => {
      const addr = httpServer.address();
      resolve(typeof addr === "object" && addr ? addr.port : 0);
    });
  });

  const stop = async () => {
    try {
      io.engine.close();
    } catch {
      // ignore
    }
    if (typeof (httpServer as any).closeAllConnections === "function") {
      (httpServer as any).closeAllConnections();
    }
    if (httpServer.listening) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  };

  return { port, stop };
};

export const writeChatRoom = (opts?: { blockRejoin?: boolean }) => {
  const dir = path.join(TEST_SOCKETS_DIR, "chat");
  mkdirSync(dir, { recursive: true });
  const blockGuard = opts?.blockRejoin
    ? `if (globalThis.__nnnClientTestBlockJoin) return next(new Error("rejoin blocked"));`
    : "";
  writeFileSync(
    path.join(dir, "index.ts"),
    `module.exports = {
      beforeJoin(socket, ctx, next) {
        ${blockGuard}
        if (!socket.handshake.auth?.user) return next(new Error("no user"));
        next();
      },
      onJoin(socket, ctx) {
        socket.emit("chat:welcome", { room: ctx.room });
      },
      on: {
        message(socket, ctx, payload) {
          socket.nsp.to(ctx.room).emit("chat:message", payload);
        },
      },
      onLeave(socket, ctx) {
        socket.emit("chat:bye", { room: ctx.room });
      },
    };`
  );
};

export const writeNotesRoom = () => {
  const dir = path.join(TEST_SOCKETS_DIR, "notes");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, "index.ts"),
    `module.exports = {
      on: {
        save(socket, ctx, payload, ack) {
          if (typeof ack !== "function") return;
          const title = String(payload?.title ?? "").trim();
          if (!title) return ack({ ok: false, error: "title required" });
          ack({ ok: true, id: "note-1", room: ctx.room, title });
        },
      },
    };`
  );
};

export const writeDynamicRoom = () => {
  const dir = path.join(TEST_SOCKETS_DIR, "room", "[id]");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, "index.ts"),
    `module.exports = {
      on: {
        say(socket, ctx, text) {
          socket.nsp.to(ctx.room).emit(ctx.room + ":echo", {
            roomId: ctx.params.id,
            text: String(text ?? ""),
          });
        },
      },
    };`
  );
};

export const clearRequireCacheForFixtures = () => {
  const cache = (require as any).cache as Record<string, unknown> | undefined;
  if (!cache) return;
  for (const key of Object.keys(cache)) {
    if (key.includes("test-sockets-client")) delete cache[key];
  }
};
