# Token-Based Compact Warnings Design

## Goal

Notify the user in Pi’s UI as the current context approaches the configured fixed-autocompaction threshold, without producing repeated notifications.

## Behavior

The runtime calculates remaining headroom as:

```ts
remainingTokens = configuredThreshold - currentTokens
```

Warnings use absolute remaining-token thresholds:

- 25,000 tokens
- 10,000 tokens
- 5,000 tokens

When a check observes that remaining headroom has reached or fallen below one or more thresholds, the runtime emits only the smallest threshold reached. For example, if usage jumps from more than 25,000 tokens remaining to fewer than 5,000, it emits only:

```text
~5k tokens to compact
```

Messages use readable `k` formatting. Each warning threshold is emitted at most once during a compaction cycle.

## State and lifecycle

The runtime tracks the lowest warning threshold already emitted. This suppresses duplicates from the existing provider-request, turn-end, and tool-result checks.

Warning state resets when:

- a compaction completes;
- a compaction fails;
- the runtime is explicitly reset; or
- a new session initializes the runtime.

The existing automatic compaction behavior is unchanged. Existing compaction-start, compaction-completed, and compaction-failed notifications remain unchanged.

Warnings are sent only when Pi has a UI, matching the current notification behavior.

## Design

Add warning-threshold state and detection to `fixed-autocompact-runtime.ts`. The runtime will:

1. Read the current token usage during each existing `check` call.
2. Calculate remaining tokens relative to the configured compaction threshold.
3. Determine the smallest configured warning threshold reached.
4. Emit that warning only if it has not already been emitted during the current cycle.
5. Continue with the existing threshold check and compaction flow.

Threshold crossing is based on remaining headroom decreasing, with a threshold considered reached when `remainingTokens <= threshold`. A warning is not emitted when usage later increases within the same cycle; state is reset only by the lifecycle events listed above.

## Testing

Add unit coverage for:

- no warning while remaining headroom is above 25,000 tokens;
- the 25,000-token warning;
- the 10,000-token warning after the 25,000-token warning;
- the 5,000-token warning after the 10,000-token warning;
- emitting only the lowest threshold when usage jumps across multiple thresholds;
- suppressing duplicate warnings on repeated checks;
- resetting warning state after completion, failure, and explicit reset; and
- preserving existing automatic compaction behavior.

Existing tests for configuration and compaction lifecycle behavior should continue to pass.
