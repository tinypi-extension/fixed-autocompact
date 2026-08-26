# Pi Fixed Autocompact

A small, opt-in [Pi](https://github.com/badlogic/pi-mono) extension that automatically starts Pi's native context compaction when the session reaches a token threshold.

It is designed for long-running Pi sessions: compaction happens without aborting an active turn, and an active turn receives a follow-up message so Pi can continue the interrupted task after compaction.

## What it does

When enabled, the extension:

- Watches Pi's reported total context usage.
- Starts native compaction when usage reaches `contextTokens`.
- Uses an inclusive threshold: `usage >= contextTokens` triggers compaction.
- Keeps active turns running instead of aborting them.
- Sends `Continue the interrupted task.` after successful compaction of an active turn.
- Compacts an idle session without sending a continuation message.
- Shows progress and warning notifications when Pi has a UI.
- Prevents duplicate compaction requests while one is already running.
- Works safely in headless modes such as print, JSON, and RPC modes.

The extension does not implement its own summarizer. It delegates compaction to Pi's native `ctx.compact()` lifecycle.

## Requirements

- Pi with an extension API that provides:
  - `ctx.getContextUsage()`
  - `ctx.compact()`
  - `ctx.isIdle()`
  - `SettingsManager` settings loading
- Pi with package installation support (`pi install` and `pi config`).
- Access to the private GitHub repository.

This repository is private and does not currently publish an npm package.

## Installation

Install from GitHub:

```bash
pi install https://github.com/tinypi-extension/fixed-autocompact.git
pi config
```

In the `pi config` interface, enable the installed `pi-fixed-autocompact` extension. The package manifest points Pi to `index.ts`; its sibling TypeScript modules are loaded automatically.

To install a specific tag or commit, append it to the repository URL:

```bash
pi install https://github.com/tinypi-extension/fixed-autocompact.git@v1
```

## Configuration

Enable it in Pi's global settings or in a project's `.pi/settings.json`:

```json
{
  "fixedAutocompact": {
    "enabled": true,
    "contextTokens": 100000
  }
}
```

Project settings override global settings. The extension is disabled unless `enabled` is `true`.

### Settings

| Setting | Type | Default | Description |
| --- | --- | ---: | --- |
| `fixedAutocompact.enabled` | `true` or `false` | `false` | Must be exactly `true` to enable the extension. |
| `fixedAutocompact.contextTokens` | finite positive number | `100000` | Total context-token threshold that starts compaction. |

Invalid, missing, zero, negative, non-finite, or non-numeric `contextTokens` values use the default of `100000`.

The threshold is based on Pi's total context usage, including the system prompt, tools, and conversation content as reported by `ctx.getContextUsage()`.

## Notifications

In UI mode, the extension warns as the session approaches the configured threshold:

- Approximately 25k tokens remaining
- Approximately 10k tokens remaining
- Approximately 5k tokens remaining

It then reports when compaction starts, completes, or fails. Warnings are emitted once per approach to the threshold and reset after compaction, failure, or session reset.

No UI notifications are emitted in headless modes.

## Active and idle sessions

### Active turn

When the threshold is reached during an active turn, the extension calls Pi's native compaction method without calling `ctx.abort()`. After successful compaction, it queues:

```text
Continue the interrupted task.
```

This lets Pi resume the active task using the compacted conversation.

### Idle session

When the threshold is reached while Pi is idle, the extension compacts the session directly. It does not queue a continuation message because no turn was interrupted.

## Parent Pi and `pi-subagents`

The extension keeps runtime state process-local. The parent Pi process and each `pi-subagents` child process:

- Load their own copy of the extension.
- Measure their own context usage.
- Compact their own session independently.
- Do not share in-flight guards or warning state.

Installing the extension in the parent process does not automatically make it available to child processes; configure `subagents.defaultExtensions` as shown above.

## Troubleshooting

### Nothing happens

Confirm all of the following:

1. The three TypeScript files were copied together.
2. The extension is in Pi's extension directory.
3. `fixedAutocompact.enabled` is exactly `true`.
4. `contextTokens` is a finite positive number, or intentionally using the `100000` default.
5. Pi exposes the context-usage and native-compaction APIs required by the extension.

### No warnings are visible

Warnings and lifecycle notifications require a Pi UI. Compaction still works in headless modes, but notifications are intentionally suppressed.

## Limitations

- Compaction is based only on total context tokens.
- The extension does not use output tokens, cost, elapsed time, or message count.
- The extension uses Pi's native compaction behavior and does not provide a custom summarizer.
- It does not modify Pi's built-in compaction settings.
- The in-flight guard is process-local and is not shared across parent and child processes.
- The extension is opt-in and disabled by default.

## Development

Install dependencies:

```bash
npm install
```

Run the tests:

```bash
npm test
```

Run TypeScript's strict type checker:

```bash
npm run typecheck
```

Tests use Node's built-in test runner with `tsx` to execute TypeScript files.

### Project layout

```text
index.ts                       Pi extension entry point and lifecycle wiring
fixed-autocompact-config.ts     Settings normalization and threshold checks
fixed-autocompact-runtime.ts    Warning and compaction runtime
pi-coding-agent.d.ts            Local development type declarations

test/
  fixed-autocompact-config.test.ts   Configuration tests
  fixed-autocompact-runtime.test.ts  Runtime and adapter tests
```

## License

No license is currently specified for this repository.
