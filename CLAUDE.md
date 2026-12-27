# bibs-website

Public site of the BIBS app (`https://getbibs.app`): landing page, the legal and support pages both stores
require, and the pages that receive links from BIBS emails and join codes.

- Stack: plain HTML, one stylesheet (plus a seasonal one), five small scripts. No build step, framework, cookies, trackers or CDN.
- Related repos: `../bibs-app` (opens the same links), `../bibs-api` (builds the links from `PUBLIC_WEB_URL`).
- **This repository is public.** Never put secrets, private infrastructure or security notes here, docs included.
- Romanian is the default language and the reference version, written **without diacritics**. English is in `public/en/`.

## Commands

```bash
npx serve public    # preview on localhost; file:// breaks the pages with root-relative links
```

There is no automated test. Before declaring work done, open every changed page in RO and EN, at phone and desktop width.

## Critical rules

1. Only `public/` is published. Notes, README and docs stay outside it.
2. A change to a page is made in both languages: same sections, same facts.
3. No external requests and no inline scripts or styles: the CSP in `public/_headers` allows only `'self'`. The one exception is
   `seasonal.js`, which asks the BIBS API for the seasonal look.
4. `public/.well-known/*` makes app links work on installed phones. Change it only on purpose, and keep it in step
   with `../bibs-app/app.json`.
5. Legal pages: change the facts only at the user's request, and update "Ultima actualizare" / "Last updated" in both languages.

## Documentation: read the file for what you touch

| Working on | Read |
|---|---|
| any page, script, app link, contact address, pricing text | `docs/claude/areas/site.md` |
| hosting, headers, redirects, domain | `docs/claude/DEPLOYMENT.md` |
| store listing values, data declarations, points for legal review | `README.md` (long; read only the section you need) |

`docs/claude/STATUS.md` (open items) is loaded at session start. When code and docs disagree, the code wins: fix the doc.

## Done means

1. The changed pages were checked as above. If something was not checked, say so.
2. The docs for what changed are still true (`.claude/rules/documentation.md`).
3. Git rules in `.claude/rules/git.md` were followed. No commit or push unless asked.
