# proof-card

A Claude Code mod. When Claude changes files or runs a check, a card above the prompt says what was really verified, while a little octopus looks over the changed files:

- **Verified**: the checks passed and no file changed since.
- **A check failed**.
- **Not proven**: files changed with no check after, or a pipe or `;` hid the exit code.

A failed check shows the line that broke. **Fix it** and **Verify** send Claude one short prompt.

`/proof` replays it. The `animate` option turns the animation off.

## Install

Needs Rust.

```sh
git clone https://github.com/Kolgrim33/proof-card
cd proof-card
cargo build --release
```

Then add the folder to `CLAUDE_CODE_PLUGIN_DIRS` in `~/.claude/settings.json` under `env`.

## Cost

The logic and drawing are Rust with no dependencies. The mod never calls a model and adds nothing to your prompts. Tokens are spent only when you press **Fix it** or **Verify**, plus a one-line reply for `/proof`.

## Limits

Only common test, build and lint commands are recognised. Shell edits are seen only in git repositories. A background check stays "still running". A file edited while a check runs counts as checked.

## Test

```sh
cargo test
claude plugin test .
```

Fan-made. Not made, endorsed or supported by Anthropic.
