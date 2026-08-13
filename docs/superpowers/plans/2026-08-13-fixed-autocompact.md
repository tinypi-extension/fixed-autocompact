# Fixed Autocompact Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and install a global Pi extension that independently aborts, compacts, and retries the parent session and every `pi-subagents` child session whenever that process's total context usage reaches a configurable inclusive threshold.

**Architecture:** A focused TypeScript extension reads the resolved custom `fixedAutocompact` setting at session start, normalizes an opt-in flag and threshold, and registers lifecycle hooks around provider requests and context-producing message/tool boundaries. A small pure configuration/helper layer makes validation and trigger decisions testable; a process-local runtime coordinator owns one-shot guards, abort-before-compact ordering, notifications, and reset behavior. The extension is loaded in children through `subagents.defaultExtensions`; each child process has independent state and calls only Pi's documented `getContextUsage()`, `abort()`, and `compact()` APIs. It never edits session files directly.

**Tech Stack:** TypeScript loaded by Pi through Jiti, Node.js built-ins only, `@earendil-works/pi-coding-agent` extension APIs, Node's built-in test runner or the repository's chosen test runner.

## Global Constraints

- Configuration key is exactly `fixedAutocompact`.
- `fixedAutocompact.enabled` defaults to `false`; only boolean `true` enables the feature.
- Invalid or missing `contextTokens` falls back to exactly `100000` when enabled.
- Trigger comparison is inclusive: `totalContextTokens >= contextTokens`.
- Total context includes system prompt, tools, and conversation content as reported by `ctx.getContextUsage()`.
- Active-turn threshold handling must abort before requesting native compaction, then allow Pi's native retry flow to continue.
- Idle threshold handling compacts without aborting.
- Duplicate lifecycle events must not cause duplicate compaction requests.
- UI notifications must be guarded by `ctx.hasUI`.
- Do not modify Pi's built-in `compaction` settings or implement a custom summarizer.
- Do not write or repair `~/.pi/agent/settings.json` automatically.
- The extension is opt-in and must be safe in print, JSON, and RPC modes.
- `pi-subagents` child processes receive the extension through `subagents.defaultExtensions`.
- The same extension path is used for parent and child processes; individual agent definitions are not modified.
- Parent and child processes maintain independent guards and context measurements.

---

## File map

- Create: `fixed-autocompact.ts` — global extension entry point and Pi event registration.
- Create: `fixed-autocompact-config.ts` — pure settings normalization and threshold predicates.
- Create: `fixed-autocompact-runtime.ts` — one-shot trigger coordinator with explicit context interface.
- Create: `test/fixed-autocompact-config.test.ts` — configuration and comparison tests.
- Create: `test/fixed-autocompact-runtime.test.ts` — coordinator ordering, guard, idle, failure, and UI tests.
- Create: `package.json` — local test/package metadata if no package manifest exists; keep runtime dependencies empty.
- Create: `tsconfig.json` — type-checking settings for extension and tests if needed by the selected runner.
- Modify: `~/.pi/agent/settings.json` only during explicit installation to add the extension path to `subagents.defaultExtensions`; preserve all unrelated settings.
- Never modify `~/.pi/agent/npm/node_modules/pi-subagents`; child propagation is configuration-driven, not a package patch.

The directory currently contains only the approved design/spec documents and has no existing package, test, or extension conventions. Preserve the docs and add only the focused files above.

---

### Task 1: Establish a minimal TypeScript test harness

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `test/fixed-autocompact-config.test.ts`

**Interfaces:**
- Produces an executable local test command that can run TypeScript tests without adding production runtime dependencies.

- [ ] **Step 1: Add package metadata and scripts**

Create a private package with scripts for type checking and tests. Use the installed Pi package by absolute-path type resolution or a local declaration strategy; do not install unrelated dependencies. The test script must be explicit and reproducible.

Example shape:

