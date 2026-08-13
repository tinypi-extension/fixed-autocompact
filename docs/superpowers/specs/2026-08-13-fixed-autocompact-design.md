# Fixed Autocompact Extension Design

## Goal

Create a global Pi coding extension that automatically compacts the current session when the **total context token count** reaches a user-configured fixed threshold. The extension must interrupt an active turn, compact the session, and allow Pi to retry the interrupted turn with the compacted context.

## Configuration

The extension reads the custom `fixedAutocompact` object from Pi's resolved settings, normally configured in `~/.pi/agent/settings.json`:

```json
{
  "fixedAutocompact": {
    "enabled": false,
    "contextTokens": 100000
  }
}
```

Rules:

- `fixedAutocompact.enabled` defaults to `false` when omitted or not exactly `true`.
- When enabled, `contextTokens` must be a finite positive number.
- Missing or invalid `contextTokens` falls back to `100000`.
- The threshold is inclusive: trigger when `totalContextTokens >= contextTokens`.
- The measurement includes Pi's complete context: system prompt, tools, and conversation content.

## Recommended approach

Use a single global extension at `~/.pi/agent/extensions/fixed-autocompact.ts`.

The extension should use Pi's native extension APIs rather than manipulating session files or implementing a separate summarizer. In particular:

- `ctx.getContextUsage()` supplies the current total context token estimate.
- `ctx.abort()` stops the active agent turn.
- `ctx.compact()` invokes Pi's native compaction flow, including summary generation and session persistence.
- Pi's normal compaction recovery path retries the interrupted turn after compaction.

The threshold watcher uses a hybrid lifecycle guard:

1. Check context usage before a provider request, so Pi does not send another request after the threshold is already reached.
2. Check at turn/message/tool lifecycle boundaries where context can grow after tool results or streamed responses.
3. When the threshold is reached, acquire a single in-memory compaction guard.
4. If an agent turn is active, abort it before requesting compaction.
5. Call `ctx.compact()` and let Pi handle the normal retry/rebuild flow.
6. Clear the guard when compaction completes or fails.

The exact event hooks should follow the installed Pi API types and avoid depending on undocumented internals. A lightweight helper should centralize usage reading, threshold comparison, and guarded triggering so the event handlers remain consistent.

## State and loop prevention

The extension maintains only transient runtime state:

- normalized enabled flag and threshold loaded at session startup;
- whether a compaction request is currently in flight;
- whether the current active turn has already been aborted for that request;
- whether a failed attempt needs suppression until a later lifecycle boundary.

It must not recursively request compaction from its own completion callback. It must tolerate duplicate lifecycle notifications and contexts that remain over the threshold after compaction. A later independent threshold observation may trigger again, but a single over-limit observation cannot produce an unbounded loop.

The extension must also respect Pi's own compaction state and avoid starting a second compaction while Pi is already compacting or retrying.

## Idle and non-interactive behavior

- If the threshold is observed while Pi is idle, call native compaction directly; no abort is needed.
- If context usage is unavailable, skip the check without failing the session.
- In print, JSON, and RPC modes, compaction behavior remains active, but UI notifications are conditional on `ctx.hasUI`.
- Notifications are informational only: start, success, and failure. They must never be required for correctness.

## Error handling

- Invalid configuration is normalized safely and never prevents Pi from starting.
- A compaction failure clears the in-flight guard and reports the error when UI is available.
- The failed lifecycle event must not immediately retry the same compaction in a tight loop.
- A user cancellation or aborted compaction must leave the extension able to respond to a later independent threshold crossing.
- Existing Pi compaction settings and native error handling remain authoritative for how the summary is generated and which recent context is retained.

## Testing and acceptance criteria

Provide a testable implementation with coverage for:

1. Disabled-by-default behavior when `fixedAutocompact` is absent.
2. Explicit `enabled: false` behavior.
3. Explicit `enabled: true` behavior.
4. Valid positive thresholds.
5. Fallback to `100000` for missing, zero, negative, non-finite, and non-numeric thresholds.
6. No trigger below the threshold.
7. Trigger at the exact threshold boundary.
8. Active-turn behavior calls abort before compaction.
9. Idle behavior compacts without aborting.
10. Duplicate lifecycle events result in only one compaction request.
11. Guards reset after successful and failed compaction.
12. UI calls are skipped safely when `hasUI` is false.
13. No unbounded repeated-compaction loop when usage remains over threshold.

Acceptance requires verifying the order and count of calls to `getContextUsage()`, `abort()`, and `compact()` with a simulated Pi extension context, plus a smoke test that loads the extension through Pi's extension mechanism.

## Scope exclusions

The first version will not:

- add a new user command;
- replace Pi's summarization prompt;
- modify Pi's built-in `compaction` settings;
- write or repair `~/.pi/agent/settings.json` automatically;
- compact based on output-token count, cost, time, or message count.
