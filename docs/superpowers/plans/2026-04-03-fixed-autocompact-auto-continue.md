# Fixed Autocompact Automatic Continuation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automatically continue an interrupted active Pi turn after successful fixed-threshold compaction, without starting a new request for idle compaction.

**Architecture:** The runtime captures whether the threshold was reached during an active turn. After successful compaction, it invokes an optional continuation callback only for active turns. The extension adapter supplies that callback using Pi's supported `pi.sendUserMessage(..., { deliverAs: "followUp" })` API, preserving the compacted conversation and asking Pi to continue the interrupted task.

**Tech Stack:** TypeScript, Pi extension API, Node test runner, tsx, TypeScript strict typechecking.

## Global Constraints

- Active-turn compaction must continue automatically only after successful compaction.
- Idle compaction must not start a continuation.
- Compaction failures and synchronous errors must not continue.
- Existing in-flight deduplication must remain intact.
- Do not call undocumented internal Pi agent methods.
- Preserve headless-mode behavior and existing notifications.

---

### Task 1: Add runtime continuation behavior with tests

**Files:**
- Modify: `fixed-autocompact-runtime.ts`
- Test: `test/fixed-autocompact-runtime.test.ts`

**Interfaces:**
- `RuntimeContext` produces an optional `continueAfterCompaction(): void` callback.
- `createRuntime()` invokes that callback after successful compaction only when the threshold was observed while `ctx.isIdle()` was false.

- [ ] **Step 1: Extend the fake runtime context with a continuation callback and call log.**

Add `continueAfterCompaction?: () => void` to the runtime context implementation used by tests, and record `continue` in `calls` when it is invoked.

- [ ] **Step 2: Write a failing test for active-turn continuation.**

Add a test with `idle: false` that calls `runtime.check(ctx)`, then `ctx.complete()`, and asserts the call order is:

```ts
assert.deepEqual(ctx.calls, ["abort", "compact", "continue"]);
```

- [ ] **Step 3: Run the focused test and verify it fails.**

Run:

```bash
npm test -- --test-name-pattern='continues an active turn after compaction'
```

Expected: FAIL because the runtime currently clears the guard without invoking continuation.

- [ ] **Step 4: Write a failing test for idle compaction not continuing.**

Add a test with `idle: true` that completes compaction and asserts:

```ts
assert.deepEqual(ctx.calls, ["compact"]);
```

- [ ] **Step 5: Implement the minimal runtime change.**

Capture `const shouldContinue = !ctx.isIdle()` before aborting. Abort only when `shouldContinue` is true. In the successful `onComplete` callback, clear state and invoke `ctx.continueAfterCompaction?.()` only when `shouldContinue` is true. Keep failure and synchronous-error paths continuation-free.

- [ ] **Step 6: Run the focused runtime tests.**

Run:

```bash
npm test -- --test-name-pattern='active turn|idle compaction|compaction throws|deduplicates'
```

Expected: PASS.

- [ ] **Step 7: Commit the runtime change.**

```bash
git add fixed-autocompact-runtime.ts test/fixed-autocompact-runtime.test.ts
git commit -m "feat: continue active turns after compaction"
```

### Task 2: Wire continuation through the Pi adapter

**Files:**
- Modify: `index.ts`
- Modify: `pi-coding-agent.d.ts`
- Test: `test/fixed-autocompact-runtime.test.ts`
- Modify: `README.md`

**Interfaces:**
- `ExtensionAPI.sendUserMessage(content, options?)` is declared locally with `deliverAs?: "steer" | "followUp"`.
- `runtimeContext(ctx, pi)` supplies `continueAfterCompaction()` that calls:

```ts
pi.sendUserMessage("Continue the interrupted task.", { deliverAs: "followUp" });
```

- [ ] **Step 1: Extend local Pi declarations.**

Add `sendUserMessage(content: string, options?: { deliverAs?: "steer" | "followUp" }): void` to `ExtensionAPI` in `pi-coding-agent.d.ts`.

- [ ] **Step 2: Extend the fake API with a send log.**

Make `fakeApi()` expose a `messages` array and implement `sendUserMessage` by recording `{ content, options }`.

- [ ] **Step 3: Write a failing adapter test for active continuation.**

Configure an enabled fake session with `idle: false`, invoke the registered threshold handler, complete compaction through the fake context, and assert the API recorded:

```ts
{
  content: "Continue the interrupted task.",
  options: { deliverAs: "followUp" },
}
```

- [ ] **Step 4: Write a failing adapter test for idle non-continuation.**

Repeat with `idle: true`, complete compaction, and assert the API message log remains empty.

- [ ] **Step 5: Implement adapter wiring.**

Change `runtimeContext` to accept `pi`, provide the runtime continuation callback, and pass the API object from the lifecycle check handler. Keep the callback absent from failure paths by relying on the runtime's successful-completion-only behavior.

- [ ] **Step 6: Update README behavior.**

Replace the claim that threshold compaction simply leaves the user to continue manually. Document that active-turn threshold compaction queues a follow-up continuation after success, while idle threshold compaction only compacts.

- [ ] **Step 7: Run adapter tests.**

Run:

```bash
npm test -- --test-name-pattern='fixed autocompact extension adapter'
```

Expected: PASS.

- [ ] **Step 8: Commit the adapter change.**

```bash
git add index.ts pi-coding-agent.d.ts test/fixed-autocompact-runtime.test.ts README.md
git commit -m "feat: wire automatic continuation through Pi"
```

### Task 3: Full verification and review

**Files:**
- Verify: `fixed-autocompact-runtime.ts`
- Verify: `index.ts`
- Verify: `pi-coding-agent.d.ts`
- Verify: `test/fixed-autocompact-runtime.test.ts`
- Verify: `README.md`

- [ ] **Step 1: Run the full test suite.**

```bash
npm test
```

Expected: all tests pass.

- [ ] **Step 2: Run TypeScript typecheck.**

```bash
npm run typecheck
```

Expected: exit code 0 with no diagnostics.

- [ ] **Step 3: Inspect the final diff.**

```bash
git diff HEAD~2..HEAD --check
git status --short
git log --oneline -3
```

Expected: no whitespace errors, only intended source/test/docs changes, and the two feature commits are present.