```json
{
  "name": "pi-fixed-autocompact",
  "private": true,
  "type": "module",
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "node --test --import tsx test/*.test.ts"
  },
  "devDependencies": {
    "tsx": "^4.19.0",
    "typescript": "^5.7.0"
  }
}
```

If `tsx` or TypeScript is already available globally in the Pi installation, use that existing tool instead of adding a dependency. Verify the command before proceeding.

- [ ] **Step 2: Add strict compiler settings**

Configure strict TypeScript checking for ES modules and Node APIs, with source files and tests included. Keep the extension compatible with Pi's Jiti loader.

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "allowImportingTsExtensions": true
  },
  "include": ["*.ts", "test/**/*.ts"]
}
```

Adjust only if the installed TypeScript version rejects a setting; record the compatible choice in the file.

- [ ] **Step 3: Verify the harness fails for the missing module**

Run:

```bash
npm test
```

Expected: the command starts successfully but fails because `fixed-autocompact-config.ts` does not yet exist. This confirms the test runner is wired before implementation.

- [ ] **Step 4: Commit the harness**

```bash
git add package.json tsconfig.json test/fixed-autocompact-config.test.ts
git commit -m "test: set up fixed autocompact harness"
```

---

### Task 2: Implement and test configuration normalization

**Files:**
- Create: `fixed-autocompact-config.ts`
- Modify: `test/fixed-autocompact-config.test.ts`

**Interfaces:**

```ts
export const DEFAULT_CONTEXT_TOKENS = 100_000;

export interface FixedAutocompactSettings {
  enabled?: unknown;
  contextTokens?: unknown;
}

export interface FixedAutocompactConfig {
  enabled: boolean;
  contextTokens: number;
}

export function normalizeConfig(settings: unknown): FixedAutocompactConfig;
export function isThresholdReached(totalTokens: number | null | undefined, threshold: number): boolean;
```

- [ ] **Step 1: Write failing normalization tests**

Add tests covering the full contract:

```ts
import { describe, expect, it } from "node:test";
import { DEFAULT_CONTEXT_TOKENS, isThresholdReached, normalizeConfig } from "../fixed-autocompact-config.ts";

describe("normalizeConfig", () => {
  it("is disabled when the setting is absent", () => {
    expect(normalizeConfig(undefined)).toEqual({ enabled: false, contextTokens: DEFAULT_CONTEXT_TOKENS });
  });

  it("requires enabled to be exactly true", () => {
    expect(normalizeConfig({ fixedAutocompact: { enabled: 1 } })).toEqual({ enabled: false, contextTokens: DEFAULT_CONTEXT_TOKENS });
    expect(normalizeConfig({ fixedAutocompact: { enabled: false, contextTokens: 42 } })).toEqual({ enabled: false, contextTokens: 42 });
  });

  it("accepts a finite positive threshold when enabled", () => {
    expect(normalizeConfig({ fixedAutocompact: { enabled: true, contextTokens: 42 } })).toEqual({ enabled: true, contextTokens: 42 });
  });

  it("falls back to 100000 for invalid enabled thresholds", () => {
    for (const contextTokens of [undefined, null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, "42", {}, []]) {
      expect(normalizeConfig({ fixedAutocompact: { enabled: true, contextTokens } }).contextTokens).toBe(DEFAULT_CONTEXT_TOKENS);
    }
  });
});

