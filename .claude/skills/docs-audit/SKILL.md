---
name: docs-audit
description: Check all of this project's Claude documentation against the code and correct it. Use when the user asks for a documentation audit, before a release, or about once a month.
---

1. Run `node .claude/hooks/kit.mjs check` and note its findings.
2. For each area in `.claude/kit.json`, compare the doc with the code: endpoints, schemas, permissions, defaults,
   limits, flows, file names, known issues. Every factual sentence is either confirmed, corrected or removed.
   On a large project, use one subagent per few areas, each editing only its own docs.
3. Look for what is missing: modules, routes, env vars and roles that no doc mentions.
4. Check that the commands in `CLAUDE.md` exist, and that `STATUS.md` holds only open items.
5. Do not change code. List code bugs you find in `STATUS.md` and tell the user.
6. Run the check again, then report: what was wrong, what was corrected, what could not be verified.
