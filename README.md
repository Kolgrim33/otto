<div align="center">

# 🐙 Otto

**"Done!" But was it checked?**

A Claude Code mod that shows what was *actually* verified after Claude changes your code,<br>
with a little octopus who inspects the files and stamps the verdict.

<img src="docs/verified.gif" alt="An octopus looks over three files with a magnifying glass, then a green check mark is stamped and it hops happily" width="400">

</div>

## About

Otto is a small octopus who checks Claude's homework. When Claude says it is finished, he looks over the changed files and tells you whether any test, build or lint really backs that up. He is written in Rust and costs no tokens until you ask him to act.

## Three verdicts

| | Verdict | When |
|---|---|---|
| <img src="docs/verified.gif" alt="" width="220"> | 🟢 **Verified** | Every check passed and no file changed since. |
| <img src="docs/failed.gif" alt="" width="220"> | 🔴 **A check failed** | A test, build or lint failed. The card shows the line that broke. |
| <img src="docs/not-proven.gif" alt="" width="220"> | 🟠 **Not proven** | Files changed with no check after, or the exit code can't be trusted. |

## What it catches

- **Edits after the last test run.** The card names the files nothing has checked.
- **Hidden failures.** `cargo test | tail` exits with `tail`'s status, so it is not counted as a pass.
- **No check at all.** Code changed and nothing ran.

## On the card

| Button or command | What it does |
|---|---|
| **Fix it** | Asks Claude to fix the failing check and rerun it. |
| **Verify** | Asks Claude to run the tests or build for the changed files. |
| **Dismiss** | Closes the card. Your next message does too. |
| `/otto` | Replays the last card. |

Reach the buttons by clicking them, or with `ctrl+x` then `tab`.

## Install

You need [Rust](https://rustup.rs) 1.85 or later and Claude Code 2.1.275 or later. In Claude Code:

```
/plugin install otto --marketplace Kolgrim33/otto
```

Press `y` to add the marketplace, then pick a scope. Otto then loads in every session and builds himself on first start.

To work on Otto instead, clone the repository and set `CLAUDE_CODE_PLUGIN_DIRS` to its full path in the `env` block of `~/.claude/settings.json`.

To stop the animation, turn off **Animate the card** (`animate`) in the mod's settings.

## Token use

The mod never calls a model and adds nothing to your prompts. Checking and drawing happen locally.
Tokens are spent only when you press **Fix it** or **Verify** (one short prompt, plus the work Claude then does),
and a one-line reply when you run `/otto`.

## Checks it recognises

| Tool | Commands |
|---|---|
| Rust | `cargo test`, `check`, `clippy`, `build`, `nextest` |
| Go | `go test`, `vet`, `build` |
| JavaScript | `npm`, `pnpm`, `yarn`, `bun` with `test`, `lint`, `build`, `typecheck`; `jest`, `vitest`, `tsc`, `eslint` |
| Python | `pytest`, `mypy`, `ruff`, `python -m unittest` |
| Others | `make test`, `make check`, `gradle`/`mvn` with `test`, `check`, `verify`; `claude plugin test`, `validate` |

## Limits

- Other commands are not counted as checks.
- Edits made by shell commands are only seen inside a git repository.
- A check run in the background stays "still running".
- A file saved while a check runs counts as not checked, even if the same command wrote it before testing.
- The octopus is drawn in the terminal only. Elsewhere the card is text.

## How it works

| File | What's in it |
|---|---|
| `src/main.rs` | spots checks, reads their results, decides the verdict |
| `src/scene.rs` | draws the octopus, frame by frame |
| `hooks/register.tsx` | the thin layer Claude Code needs: watches tool calls and shows the card |

No Rust dependencies.

```sh
cargo test
claude plugin test .
```

---

[MIT license](LICENSE)

<sub>Fan-made. Not made, endorsed or supported by Anthropic.</sub>
