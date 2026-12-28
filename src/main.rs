//! usage: proof-card check <failed 0|1> <background 0|1>   (stdin: command, NUL, output)
//!        proof-card card <files> <unchecked> [outcome...]  (prints the verdict, then one frame a line)
use std::io::Read;

mod scene;
use scene::Verdict;

/// The command with what is quoted emptied, so a `|` in a string is not a pipe.
fn bare(command: &str) -> String {
    let (mut out, mut quote, mut chars) = (String::new(), None, command.chars());
    while let Some(c) = chars.next() {
        match quote {
            Some(q) if c == q => quote = None,
            Some('"') if c == '\\' => _ = chars.next(),
            Some(_) => {}
            None if c == '\'' || c == '"' => quote = Some(c),
            None => out.push(c),
        }
    }
    out
}

/// Whether these words, at the start of a command, run a test, build or lint.
fn runs_check(segment: &str) -> bool {
    let mut words = segment.split_whitespace().peekable();
    while let Some(&w) = words.peek() {
        if w == "timeout" {
            words.next();
        } else if !w.contains('=') && w != "npx" {
            break;
        }
        words.next();
    }
    let words: Vec<&str> = words.collect();
    let Some((&first, rest)) = words.split_first() else { return false };
    let next = rest.first().copied().unwrap_or("");
    let has = |list: &[&str]| list.contains(&next);
    match first.trim_start_matches("./") {
        "pytest" | "jest" | "vitest" | "tsc" | "ruff" | "eslint" | "mypy" => true,
        "cargo" => has(&["test", "check", "clippy", "build", "nextest"]),
        "go" => has(&["test", "vet", "build"]),
        "make" => has(&["test", "check"]),
        "npm" | "pnpm" | "yarn" | "bun" => {
            let script = if next == "run" { rest.get(1).copied().unwrap_or("") } else { next };
            ["test", "lint", "build", "typecheck"].contains(&script)
        }
        "python" | "python3" => next == "-m" && rest.get(1).is_some_and(|m| ["pytest", "unittest", "mypy"].contains(m)),
        "claude" => next == "plugin" && rest.get(1).is_some_and(|s| ["test", "validate"].contains(s)),
        "gradle" | "gradlew" | "mvn" => rest.iter().any(|a| ["test", "check", "verify"].contains(a)),
        _ => false,
    }
}

/// Where the first check's segment ends, if the command runs one.
fn check_end(text: &str) -> Option<usize> {
    let mut start = 0;
    for segment in text.split_inclusive([';', '&', '|', '(', '\n']) {
        let body = segment.trim_end_matches([';', '&', '|', '(', '\n']);
        if runs_check(body) {
            return Some(start + body.len());
        }
        start += segment.len();
    }
    None
}

/// Whether something after the check decides the exit code instead of it.
fn is_masked(text: &str, end: usize) -> bool {
    if text.contains("pipefail") {
        return false;
    }
    // `&&` keeps a failure.
    let rest = text[end..].trim_end().replace("&&", " ");
    rest.contains(['|', ';', '\n', '&'])
}

fn reports_failure(line: &str) -> bool {
    let words: Vec<&str> = line.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    line.trim_start().starts_with("(fail)")
        || line.starts_with("error:")
        || line.starts_with("error[E")
        || words.contains(&"FAILED")
        || words.windows(2).any(|w| w[0].parse::<u64>().is_ok_and(|n| n > 0) && ["failed", "failing", "fail"].contains(&w[1]))
}

/// The line that best says what broke: the first that reports it, else the last one printed.
fn why(output: &str) -> Option<String> {
    let line = output.lines().find(|l| reports_failure(l)).or_else(|| output.lines().rfind(|l| !l.trim().is_empty()))?;
    Some(line.trim().chars().filter(|c| !c.is_control()).take(100).collect())
}

