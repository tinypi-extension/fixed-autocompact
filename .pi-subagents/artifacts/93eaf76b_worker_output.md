Fixed the Task 1 scope issue.

Changed:
- Removed adapter-only imports from the committed test tree.
- Preserved adapter tests and imports as unstaged working-tree changes.
- No runtime or warning-test behavior changed.
- Appended the fix report to `task-1-report.md`.

Fix commit:
- `b2ed8ee fix: isolate warning test commit scope`

Validation:
- Focused tests: 22/22 passing
- Full suite: 22/22 passing
- Typecheck: passed
- `git diff --check`: passed
- Committed tree independently confirmed free of adapter-only imports
- No staged files remain