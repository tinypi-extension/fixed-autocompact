# Task for worker

[Read from: /Users/tinyphat/Project/fixed-autocompact/context.md, /Users/tinyphat/Project/fixed-autocompact/plan.md]

You are a delegated subagent running from a fork of the parent session. Treat the inherited conversation as reference-only context, not a live thread to continue. Do not continue or answer prior messages as if they are waiting for a reply. Your sole job is to execute the task below and return a focused result for that task using your tools.

Task:
Implement Task 4 in /Users/tinyphat/Project/fixed-autocompact directly (no worktree).
Read the task brief at .superpowers/sdd/2026-08-13-fixed-autocompact/task-4-brief.md and inspect existing config/runtime/tests and installed Pi 0.84.1 types/docs.
Use TDD: add the adapter smoke test first, then create fixed-autocompact.ts. The factory must export default (pi: ExtensionAPI) => void, use normalizeConfig and createRuntime, register session_start/session_shutdown and before_provider_request, turn_end, plus one finalized tool/message boundary as required by the brief. Since ExtensionContext does not expose arbitrary settings, use the supported SettingsManager API only if it can correctly resolve project-over-global settings without hardcoded settings-file parsing; otherwise make the smallest documented fallback compatible with tests and note the limitation in code comments.
Do not modify unrelated files or inspect git log. Run focused tests, npm test, and npm run typecheck. Return a concise report with files changed and commands/results.

## Acceptance Contract
Acceptance level: checked
Completion is not accepted from prose alone. End with a structured acceptance report.

Criteria:
- criterion-1: Implement the requested change without widening scope

Required evidence: changed-files, tests-added, commands-run, residual-risks, no-staged-files

Finish with a fenced JSON block tagged `acceptance-report` in this shape:
Use empty arrays when no items apply; array fields contain strings unless object entries are shown.
`criteriaSatisfied[].status` must be exactly one of: satisfied, not-satisfied, not-applicable.
`commandsRun[].result` must be exactly one of: passed, failed, not-run.
`manualNotes` and `notes` are optional strings; an empty string means no note and does not satisfy `manual-notes` evidence.
```acceptance-report
{
  "criteriaSatisfied": [
    {
      "id": "criterion-1",
      "status": "satisfied",
      "evidence": "specific proof"
    }
  ],
  "changedFiles": [
    "src/file.ts"
  ],
  "testsAddedOrUpdated": [
    "test/file.test.ts"
  ],
  "commandsRun": [
    {
      "command": "command",
      "result": "passed",
      "summary": "short result"
    }
  ],
  "validationOutput": [
    "validation output or concise summary"
  ],
  "residualRisks": [
    "none"
  ],
  "noStagedFiles": true,
  "diffSummary": "short description of the diff",
  "reviewFindings": [
    "blocker: file.ts:12 - issue found, or no blockers"
  ],
  "manualNotes": "anything else the parent should know"
}
```