fn outcome(command: &str, output: &str, failed: bool, background: bool) -> Option<&'static str> {
    // `2>&1` is only a redirection, not the end of a command.
    let text = bare(command).replace(">&", ">").replace("&>", ">");
    let end = check_end(&text)?;
    Some(if background {
        "running"
    } else if failed || output.lines().any(reports_failure) {
        "fail"
    } else if is_masked(&text, end) {
        "unclear"
    } else {
        "pass"
    })
}

fn verdict(outcomes: &[String], unchecked: usize) -> Verdict {
    if outcomes.iter().any(|o| o == "fail") {
        Verdict::Fail
    } else if unchecked == 0 && !outcomes.is_empty() && outcomes.iter().all(|o| o == "pass") {
        Verdict::Pass
    } else {
        Verdict::Unsure
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["check", failed, background] => {
            let mut input = Vec::new();
            let _ = std::io::stdin().read_to_end(&mut input);
            let input = String::from_utf8_lossy(&input);
            let (command, output) = input.split_once('\0').unwrap_or((&input, ""));
            let found = outcome(command, output, failed == "1", background == "1").unwrap_or("none");
            println!("{found}");
            if let Some(line) = why(output).filter(|_| found == "fail") {
                println!("{line}");
            }
        }
        ["card", files, unchecked, ..] => {
            let (Ok(files), Ok(unchecked)) = (files.parse(), unchecked.parse()) else { std::process::exit(2) };
            let v = verdict(&args[3..], unchecked);
            println!("{}", v.name());
            (0..scene::FRAMES + scene::LOOP).for_each(|t| println!("{}", scene::cells(&scene::pixels(t, v, files))));
        }
        _ => {
            eprintln!("usage: proof-card check <failed> <background> | card <files> <unchecked> [outcome...]");
            std::process::exit(2);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn of(command: &str, output: &str) -> Option<&'static str> {
        outcome(command, output, false, false)
    }

    #[test]
    fn only_a_command_that_runs_a_check_counts() {
        for yes in ["cargo test", "cd x && timeout 590 claude plugin test . > log 2>&1", "CI=1 npm run build", "(go vet ./...)"] {
            assert!(of(yes, "").is_some(), "{yes}");
        }
        for no in ["grep \"cargo test\" README.md", "git commit -m 'make test pass'", "ls", "echo a; cat pytest.ini"] {
            assert_eq!(of(no, ""), None, "{no}");
        }
    }

    #[test]
    fn a_pipe_hides_the_exit_code_and_failure_text_still_shows() {
        assert_eq!(of("cargo test 2>&1 && echo ok", "ok"), Some("pass"));
        assert_eq!(of("cargo test | tail -5", "ok"), Some("unclear"));
        assert_eq!(of("cargo test || true", "ok"), Some("unclear"));
        assert_eq!(of("set -o pipefail; cargo test | tail", "ok"), Some("pass"));
        assert_eq!(of("claude plugin test . | tail", " 19 fail"), Some("fail"));
        assert_eq!(of("cargo test", "3 passed; 0 failed"), Some("pass"));
        assert_eq!(outcome("cargo test", "", true, false), Some("fail"));
        assert_eq!(outcome("cargo test", "", false, true), Some("running"));
    }

    #[test]
    fn says_what_broke() {
        assert_eq!(why("ok\ntest a ... FAILED\nnoise").as_deref(), Some("test a ... FAILED"));
        assert_eq!(why("boom\n\n").as_deref(), Some("boom"));
        assert_eq!(why(""), None);
    }

    #[test]
    fn verified_only_when_everything_passed_and_nothing_changed_since() {
        let s = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(verdict(&s(&["pass"]), 0), Verdict::Pass);
        assert_eq!(verdict(&s(&["pass"]), 1), Verdict::Unsure);
        assert_eq!(verdict(&s(&[]), 0), Verdict::Unsure);
        assert_eq!(verdict(&s(&["pass", "fail"]), 0), Verdict::Fail);
    }
}
