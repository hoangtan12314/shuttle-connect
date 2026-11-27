---
description: Resume from the handoff doc after /clear - read START HERE, verify against git, then continue the plan
argument-hint: [optional task to do instead of the first Next step]
---

The user ran `/resume $ARGUMENTS`. This is a fresh conversation; you remember nothing, so rebuild
context from files, not from guesses.

## 1. Read the handoff (don't read the whole file)

`/Users/admin/.claude/plans/warm-scribbling-parnas.md` is ~900 lines. Read only the top section,
"▶ START HERE" -- from line 1 down to the line before `## Context` (find it with
`grep -n '^## Context' <file>`, then Read with a `limit`). Within it, focus on: *Where things
stand*, the newest dated section under it, *Next steps (in order)*, *Key decisions* (don't
re-litigate), *Open questions waiting on the user*, and *Technical debt* (only the items the next
step touches). Do not read the older phase sections unless the next step needs them.

Also check the memory index (already in context) for anything relevant to the next step.

## 2. Verify the snapshot against reality

The handoff is a snapshot, so check it:
- `git status --short` and `git log --oneline -8`: does the uncommitted state and the latest
  commit hash match what the doc says? Note any drift.
- `git diff --cached --name-only`: anything already staged (it can leak into the next commit)?
- `pgrep -fl "sst|vite"`: is a dev server running? Never start a second `sst dev` while one is up.
- Don't run AWS commands or deploys just to verify; only if the next step needs them.

## 3. Report in a few lines, in plain words

- Where we are (last commits, uncommitted work, anything surprising vs. the doc).
- The next step, quoted from the doc's *Next steps*, and the open questions that block it.
- If `$ARGUMENTS` is not empty, treat it as the task and say how it fits the plan.

## 4. Continue

- If the next step is local and reversible (code, tests, docs): start it. Follow CLAUDE.md and the
  working style from memory: Claude implements, the user reviews; explain the why (this is a
  learning project); nothing is committed until the user says "commit".
- If it needs a decision, a deploy, an AWS change, a commit, or has an open question: stop after
  the report and ask the one thing you need.
- Ask comprehension-check questions one at a time at phase ends, as `/done` does.

## 5. Keep the handoff alive

When the user finishes a step or says they are about to `/clear`, update the START HERE section
(its "last updated" date, commit hashes, Next steps, new debt) so the next `/resume` is accurate.
