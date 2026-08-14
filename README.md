# Pi Fixed Autocompact

A TypeScript extension for [Pi](https://github.com/badlogic/pi-mono) that automatically invokes Pi's native context compaction when a session reaches a fixed token threshold.

The extension is opt-in and works independently in the parent Pi process and in `pi-subagents` child processes.

## Features

- Compacts when total context usage reaches the configured threshold.
- Uses an inclusive comparison: `totalContextTokens >= contextTokens`.
- Aborts an active turn before requesting compaction.
- Queues a follow-up continuation after successful active-turn compaction.
- Compacts directly when Pi is idle without starting a continuation.
- Uses Pi's native compaction lifecycle.
- Prevents duplicate compaction requests while one is in flight.
- Reports start, completion, and failure notifications when a UI is available.
- Remains safe in print, JSON, and RPC modes.
- Keeps parent and child process state isolated.

## Installation

The extension consists of three TypeScript files and must be installed with its sibling modules:

```text
index.ts
fixed-autocompact-config.ts
fixed-autocompact-runtime.ts
```

Copy them into Pi's global extension directory:

```bash
mkdir -p ~/.pi/agent/extensions
cp index.ts fixed-autocompact-config.ts fixed-autocompact-runtime.ts \
  ~/.pi/agent/extensions/
```

Pi should discover the extension from the global extension directory. To make it available to `pi-subagents` children, add the extension path to `subagents.defaultExtensions` in `~/.pi/agent/settings.json`:

```json
{
  "subagents": {
    "defaultExtensions": [
      "/absolute/path/to/.pi/agent/extensions/index.ts"
    ]
  }
}
```

Replace the example path with the actual path on your machine. If `defaultExtensions` already contains other entries, preserve them and append this path.

The extension does not modify Pi settings automatically.

## Configuration

Enable the extension in Pi's global or project settings:

```json
{
  "fixedAutocompact": {
    "enabled": true,
    "contextTokens": 100000
  }
}
```

`fixedAutocompact` settings are resolved from global and project settings. Project-level values take precedence over global values.

### Configuration rules

| Setting | Behavior |
| --- | --- |
| `enabled` omitted or not exactly `true` | The extension is disabled. |
| `enabled: true` | Enables automatic compaction. |
| `contextTokens` | A finite, positive number used as the threshold. |
| Missing or invalid `contextTokens` | Falls back to `100000`. |

The threshold measures Pi's total context usage, including the system prompt, tools, and conversation content as reported by `ctx.getContextUsage()`.

## How it works

At session startup, the extension loads and normalizes the `fixedAutocompact` settings. When enabled, it watches these Pi lifecycle points:

- `before_provider_request`
- `turn_end`
- `tool_result`

When the threshold is reached, the extension acquires a process-local in-flight guard. If the session is active, it calls `ctx.abort()` first and then calls Pi's native `ctx.compact()` method. After successful active-turn compaction, it queues `Continue the interrupted task.` as a Pi follow-up message so the interrupted task can continue in the compacted conversation. Idle threshold compaction only compacts and does not queue a follow-up.

The guard is cleared after compaction completes, fails, or the session shuts down. Repeated lifecycle events therefore cannot start duplicate compactions for the same in-flight operation.

Parent and child Pi processes each load their own runtime and measure their own context. Compaction in one process does not affect another process.

## Development

Install the development dependencies:

```bash
npm install
```

Run the test suite:

```bash
npm test
```

Run TypeScript's strict type checker:

```bash
npm run typecheck
```

The project uses Node's built-in test runner with `tsx` for TypeScript test files.

## Project structure

```text
index.ts                     Pi extension entry point and lifecycle wiring
fixed-autocompact-config.ts   Settings normalization and threshold checks
fixed-autocompact-runtime.ts  Guarded abort/compact coordinator
pi-coding-agent.d.ts          Local type declarations for development

test/
  fixed-autocompact-config.test.ts   Configuration tests
  fixed-autocompact-runtime.test.ts  Runtime and adapter tests
```

## Limitations

- The extension is disabled unless `fixedAutocompact.enabled` is exactly `true`.
- It uses Pi's native compaction behavior; it does not provide a custom summarizer.
- It does not modify Pi's built-in compaction settings.
- It does not compact based on output tokens, cost, elapsed time, or message count.
- Runtime guards are process-local and are not shared between parent and child sessions.
- The extension requires Pi APIs that provide context usage, abort, and native compaction support.

## License

No license is currently specified for this repository.
