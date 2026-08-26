# Task for worker

[Read from: /Users/tinyphat/Project/fixed-autocompact/context.md, /Users/tinyphat/Project/fixed-autocompact/plan.md]

You are the Task 3 implementer for the fixed-autocompact project. Work directly in the current repository; do not create or use a worktree. This task fits after the config helper and test harness are already committed. Read this first — it is your requirements, with the exact values to use verbatim: .superpowers/sdd/2026-08-13-fixed-autocompact/task-3-brief.md. Implement only Task 3: create fixed-autocompact-runtime.ts and test/fixed-autocompact-runtime.test.ts using TDD. The existing config helper is available at fixed-autocompact-config.ts; use its isThresholdReached predicate rather than duplicating threshold logic. Resolve any ambiguity in favor of the brief and existing plan. Write the full implementation report to .superpowers/sdd/2026-08-13-fixed-autocompact/task-3-report.md. The report must include status, changed files, commits, tests run with commands and outputs, self-review, and concerns. Return only a short status, commit hashes, one-line test summary, and concerns after writing the report. Commit the implementation when complete.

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