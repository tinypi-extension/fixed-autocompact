# Fixed Autocompact Automatic Continuation

## Goal

When fixed-token autocompaction interrupts an active Pi turn, Pi should continue that interrupted turn automatically after compaction completes. Threshold compaction detected while Pi is idle must remain non-resuming.

## Design

The extension will distinguish whether the threshold was observed during an active turn or while idle. It will pass that intent through the runtime's compaction callback to the adapter. The adapter will use Pi's supported lifecycle behavior/API for active-turn continuation rather than replaying the user prompt or calling an undocumented internal agent method.

The existing in-flight guard remains responsible for preventing duplicate compaction requests. Completion clears the guard. Failure clears the guard and never starts continuation.

## Behavior

- Active turn at threshold: abort active work, compact, and automatically continue the interrupted turn after successful compaction.
- Idle at threshold: compact only; do not start a new request.
- Compaction failure or synchronous exception: report failure, clear state, and do not continue.
- Repeated lifecycle observations during compaction: no duplicate compaction or continuation.
- Headless modes retain the same behavior without UI notifications.

## Testing

Add runtime tests for active and idle completion behavior, failure behavior, and deduplication. Update adapter tests to verify the continuation path is wired through Pi's supported API. Run the full test suite and TypeScript typecheck.
