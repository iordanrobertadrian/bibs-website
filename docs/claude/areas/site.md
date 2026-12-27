# Site

Code: `public/**`

## What it does

| Page | Purpose |
|---|---|
| `/`, `/en/` | landing, with links to both stores and the pricing text |
| `/privacy/`, `/terms/`, `/delete-account/`, `/support/`, `/child-safety/` (+ `/en/...`) | required by the stores; their URLs are registered there and in the app config |
| `/join/?c=CODE` (+ `/en/join/`) | team join code; `join.js` shows it and links to `bibs://join?c=...` |
| `/invite/<token>`, `/reset-password`, `/verify-email` | links from BIBS emails when the app does not open; `open-in-app.js` points the button at `bibs://<same path>`. Romanian with one English line, no `/en/` version |
| `404.html` | not found; `link-fallback.js` still offers the app if an app link lands here |

On a phone with the app installed, iOS and Android open the app and these pages never load.

### Seasonal look
The landing and join pages (RO + EN) wear the look BIBS staff switch on in the app: `none`, `christmas`, `new-year`, `easter`,
`halloween`. `assets/seasonal.js` reads `seasonalTheme` from `https://api.getbibs.app/api/v1/app-config` at each page load. With a known
look it loads `assets/seasonal/seasonal.css`, sets `data-season` on `<html>` and puts the wish in `[data-season-greeting]`. With `none`,
an unknown value, an error or no answer in 3 s, the page stays plain and loads nothing more. Legal, support and email pages are never seasonal.

- Preview, on localhost only: `?season=christmas`. Localhost gets no answer from the production API (CORS), so without it the page is plain.
- Needs `https://getbibs.app` in the API's `CORS_ORIGINS` and the API host in `connect-src` (`_headers`).
- Nothing is stored in the browser: the site promises no cookies.
- Wishes, colours and drawings are copies from `../bibs-app` (`src/i18n/{ro,en}/seasonal.ts`, `src/theme/seasonal/`). A new look or a
  changed wish is made in both. A new look here: `WISHES`, a colour block in `seasonal.css` and three SVGs (logo, emblem, motifs). In `*-logo.svg` the drawing
  is placed on the square icon (256 x 256, with 100 of room around it), not on the B as in the app. Hats are tilted to sit flush on its rounded
  corner: check them at 76 px, where a gap shows.
- Browsers keep files from `assets/` for 4 hours, but always ask for the page: a returning visitor gets the new page with the old files.
  So the landing and join pages load `style.css` and `seasonal.js` with `?v=N`, and `seasonal.js` passes it on to its files. After
  a change to any of them, raise N in the four pages and in the `url()`s of `seasonal.css`. Switching the look needs none of this.

## Rules and contracts

- Shared by three repos: paths `/invite/*`, `/join`, `/reset-password`, `/verify-email` and the scheme `bibs://`.
  A new link type needs: the API (link), the app (route + `app.json`), `apple-app-site-association`, a page here, `_headers`.
- `join.js` accepts exactly 8 characters from the API's code alphabet. If the alphabet changes there, change it here.
- Tokens and codes: these pages are `noindex` (email pages also `no-referrer`), in the HTML and in `_headers`.
  Tokens are only placed in the link: never displayed, logged or sent.
- Contact addresses: `assets/config.js` fills `data-email` elements, and the HTML repeats the address for visitors without
  JavaScript. Change both.
- The pages describe a free beta with paid plans later. The same facts are in the landing page, Support and Terms, in both
  languages. The 30-day trial must match the API's `TRIAL_DAYS`.
- Support, delete-account, join, privacy, terms, child-safety and the review notes in `README.md` name places in the app
  (Profile: account, notifications, join code, reporting a problem; More: leaving or reporting a team). When a screen moves in
  `../bibs-app`, change them in both languages.
- Store links (App Store `id6829212274`, Google Play `app.bibs.mobile`) are on the landing and join pages (RO + EN) and on the invite page. Change them everywhere.
- A new public page also goes in `sitemap.xml`. Email and join pages do not.

## Traps

- Legal and landing pages use relative links; email, join and 404 pages use root-relative ones, because their depth varies.
- Fonts are subsets of the latin alphabet: check that a new special character displays.
- Parts of `README.md` are older than the code: it says email links land on `404.html` and that `assetlinks.json` still has a placeholder.