describe("isThresholdReached", () => {
  it("does not trigger without a finite usage value", () => {
    expect(isThresholdReached(undefined, 100)).toBe(false);
    expect(isThresholdReached(null, 100)).toBe(false);
    expect(isThresholdReached(Number.NaN, 100)).toBe(false);
  });

  it("uses an inclusive comparison", () => {
    expect(isThresholdReached(99, 100)).toBe(false);
    expect(isThresholdReached(100, 100)).toBe(true);
    expect(isThresholdReached(101, 100)).toBe(true);
  });
});
```

- [ ] **Step 2: Run the focused tests and verify failure**

Run:

```bash
npm test -- --test-name-pattern='normalizeConfig|isThresholdReached'
```

Expected: FAIL because the module and exports are not implemented.

- [ ] **Step 3: Implement the pure helpers**

`normalizeConfig` must read `settings.fixedAutocompact` only when the outer value is a non-null object, return disabled unless `enabled === true`, preserve a valid positive finite numeric threshold, and use `DEFAULT_CONTEXT_TOKENS` for an enabled invalid threshold. `isThresholdReached` must return false for non-finite usage and otherwise evaluate `totalTokens >= threshold`.

- [ ] **Step 4: Run focused tests and type check**

Run:

```bash
npm test -- --test-name-pattern='normalizeConfig|isThresholdReached'
npm run typecheck
```

Expected: PASS and no TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add fixed-autocompact-config.ts test/fixed-autocompact-config.test.ts
git commit -m "feat: normalize fixed autocompact settings"
```

---

### Task 3: Implement and test the guarded runtime coordinator

**Files:**
- Create: `fixed-autocompact-runtime.ts`
- Create: `test/fixed-autocompact-runtime.test.ts`

**Interfaces:**

```ts
export interface RuntimeContext {
  hasUI: boolean;
  isIdle(): boolean;
  getContextUsage(): { tokens: number } | undefined;
  abort(): void;
  compact(options: {
    onComplete?: () => void;
    onError?: (error: Error) => void;
  }): void;
  ui: { notify(message: string, level: "info" | "warning" | "error"): void };
}

export interface FixedAutocompactRuntime {
  check(ctx: RuntimeContext): void;
  reset(): void;
}

export function createRuntime(threshold: number): FixedAutocompactRuntime;
```

- [ ] **Step 1: Write failing runtime tests**

Use a fake context with an ordered `calls: string[]` array and configurable idle/usage state. Cover:

```ts
it("aborts before compacting during an active turn", () => {
  const runtime = createRuntime(100);
  const ctx = fakeContext({ tokens: 100, idle: false });

  runtime.check(ctx);

  assert.deepEqual(ctx.calls.slice(0, 2), ["abort", "compact"]);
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
});

it("does not trigger below the threshold or without usage", () => {
  const runtime = createRuntime(100);
  const ctx = fakeContext({ tokens: 99, idle: false });
  runtime.check(ctx);
  ctx.usage = undefined;
  runtime.check(ctx);
  assert.deepEqual(ctx.calls, []);
});

it("clears the guard after completion and failure", () => {
  const runtime = createRuntime(100);
  const first = fakeContext({ tokens: 100, idle: true });
  runtime.check(first);
  first.complete();
  runtime.check(first);
  first.fail(new Error("compaction failed"));
  runtime.check(first);
  assert.equal(first.calls.filter((call) => call === "compact").length, 3);
});

it("does not call UI in headless mode", () => {
  const runtime = createRuntime(100);
  const ctx = fakeContext({ tokens: 100, idle: true, hasUI: false });
  runtime.check(ctx);
  assert.deepEqual(ctx.notifications, []);
});
```

The fake must invoke callbacks explicitly so tests can verify guard lifetime and must assert notification messages only when `hasUI` is true.

- [ ] **Step 2: Run focused tests and verify failure**

Run:

```bash
npm test -- test/fixed-autocompact-runtime.test.ts
```

Expected: FAIL because the coordinator is not implemented.

- [ ] **Step 3: Implement the coordinator**

Implement `createRuntime(threshold)` with a private `compactionInFlight` boolean. `check(ctx)` must:

1. Read `ctx.getContextUsage()?.tokens`.
2. Return if the value is not finite or below `threshold`.
3. Return if a compaction is already in flight.
4. Set the guard before any asynchronous/native call.
5. Notify `Compaction started` only when `ctx.hasUI`.
6. Call `ctx.abort()` only when `ctx.isIdle()` is false.
7. Call `ctx.compact({ onComplete, onError })` after aborting when active.
8. Clear the guard in both callbacks.
9. Notify completion or failure only when `ctx.hasUI`.
10. Catch a synchronous exception from `ctx.compact`, clear the guard, and report it without throwing through the event handler.

