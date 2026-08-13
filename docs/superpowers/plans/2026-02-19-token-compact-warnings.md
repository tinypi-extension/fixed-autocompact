# Token-Based Compact Warnings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add de-duplicated Pi UI warnings when remaining headroom reaches 25k, 10k, or 5k tokens before fixed autocompaction.

**Architecture:** Keep warning detection inside `fixed-autocompact-runtime.ts`, alongside the existing compaction guard. Each check calculates remaining tokens from the configured compaction threshold, selects the smallest warning threshold reached, and records the lowest warning already emitted for the current cycle. Warning state resets through the same completion, failure, reset, and session lifecycle paths already used by the runtime.

**Tech Stack:** TypeScript, Node test runner, `tsx`, existing `RuntimeContext` test seam.

## Global Constraints

- Warning thresholds are absolute remaining-token values: `25_000`, `10_000`, and `5_000`.
- A warning is considered reached when `remainingTokens <= warningThreshold`.
- If one check crosses multiple thresholds, emit only the smallest reached threshold.
- Warning messages use readable `k` formatting: `~25k tokens to compact`, `~10k tokens to compact`, or `~5k tokens to compact`.
- Each warning cycle emits at most one warning per threshold, and after a lower threshold is emitted, higher thresholds are not emitted later in that cycle.
- Warnings are sent only when `ctx.hasUI` is true.
- Existing automatic compaction and existing compaction lifecycle messages remain unchanged.
- Do not add dependencies or modify the public extension adapter unless tests show it is necessary.

---

### Task 1: Add warning-threshold detection and regression coverage

**Files:**
- Modify: `fixed-autocompact-runtime.ts:1-75`
- Test: `test/fixed-autocompact-runtime.test.ts:50-160`

**Interfaces:**
- Consumes: Existing `createRuntime(threshold: number): FixedAutocompactRuntime` and `RuntimeContext` interfaces.
- Produces: The same `FixedAutocompactRuntime` interface; warning notifications are emitted through the existing `ctx.ui.notify(message, level)` callback.

- [ ] **Step 1: Add a failing test for no warning above 25k remaining tokens**

In `describe("createRuntime")`, add a test using a threshold of `100_000` and a context at `74_999` tokens. This leaves `25_001` tokens and must not notify or compact:

```ts
it("does not warn while more than 25k tokens remain", () => {
  const runtime = createRuntime(100_000);
  const ctx = fakeContext({ tokens: 74_999, idle: true });

  runtime.check(ctx);

  assert.deepEqual(ctx.notifications, []);
  assert.deepEqual(ctx.calls, []);
});
```

- [ ] **Step 2: Add failing tests for the warning sequence and message levels**

Add a test that mutates `ctx.usage` across the exact boundaries and asserts one warning per reached threshold, with warning severity and no compaction because usage remains below the compaction threshold:

```ts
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
```

- [ ] **Step 3: Add failing tests for jumps, duplicate checks, and reset behavior**

Add coverage for crossing multiple thresholds in one check and for resetting warning state. The jump test must emit only `~5k`, not all three messages:

```ts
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
```

The reset test deliberately moves to the compaction threshold before invoking `complete()` and `fail()`, so the lifecycle callbacks exercise the same paths that reset warning state. Warning-only observations remain below the compaction threshold.

- [ ] **Step 4: Run the focused tests and verify they fail for the missing warning behavior**

Run:

```bash
npm test -- test/fixed-autocompact-runtime.test.ts
```

Expected: existing tests pass, and the newly added warning tests fail because no token warning notifications are currently implemented.

- [ ] **Step 5: Implement warning constants, state, and formatting in the runtime**

In `fixed-autocompact-runtime.ts`, add a descending warning list and a state variable inside `createRuntime`:

```ts
const WARNING_THRESHOLDS = [25_000, 10_000, 5_000] as const;

function formatTokenCount(tokens: number): string {
  return `${Math.round(tokens / 1_000)}k`;
}
```

Track the smallest warning threshold already emitted with a nullable variable:

```ts
let lowestWarningEmitted: number | undefined;
```

Add a helper that runs after reading `totalTokens` and before the existing compaction guard:

```ts
function warnIfNeeded(ctx: RuntimeContext, totalTokens: number | undefined): void {
  if (!ctx.hasUI || totalTokens === undefined || !Number.isFinite(totalTokens)) {
    return;
  }

  const remainingTokens = threshold - totalTokens;
  const reachedThreshold = WARNING_THRESHOLDS.find(
    (warningThreshold) => remainingTokens <= warningThreshold,
  );

  if (
    reachedThreshold === undefined ||
    (lowestWarningEmitted !== undefined && reachedThreshold >= lowestWarningEmitted)
  ) {
    return;
  }

  lowestWarningEmitted = reachedThreshold;
  notify(
    ctx,
    `~${formatTokenCount(reachedThreshold)} tokens to compact`,
    "warning",
  );
}
```

Call `warnIfNeeded(ctx, totalTokens)` after obtaining `totalTokens`. Reset `lowestWarningEmitted` in `finish`, `fail`, and the returned `reset()` method. Keep `compactionInFlight` behavior and existing lifecycle notifications intact. Because `WARNING_THRESHOLDS` is descending, `.find()` returns the smallest reached threshold when multiple thresholds are crossed in one observation.

- [ ] **Step 6: Run the focused tests and fix implementation/test issues**

Run:

```bash
npm test -- test/fixed-autocompact-runtime.test.ts
```

Expected: all runtime tests pass, including the new warning tests. Confirm existing start/completed/failed notification assertions remain unchanged except where a test intentionally exercises warning state.

- [ ] **Step 7: Add an explicit headless warning regression test if not covered by existing behavior**

Extend the existing `does not call UI in headless mode` test with a warning-only usage value below 25k remaining but below the compaction threshold, or add this focused assertion:

```ts
it("does not emit token warnings in headless mode", () => {
  const runtime = createRuntime(100_000);
  const ctx = fakeContext({ tokens: 95_000, idle: true, hasUI: false });

  runtime.check(ctx);

  assert.deepEqual(ctx.notifications, []);
  assert.deepEqual(ctx.calls, []);
});
```

- [ ] **Step 8: Run the full verification suite**

Run:

```bash
npm test
npm run typecheck
```

Expected: both commands exit successfully with all tests passing and no TypeScript errors.

- [ ] **Step 9: Review the diff and commit the implementation**

Run:

```bash
git diff --check
git diff -- fixed-autocompact-runtime.ts test/fixed-autocompact-runtime.test.ts
git status --short
```

Confirm only the runtime and its tests changed for this feature, then commit:

```bash
git add fixed-autocompact-runtime.ts test/fixed-autocompact-runtime.test.ts
git commit -m "feat: warn before fixed autocompaction"
```

## Plan self-review

- Spec coverage: absolute 25k/10k/5k thresholds, lowest-only jump behavior, duplicate suppression, reset paths, UI-only notifications, unchanged compaction flow, readable messages, and tests are covered in Task 1.
- Placeholder scan: no TODO/TBD or unspecified implementation steps remain.
- Type consistency: the plan preserves `createRuntime(threshold: number)`, `RuntimeContext`, and `FixedAutocompactRuntime`; helper inputs and state types are explicit.
- Scope: one runtime behavior and its focused unit tests; no independent subsystem requires decomposition.
