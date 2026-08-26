import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type {
  RuntimeContext,
  RuntimeCompactionOptions,
} from "../fixed-autocompact-runtime.ts";
import { createRuntime } from "../fixed-autocompact-runtime.ts";
import fixedAutocompact from "../index.ts";

interface FakeContextOptions {
  tokens?: number;
  idle: boolean;
  hasUI?: boolean;
  throwOnCompact?: boolean;
}

interface FakeContext extends RuntimeContext {
  continueAfterCompaction?: () => void;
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
    continueAfterCompaction: () => calls.push("continue"),
    complete: () => callbacks?.onComplete?.(),
    fail: (error) => callbacks?.onError?.(error),
  };

  return context;
}

describe("createRuntime", () => {
  it("does not warn while more than 25k tokens remain", () => {
    const runtime = createRuntime(100_000);
    const ctx = fakeContext({ tokens: 74_999, idle: true });

    runtime.check(ctx);

    assert.deepEqual(ctx.notifications, []);
    assert.deepEqual(ctx.calls, []);
  });

  it("warns at 25k, 10k, and 5k remaining tokens", () => {
    const runtime = createRuntime(100_000);
    const ctx = fakeContext({ tokens: 74_999, idle: true });

    runtime.check(ctx);
    ctx.usage = { tokens: 75_000 };
    runtime.check(ctx);
    ctx.usage = { tokens: 90_000 };
    runtime.check(ctx);
    ctx.usage = { tokens: 95_000 };
    runtime.check(ctx);

    assert.deepEqual(ctx.notifications, [
      { message: "~25k tokens to compact", level: "warning" },
      { message: "~10k tokens to compact", level: "warning" },
      { message: "~5k tokens to compact", level: "warning" },
    ]);
    assert.deepEqual(ctx.calls, []);
  });

  it("emits only the lowest warning threshold reached when usage jumps", () => {
    const runtime = createRuntime(100_000);
    const ctx = fakeContext({ tokens: 95_000, idle: true });

    runtime.check(ctx);
    runtime.check(ctx);

    assert.deepEqual(ctx.notifications, [
      { message: "~5k tokens to compact", level: "warning" },
    ]);
  });

  it("does not emit higher warnings after a lower warning was reached", () => {
    const runtime = createRuntime(100_000);
    const ctx = fakeContext({ tokens: 95_000, idle: true });

    runtime.check(ctx);
    ctx.usage = { tokens: 90_000 };
    runtime.check(ctx);

    assert.deepEqual(ctx.notifications, [
      { message: "~5k tokens to compact", level: "warning" },
    ]);
  });

  it("resets warning state after compaction completion, failure, and reset", () => {
    const runtime = createRuntime(100_000);
    const ctx = fakeContext({ tokens: 95_000, idle: true });

    runtime.check(ctx);
    ctx.usage = { tokens: 100_000 };
    runtime.check(ctx);
    ctx.complete();
    ctx.usage = { tokens: 90_000 };
    runtime.check(ctx);
    ctx.usage = { tokens: 100_000 };
    runtime.check(ctx);
    ctx.fail(new Error("compaction failed"));
    ctx.usage = { tokens: 95_000 };
    runtime.check(ctx);
    runtime.reset();
    ctx.usage = { tokens: 90_000 };
    runtime.check(ctx);

    assert.deepEqual(
      ctx.notifications.filter(({ level }) => level === "warning"),
      [
        { message: "~5k tokens to compact", level: "warning" },
        { message: "~10k tokens to compact", level: "warning" },
        { message: "~5k tokens to compact", level: "warning" },
        { message: "~10k tokens to compact", level: "warning" },
      ],
    );
  });

  it("does not abort an active turn before compacting", () => {
    const runtime = createRuntime(100);
    const ctx = fakeContext({ tokens: 100, idle: false });

    runtime.check(ctx);

    assert.deepEqual(ctx.calls, ["compact"]);
    assert.deepEqual(
      ctx.notifications.map(({ message, level }) => ({ message, level })),
      [{ message: "Compaction started", level: "info" }],
    );
  });

  it("continues an active turn after compaction", () => {
    const runtime = createRuntime(100);
    const ctx = fakeContext({ tokens: 100, idle: false });

    runtime.check(ctx);
    ctx.complete();

    assert.deepEqual(ctx.calls, ["compact", "continue"]);
  });

  it("does not continue idle compaction", () => {
    const runtime = createRuntime(100);
    const ctx = fakeContext({ tokens: 100, idle: true });

    runtime.check(ctx);
    ctx.complete();

    assert.deepEqual(ctx.calls, ["compact"]);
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
    const runtime = createRuntime(100_000);
    const ctx = fakeContext({ tokens: 50_000, idle: false });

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

  it("does not emit token warnings in headless mode", () => {
    const runtime = createRuntime(100_000);
    const ctx = fakeContext({ tokens: 95_000, idle: true, hasUI: false });

    runtime.check(ctx);

    assert.deepEqual(ctx.notifications, []);
    assert.deepEqual(ctx.calls, []);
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

describe("fixed autocompact extension adapter", () => {
  function fakeApi() {
    const handlers = new Map<string, Array<(event: unknown, ctx: ExtensionContext) => unknown>>();
    const messages: Array<{ content: string; options?: { deliverAs?: "steer" | "followUp" } }> = [];
    const pi = {
      on(event: string, handler: (event: unknown, ctx: ExtensionContext) => unknown) {
        const eventHandlers = handlers.get(event) ?? [];
        eventHandlers.push(handler);
        handlers.set(event, eventHandlers);
      },
      sendUserMessage(content: string, options?: { deliverAs?: "steer" | "followUp" }) {
        messages.push({ content, options });
      },
    } as unknown as ExtensionAPI;
    return { handlers, messages, pi };
  }

  function fakeContext(cwd: string, tokens: number, idle = true) {
    let compactCalls = 0;
    let complete: (() => void) | undefined;
    const context = {
      cwd,
      hasUI: false,
      ui: { notify() {} },
      mode: "print",
      isIdle: () => idle,
      isProjectTrusted: () => true,
      getContextUsage: () => ({ tokens, contextWindow: 1000, percent: tokens / 10 }),
      abort() {},
      compact(options: { onComplete?: () => void }) {
        compactCalls++;
        complete = options.onComplete;
      },
      settings: undefined,
    } as unknown as ExtensionContext;
    return { context, compactCalls: () => compactCalls, complete: () => complete?.() };
  }

  it("keeps threshold handlers inactive when disabled", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "fixed-autocompact-disabled-"));
    const { handlers, pi } = fakeApi();
    fixedAutocompact(pi);
    const sessionStart = handlers.get("session_start")?.[0];
    assert.ok(sessionStart);
    await sessionStart({ type: "session_start", reason: "startup" }, fakeContext(cwd, 42).context);
    assert.deepEqual([...handlers.keys()], ["session_start", "session_shutdown"]);
  });

  it("registers lifecycle handlers and checks at the inclusive threshold", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "fixed-autocompact-enabled-"));
    await mkdir(join(cwd, ".pi"));
    await writeFile(join(cwd, ".pi", "settings.json"), JSON.stringify({ fixedAutocompact: { enabled: true, contextTokens: 42 } }));
    const { handlers, pi } = fakeApi();
    fixedAutocompact(pi);
    const sessionStart = handlers.get("session_start")?.[0];
    assert.ok(sessionStart);
    const fake = fakeContext(cwd, 42);
    (fake.context as ExtensionContext & { settings?: unknown }).settings = {
      fixedAutocompact: { enabled: true, contextTokens: 42 },
    };
    await sessionStart({ type: "session_start", reason: "startup" }, fake.context);
    assert.deepEqual([...handlers.keys()], ["session_start", "session_shutdown", "before_provider_request", "turn_end", "tool_result"]);
    const providerGuard = handlers.get("before_provider_request")?.[0];
    assert.ok(providerGuard);
    await providerGuard({ type: "before_provider_request", payload: {} }, fake.context);
    assert.equal(fake.compactCalls(), 1);
  });

  it("continues an active turn through a follow-up message without aborting it", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "fixed-autocompact-active-"));
    const { handlers, messages, pi } = fakeApi();
    fixedAutocompact(pi);
    const sessionStart = handlers.get("session_start")?.[0];
    assert.ok(sessionStart);
    const fake = fakeContext(cwd, 42, false);
    let abortCalls = 0;
    fake.context.abort = () => {
      abortCalls++;
    };
    (fake.context as ExtensionContext & { settings?: unknown }).settings = {
      fixedAutocompact: { enabled: true, contextTokens: 42 },
    };
    await sessionStart({ type: "session_start", reason: "startup" }, fake.context);
    const providerGuard = handlers.get("before_provider_request")?.[0];
    assert.ok(providerGuard);
    await providerGuard({ type: "before_provider_request", payload: {} }, fake.context);
    fake.complete();

    assert.equal(abortCalls, 0);
    assert.deepEqual(messages, [{
      content: "Continue the interrupted task.",
      options: { deliverAs: "followUp" },
    }]);
  });

  it("does not continue an idle compaction", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "fixed-autocompact-idle-"));
    const { handlers, messages, pi } = fakeApi();
    fixedAutocompact(pi);
    const sessionStart = handlers.get("session_start")?.[0];
    assert.ok(sessionStart);
    const fake = fakeContext(cwd, 42, true);
    (fake.context as ExtensionContext & { settings?: unknown }).settings = {
      fixedAutocompact: { enabled: true, contextTokens: 42 },
    };
    await sessionStart({ type: "session_start", reason: "startup" }, fake.context);
    const providerGuard = handlers.get("before_provider_request")?.[0];
    assert.ok(providerGuard);
    await providerGuard({ type: "before_provider_request", payload: {} }, fake.context);
    fake.complete();

    assert.deepEqual(messages, []);
  });
});
