# Keeping the documentation true

Update docs in the same task as the code, without being asked.

| Changed | Update |
|---|---|
| behaviour, flow, endpoint, schema, permission | the area doc (`.claude/kit.json` maps code to docs) |
| env var, hosting, release step, external service | `DEPLOYMENT.md` |
| work started, finished or blocked; bug found or fixed | `STATUS.md` |
| new folder or module | an area in `.claude/kit.json`, plus its row in `CLAUDE.md` |
| a command or critical rule | `CLAUDE.md` |

- Write what the code does not show quickly: flows, reasons, traps, cross-file contracts. No change log
  (git has it) and no copies of code.
- Edit or delete the outdated sentence. Do not append a correction under it.
- One fact in one place. Area docs stay under 15 KB: split them when they grow.
- Never write secrets or personal data in docs.
- Refactor, styling or typo with nothing documented affected: no doc change. If the hook asks, record why with
  `node .claude/hooks/kit.mjs ack "<reason>" -- <files>`.
