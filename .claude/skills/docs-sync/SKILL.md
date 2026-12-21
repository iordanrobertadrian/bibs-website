---
name: docs-sync
description: Bring this project's Claude documentation in line with recent code changes. Use after finishing a change, before a commit, or when the session start says some docs lag behind the code.
---

1. Find what changed: `git status --short` and `git diff HEAD`. For a lagging area, use
   `git log --oneline <last doc commit>..HEAD -- <area code>` and read those diffs.
2. Map files to docs with `.claude/kit.json`.
3. Read each affected doc and correct only the statements the change made false or incomplete. Check them in the code.
4. Apply the table in `.claude/rules/documentation.md` for STATUS, DEPLOYMENT, CLAUDE.md and kit.json.
5. Run `node .claude/hooks/kit.mjs check` and fix what it reports about the files you touched.
6. Tell the user in one or two lines which docs changed, or why none did.
