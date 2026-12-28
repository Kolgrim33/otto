import type { Check, Outcome, Verdict } from '../types'

// A check counts only where a command starts, so `grep "cargo test"` is not one.
const CHECK =
  /(?:^|[;&|(\n])\s*(?:(?:timeout\s+\S+|\w+=\S*)\s+)*(?:cargo\s+(?:test|check|clippy|build|nextest)|go\s+(?:test|vet|build)|(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|lint|build|typecheck)|(?:python3?\s+-m\s+)?(?:pytest|unittest|mypy)|ruff|eslint|tsc|(?:npx\s+)?(?:jest|vitest)|make\s+(?:test|check)|(?:\.\/)?(?:gradlew?|mvn)\s+[^;&|\n]*?(?:test|check|verify)|claude\s+plugin\s+(?:test|validate))\b/

const FAILED = /test result: FAILED|^\s*\(fail\)|\bFAILED\b|\b[1-9]\d* (?:failed|failing|fail)\b|^error(?:\[E\d+\])?:/m

/** The command with what is quoted emptied, so a `|` in a string is not a pipe. */
const bare = (command: string): string => command.replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, '""')

export const isCheck = (command: string): boolean => CHECK.test(bare(command))

/** Whether the exit code can't be the check's own: something after it decides it instead. */
const isMasked = (command: string): boolean => {
  const text = bare(command)
  const found = CHECK.exec(text)
  if (found === null || /set\s+-\w*o\s+pipefail/.test(text)) return false

  return /[|;\n]|(?<![>&])&(?![&>])/.test(text.slice(found.index + found[0].length).trimEnd())
}

export const outcomeOf = (command: string, isError: boolean, output: string, isBackground: boolean): Outcome => {
  if (isBackground) return 'running'
  if (isError || FAILED.test(output)) return 'fail'

  return isMasked(command) ? 'unclear' : 'pass'
}

export const verdictOf = (checks: readonly Check[], unverified: number): Verdict => {
  if (checks.some(c => c.outcome === 'fail')) return 'fail'

  return unverified === 0 && checks.length > 0 && checks.every(c => c.outcome === 'pass') ? 'pass' : 'unsure'
}
