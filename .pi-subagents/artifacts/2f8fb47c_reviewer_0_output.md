## Review

### Strengths

- `fixed-autocompact-runtime.ts:103-115` captures active-turn state before aborting and invokes continuation only from the successful completion callback.
- `fixed-autocompact-runtime.ts:107-109` preserves idle behavior: idle compaction does not abort or continue.
- `fixed-autocompact-runtime.ts:54-58,116-118` keeps failure and synchronous compaction-error paths free of continuation.
- `fixed-autocompact-runtime.ts:99-100` retains the existing in-flight deduplication guard.
- `index.ts:53-68` uses the public `pi.sendUserMessage()` API with the required message and `{ deliverAs: "followUp" }`; no undocumented internal methods are used.
- `test/fixed-autocompact-runtime.test.ts:168-205` covers active continuation, idle non-continuation, and deduplication.
- `test/fixed-autocompact-runtime.test.ts:361-400` covers adapter wiring for active and idle sessions.
- `README.md:9-17,78-82` documents the changed behavior accurately.
- Headless notification behavior remains guarded by `hasUI` in `fixed-autocompact-runtime.ts:35-43`.
- The intentional plan document and `.gitignore` update do not introduce feature-impacting changes.

### Critical issues

- None found.

### Important issues

- None found.

### Minor issues

- **Deferred test coverage:** `test/fixed-autocompact-runtime.test.ts:220-283` exercises failure and synchronous compaction errors only with `idle: true`. It does not explicitly prove that an active-turn compaction failure or synchronous error avoids continuation.
  - **Recommendation:** Add active-turn variants asserting calls remain `["abort", "compact"]` after `fail(...)` and after synchronous `compact` failure.
  - **Triage:** This is a legitimate minor coverage gap, but it does **not block completion**. The implementation structurally invokes continuation only in `finish()` (`fixed-autocompact-runtime.ts:45-51`), while `fail()` has no continuation call (`fixed-autocompact-runtime.ts:54-58`).

### Validation

- Review package, plan, ledger, and changed source/tests were inspected.
- `git status --short` was clean.
- `git diff --check da72002e1a8f6508e5075eb4215f9d9ad96b12e6..91e6fd7` reported no whitespace errors.
- Tests were not rerun, per the instruction not to rerun them absent a specific doubt.
- **Ready to merge: Yes.**