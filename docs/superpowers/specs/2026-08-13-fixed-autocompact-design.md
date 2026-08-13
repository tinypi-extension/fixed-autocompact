# Fixed Autocompact Extension Design

## Goal

Create a global Pi coding extension that automatically compacts each Pi session when its **total context token count** reaches a user-configured fixed threshold. This includes the parent session and each `pi-subagents` child session. The extension must interrupt an active turn, compact that session, and allow Pi to retry the interrupted turn with the compacted context.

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

The parent Pi process discovers the extension from the global extension directory. Because `pi-subagents` launches children as separate Pi processes and does not automatically inherit ambient parent extensions, configure the same extension as a child default extension:

```json
{
  "subagents": {
    "defaultExtensions": [
      "/Users/tinyphat/.pi/agent/extensions/fixed-autocompact.ts"
    ]
  }
}
```

The global `fixedAutocompact` setting is resolved independently by every Pi process. Each parent or child process therefore gets its own runtime guard and measures only its own total context. Compaction in one process does not compact, interrupt, or share state with another process.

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

## Parent and subagent lifecycle

The same extension file is loaded in the parent and in every child process that `pi-subagents` launches through `subagents.defaultExtensions`. No changes are needed to individual agent definitions. Each process independently handles its own `session_start`, active turn, compaction, retry, and shutdown lifecycle.

If a child has an explicit extension restriction or capability policy that prevents the default extension from loading, that child is outside the extension's control and the smoke test must report the limitation rather than silently claiming coverage.

## State and loop prevention

The extension maintains only transient, process-local runtime state:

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

Provide a testable implementation with coverage for both the parent runtime and child-process propagation. Unit tests should cover:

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
14. The extension is included in `subagents.defaultExtensions` without modifying individual agent definitions.
15. A child Pi process loads the extension and applies the same setting independently.
16. Parent and child runtimes do not share in-flight guards or trigger state.

Acceptance requires verifying the order and count of calls to `getContextUsage()`, `abort()`, and `compact()` with simulated Pi extension contexts, plus parent and child-process smoke tests that load the extension through Pi's extension mechanisms.

## Scope exclusions

The first version will not:

- add a new user command;
- replace Pi's summarization prompt;
- modify Pi's built-in `compaction` settings;
- write or repair `~/.pi/agent/settings.json` automatically; installation may document the required `subagents.defaultExtensions` entry but must not mutate settings automatically;
- modify individual subagent definitions when `subagents.defaultExtensions` can provide the shared extension;
- compact based on output-token count, cost, time, or message count.
