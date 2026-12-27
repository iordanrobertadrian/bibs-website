# Deployment

| Environment | URL | Hosted on | Published folder |
|---|---|---|---|
| production | https://getbibs.app | Cloudflare (seen in the live response headers) | `public/` |

- No build command. `README.md` "Deploy" describes the Cloudflare Pages setup with the Git repo connected, so assume that
  **a push to `main` publishes the site**. The dashboard settings are not recorded in the repo.
- `public/_headers`: security headers, CSP (`connect-src` allows the BIBS API, for the seasonal look), JSON type for `.well-known`, `noindex` for token pages.
- `public/_redirects`: serves `/invite/<token>` from `/invite/` with status 200, so the token stays in the address.
- Both files work on Cloudflare Pages and Netlify, not on GitHub Pages.

After publishing, check that both `.well-known` files answer 200, `application/json`, without a redirect:

```bash
curl -I https://getbibs.app/.well-known/apple-app-site-association
curl -I https://getbibs.app/.well-known/assetlinks.json
```

Rollback: revert the commit and push, or restore an earlier deployment in the Cloudflare dashboard.
