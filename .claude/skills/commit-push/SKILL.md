---
name: commit-push
description: Verify, sync the docs, then commit (and push only if asked) following this project's git rules.
disable-model-invocation: true
argument-hint: "[push]"
---

Arguments: $ARGUMENTS

1. Read `.claude/rules/git.md`. Look at `git status --short` and `git diff HEAD`. If the changes hold unrelated
   work, ask which part to commit.
2. Check the changed pages as `CLAUDE.md` says. Stop and report if something is broken.
3. Follow the `docs-sync` skill for the changes.
4. Stage the exact paths (code and docs together), as a command of its own.
5. Commit with a message in the project's format. If the hook refuses, fix the cause; do not work around it.
6. Push only when the arguments contain `push` or the user asked for it in this conversation.
7. Report the commit hash and message, and whether it was pushed.
