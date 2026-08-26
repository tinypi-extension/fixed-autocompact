# Task for worker

[Read from: /Users/tinyphat/.pi/agent/extensions/context.md, /Users/tinyphat/.pi/agent/extensions/plan.md]

You are a delegated subagent running from a fork of the parent session. Treat the inherited conversation as reference-only context, not a live thread to continue. Do not continue or answer prior messages as if they are waiting for a reply. Your sole job is to execute the task below and return a focused result for that task using your tools.

Task:
You are implementing Task 2: Implement and test configuration normalization.

Read this first — it is your requirements, with the exact values to use verbatim: /Users/tinyphat/.pi/agent/extensions/.superpowers/sdd/2026-08-13-fixed-autocompact/task-2-brief.md

This is the second task in the fixed autocompact plan. Task 1 established the package/test harness and the config tests are already present and intentionally red because fixed-autocompact-config.ts is missing. Work in /Users/tinyphat/.pi/agent/extensions. The user explicitly requested no worktree, so modify and commit in the current checkout. Follow TDD: run the focused red command before implementation, implement only the pure config helpers required by the brief, then run the focused tests and typecheck. Do not implement runtime or extension wiring from later tasks. Preserve the existing test coverage; modify the test only if needed to satisfy the exact Task 2 brief. Self-review, commit with the specified subject, and write the full report to /Users/tinyphat/.pi/agent/extensions/.superpowers/sdd/2026-08-13-fixed-autocompact/task-2-report.md. The report must include RED and GREEN commands/output, changed files, commit, and concerns. Return only status, commits, one-line test summary, concerns, and report path.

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