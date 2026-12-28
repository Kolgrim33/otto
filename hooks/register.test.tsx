import { expect, test } from 'claude-code/testing'

import { isCheck, outcomeOf, verdictOf } from './proof'
import { cells, FRAMES, pixels, ROWS, WIDTH } from './scene'

test('only a command that runs a check counts', () => {
  for (const yes of ['cargo test', 'cd x && timeout 590 claude plugin test . > log 2>&1', 'CI=1 npm run build']) expect([yes, isCheck(yes)]).toEqual([yes, true])
  for (const no of ['grep "cargo test" README.md', 'git commit -m "make test pass"', 'ls']) expect([no, isCheck(no)]).toEqual([no, false])
})

test('a pipe hides the exit code, and failure text still shows', () => {
  expect(outcomeOf('cargo test 2>&1', false, 'ok', false)).toBe('pass')
  expect(outcomeOf('cargo test | tail -5', false, 'ok', false)).toBe('unclear')
  expect(outcomeOf('cargo test; echo done', false, 'ok', false)).toBe('unclear')
  expect(outcomeOf('set -o pipefail; cargo test | tail', false, 'ok', false)).toBe('pass')
  expect(outcomeOf('claude plugin test . | tail', false, ' 19 fail', false)).toBe('fail')
  expect(outcomeOf('cargo test', false, ' 0 failed', false)).toBe('pass')
  expect(outcomeOf('cargo test', true, '', false)).toBe('fail')
  expect(outcomeOf('cargo test', false, '', true)).toBe('running')
})

test('verified only when everything passed and nothing changed since', () => {
  const pass = { command: 'x', outcome: 'pass' } as const
  expect(verdictOf([pass], 0)).toBe('pass')
  expect(verdictOf([pass], 1)).toBe('unsure')
  expect(verdictOf([], 0)).toBe('unsure')
  expect(verdictOf([pass, { command: 'y', outcome: 'fail' }], 0)).toBe('fail')
})

test('every frame draws, and each verdict ends differently', () => {
  for (const verdict of ['pass', 'fail', 'unsure'] as const)
    for (let t = 0; t < FRAMES; t++) expect(cells(pixels(t, verdict, 2)).length).toBe(Math.ceil((WIDTH * ROWS * 12) / 3) * 4)
  expect(new Set((['pass', 'fail', 'unsure'] as const).map(v => cells(pixels(FRAMES - 1, v, 2)))).size).toBe(3)
})

test('the card reports an edit that no check has seen', async ($, on) => {
  on('command.register', () => ({ value: { command: 'proof' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: undefined }))
  on('ui.blit', () => ({ value: {} }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: '' }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'Edit', file_path: '/p/a.rs', old_string: 'a', new_string: 'b' })
  await $.turn.complete({ answer: 'done' } as never)
  const ui = await $.ui.mount({ plugin: 'proof-card', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, bodyColumns: 100 } } as never)

  expect((await ui.find({ type: 'Text', text: /Not proven/ })) !== undefined).toBe(true)
  expect((await ui.find({ type: 'Text', text: /a\.rs/ })) !== undefined).toBe(true)
  await ui.unmount()
})
