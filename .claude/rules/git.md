# Git

- Commit and push only when the user asks. "Commit" does not include push.
- Before committing, check the changed pages in RO and EN (see `CLAUDE.md`). There is no verify script.
- Work happens on `main`. A push most likely publishes the live site: say so when asking.
- Messages: Romanian without diacritics, one descriptive line, e.g. `Pagina de intrare cu cod si butoane noi pentru magazine`.
- The user is the only author: no `Co-Authored-By`, "Generated with" or other mention of Claude in commits or pull requests.
- Code and its documentation go in the same commit. Leave unrelated changes out.
- Run `git add` with explicit paths as its own command, then `git commit`: the hook checks the staged files.
- Never force push, skip hooks (`--no-verify`), or commit secrets. The repository is public.
