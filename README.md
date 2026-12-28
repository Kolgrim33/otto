# proof-card

A Claude Code mod. When Claude changes files or runs a check, a card above the prompt says what was really verified, while a little octopus looks over the changed files:

- **Verified**: the checks passed and no file changed since.
- **A check failed**.
- **Not proven**: files changed with no check after, or a pipe or `;` hid the exit code.

`/proof` replays it. The `animate` option turns the animation off.

## Install

In Claude Code:

```
/plugin install proof-card --marketplace Kolgrim33/proof-card
```

## Limits

Only common test, build and lint commands are recognised. Shell edits are seen only in git repositories. A background check stays "still running". A file edited while a check runs counts as checked.

## Test

```sh
claude plugin test .
```

Fan-made. Not made, endorsed or supported by Anthropic.