Do not clear the guard synchronously after calling `compact`; Pi's callback owns its lifetime. `reset()` must clear the guard for session lifecycle replacement/reload.

- [ ] **Step 4: Run runtime tests and type check**

Run:

```bash
npm test -- test/fixed-autocompact-runtime.test.ts
npm run typecheck
```

Expected: PASS and no TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add fixed-autocompact-runtime.ts test/fixed-autocompact-runtime.test.ts
git commit -m "feat: guard fixed autocompact triggering"
```

---

### Task 4: Wire the extension into Pi lifecycle events

**Files:**
- Create: `fixed-autocompact.ts`
- Modify: `test/fixed-autocompact-runtime.test.ts` only if an adapter test is needed

**Interfaces:**
- Consumes `normalizeConfig()` from `fixed-autocompact-config.ts`.
- Consumes `createRuntime()` from `fixed-autocompact-runtime.ts`.
- Produces the default Pi extension factory `export default function (pi: ExtensionAPI): void`.

- [ ] **Step 1: Add an extension adapter smoke test**

Create a fake `ExtensionAPI` whose `on(event, handler)` records handlers. Invoke the default factory and assert that disabled settings register no active threshold handlers, while enabled settings register the documented provider/lifecycle handlers. The fake contexts should use the runtime contract from Task 3.

The test must exercise a handler with usage exactly equal to the threshold and verify it invokes the coordinator. Keep this test independent from Pi internals; it only verifies registration and adapter wiring.

- [ ] **Step 2: Run the smoke test and verify failure**

Run:

```bash
npm test -- test/fixed-autocompact-runtime.test.ts --test-name-pattern='extension|registration|adapter'
```

Expected: FAIL because `fixed-autocompact.ts` is not implemented.

- [ ] **Step 3: Implement the extension factory**

Use Pi's extension types:

```ts
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
```

At `session_start`, obtain the custom setting from the session's resolved settings using the supported Pi extension/settings API available in the installed `0.84.1` type definitions. Do not read and parse `~/.pi/agent/settings.json` directly from the extension, because project settings can override global settings and Pi owns resolution. If the installed API does not expose resolved arbitrary settings, use the documented extension configuration source that Pi provides and keep the fallback behavior in `normalizeConfig`.

Create the runtime only when normalized configuration is enabled. Register handlers that delegate to one `runtime.check(ctx)` helper at:

- `before_provider_request` — the final pre-request guard;
- `turn_end` — catches context growth after a completed turn;
- `tool_result` or `message_end` — choose the documented boundary that reliably sees finalized tool/message context without registering redundant duplicate checks.

Keep `session_start` and `session_shutdown` handling idempotent. On shutdown call `runtime.reset()` and discard the old runtime so reload/session replacement cannot reuse stale context state. Guard all notifications through the runtime's `hasUI` checks.

If the Pi API exposes no lifecycle event for “before provider request” that permits abort/retry from the handler, retain the hook for observation but make `turn_end`/finalized-tool handling the authoritative trigger and document the limitation in code comments and tests. Never fake retry behavior by sending a duplicate user message.

- [ ] **Step 4: Run all tests and type check**

Run:

```bash
npm test
npm run typecheck
```

Expected: PASS and no TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add fixed-autocompact.ts test/fixed-autocompact-runtime.test.ts
 git commit -m "feat: add fixed autocompact Pi extension"
```

---

### Task 5: Configure child propagation and smoke-test parent/subagent loading

**Files:**
- Modify: `/Users/tinyphat/.pi/agent/settings.json` only during explicit installation to add the extension path to `subagents.defaultExtensions`; preserve unrelated settings.
- No source changes unless smoke testing finds a defect.

- [ ] **Step 1: Confirm the global extension path**

The target auto-discovery path is:

