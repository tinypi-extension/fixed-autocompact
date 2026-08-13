import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  RuntimeContext,
  RuntimeCompactionOptions,
} from "../fixed-autocompact-runtime.ts";
import { createRuntime } from "../fixed-autocompact-runtime.ts";

interface FakeContextOptions {
  tokens?: number;
  idle: boolean;
  hasUI?: boolean;
  throwOnCompact?: boolean;
}

interface FakeContext extends RuntimeContext {
  calls: string[];
  notifications: Array<{
    message: string;
    level: "info" | "warning" | "error";
  }>;
  usage: { tokens: number } | undefined;
  complete(): void;
  fail(error: Error): void;
}

function fakeContext({
  tokens = 100,
  idle,
  hasUI = true,
  throwOnCompact = false,
}: FakeContextOptions): FakeContext {
  const calls: string[] = [];
  const notifications: FakeContext["notifications"] = [];
  let callbacks: RuntimeCompactionOptions | undefined;

  const context: FakeContext = {
    calls,
    notifications,
    usage: { tokens },
    hasUI,
    isIdle: () => idle,
    getContextUsage: () => context.usage,
    abort: () => calls.push("abort"),
    compact: (options) => {
      calls.push("compact");
      if (throwOnCompact) {
        throw new Error("compact threw");
      }
      callbacks = options;
    },
    ui: {
      notify: (message, level) => notifications.push({ message, level }),
    },
    complete: () => callbacks?.onComplete?.(),
    fail: (error) => callbacks?.onError?.(error),
  };

  return context;
}

describe("createRuntime", () => {
  it("aborts before compacting during an active turn", () => {
    const runtime = createRuntime(100);
    const ctx = fakeContext({ tokens: 100, idle: false });

    runtime.check(ctx);

    assert.deepEqual(ctx.calls.slice(0, 2), ["abort", "compact"]);
    assert.deepEqual(
      ctx.notifications.map(({ message, level }) => ({ message, level })),
      [{ message: "Compaction started", level: "info" }],
    );
  });

  it("compacts directly while idle", () => {
    const runtime = createRuntime(100);
    const ctx = fakeContext({ tokens: 100, idle: true });

    runtime.check(ctx);

    assert.deepEqual(ctx.calls, ["compact"]);
  });

  it("deduplicates repeated observations while compacting", () => {
    const runtime = createRuntime(100);
    const ctx = fakeContext({ tokens: 100, idle: false });

    runtime.check(ctx);
    runtime.check(ctx);

    assert.equal(ctx.calls.filter((call) => call === "compact").length, 1);
    assert.equal(ctx.notifications.length, 1);
  });

  it("does not trigger below the threshold or without usage", () => {
    const runtime = createRuntime(100);
    const ctx = fakeContext({ tokens: 99, idle: false });

    runtime.check(ctx);
    ctx.usage = undefined;
    runtime.check(ctx);

    assert.deepEqual(ctx.calls, []);
    assert.deepEqual(ctx.notifications, []);
  });

  it("clears the guard after completion and failure", () => {
    const runtime = createRuntime(100);
    const ctx = fakeContext({ tokens: 100, idle: true });

    runtime.check(ctx);
    ctx.complete();
    runtime.check(ctx);
    ctx.fail(new Error("compaction failed"));
    runtime.check(ctx);

    assert.equal(ctx.calls.filter((call) => call === "compact").length, 3);
    assert.deepEqual(
      ctx.notifications.map(({ message, level }) => ({ message, level })),
      [
        { message: "Compaction started", level: "info" },
        { message: "Compaction completed", level: "info" },
        { message: "Compaction started", level: "info" },
        { message: "Compaction failed: compaction failed", level: "error" },
        { message: "Compaction started", level: "info" },
      ],
    );
  });

  it("does not call UI in headless mode", () => {
    const runtime = createRuntime(100);
    const ctx = fakeContext({ tokens: 100, idle: true, hasUI: false });

    runtime.check(ctx);

    assert.deepEqual(ctx.notifications, []);
  });

  it("clears the guard when compact throws synchronously", () => {
    const runtime = createRuntime(100);
    const ctx = fakeContext({ tokens: 100, idle: true, throwOnCompact: true });

    runtime.check(ctx);
    runtime.check(ctx);

    assert.deepEqual(ctx.calls, ["compact", "compact"]);
    assert.deepEqual(
      ctx.notifications.map(({ message, level }) => ({ message, level })),
      [
        { message: "Compaction started", level: "info" },
        { message: "Compaction failed: compact threw", level: "error" },
        { message: "Compaction started", level: "info" },
        { message: "Compaction failed: compact threw", level: "error" },
      ],
    );
  });

  it("resets an in-flight compaction guard", () => {
    const runtime = createRuntime(100);
    const ctx = fakeContext({ tokens: 100, idle: true });

    runtime.check(ctx);
    runtime.reset();
    runtime.check(ctx);

    assert.equal(ctx.calls.filter((call) => call === "compact").length, 2);
  });
});