```text
/Users/tinyphat/.pi/agent/extensions/fixed-autocompact.ts
```

The working repository is `/Users/tinyphat/.pi/agent/extensions`, so the source file should already be in the auto-discovered location. Do not add a duplicate top-level `extensions` settings entry unless Pi fails to discover the file.

- [ ] **Step 2: Configure child propagation without overwriting settings**

Read `/Users/tinyphat/.pi/agent/settings.json`, preserve unrelated keys, and add the extension path to the existing or new `subagents.defaultExtensions` array:

```json
{
  "subagents": {
    "defaultExtensions": [
      "/Users/tinyphat/.pi/agent/extensions/fixed-autocompact.ts"
    ]
  }
}
```

If the array already contains the path, make no change. Do not modify individual agent files. Validate the resulting JSON before starting Pi.

- [ ] **Step 3: Run a disabled-by-default Pi load smoke test**

Run a non-interactive command from the extension repository with the extension path loaded and no `fixedAutocompact` setting enabled. Verify Pi starts, loads the module, and exits without a compaction notification or error.

Example command, adapted to the installed CLI:

```bash
pi --no-session --mode json -e ./fixed-autocompact.ts -p "reply with OK"
```

Use the installed CLI's actual supported flags if `--no-session` differs; do not alter unrelated user settings for this check.

- [ ] **Step 4: Run an enabled parent configuration smoke test**

Temporarily use a controlled settings fixture or a temporary Pi home if supported by the installed Pi version. Set:

```json
{
  "fixedAutocompact": {
    "enabled": true,
    "contextTokens": 100000
  }
}
```

Run a short prompt and verify the parent extension loads without errors. Do not use a threshold so low that it can cause an uncontrolled compaction loop in the smoke test.

- [ ] **Step 5: Run a child-process propagation smoke test**

Launch one short `pi-subagents` child from the parent using the installed `subagent` tool or its documented CLI path. Verify the child starts with the fixed-autocompact extension in its resolved launch metadata or startup behavior. Use a safe threshold of `100000`; the test only needs to prove loading, not force compaction.

If the package is configured with explicit child extension restrictions that prevent the default extension from loading, report that limitation and do not claim the child test passed.

Then verify process isolation with a fixture or runtime probe: two independently created runtime coordinators with the same threshold must each allow their own first trigger, while a duplicate check in either coordinator remains guarded.

- [ ] **Step 6: Verify repository state and final checks**

Run:

```bash
npm test
npm run typecheck
git status --short
git log --oneline --decorate -5
```

Expected: tests and type checking pass; only intended files are tracked or untracked; no settings file was modified unintentionally.

- [ ] **Step 7: Commit installation/documentation adjustments**

```bash
git add fixed-autocompact.ts fixed-autocompact-config.ts fixed-autocompact-runtime.ts package.json tsconfig.json test docs
git commit -m "feat: propagate fixed autocompact to subagents"
```

---

## Plan self-review

- **Spec coverage:** Configuration defaults and fallback are covered by Task 2; inclusive threshold and per-process total usage are covered by Tasks 2–4; abort-before-compact, idle behavior, duplicate guards, failure handling, headless behavior, and loop prevention are covered by Task 3; native Pi integration and no direct session mutation are covered by Task 4; child propagation through `subagents.defaultExtensions`, independent child state, settings preservation, and parent/child smoke validation are covered by Task 5.
- **Placeholder scan:** No `TBD`, `TODO`, “implement later”, or unspecified “handle edge cases” instructions remain. Any API uncertainty is constrained to verifying the installed Pi 0.84.1 type definitions in Task 4, with a concrete fallback behavior.
- **Type consistency:** `normalizeConfig`, `isThresholdReached`, `RuntimeContext`, `FixedAutocompactRuntime`, and `createRuntime` are defined before use and reused consistently across tasks.
- **Scope:** The work remains one subsystem: a single extension plus its focused pure helper, runtime coordinator, tests, and installation smoke test.
