import { expect, test } from 'claude-code/testing'

test('the card reports an edit that no check has seen', async ($, on) => {
  on('command.register', () => ({ value: { command: 'otto' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: 1000 }))
  on('clock.every', () => ({ value: undefined }))
  on('ui.blit', () => ({ value: {} }))
  const ran: string[] = []
  on('process.run', (_, e) => (ran.push(e.argv.join(' ')), { value: { exitCode: e.argv[0] === 'git' ? 1 : 0, stdout: 'unsure\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: '' }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(ran.includes('cargo build --release')).toBe(true)
  await $.tool.call({ tool: 'Edit', file_path: '/p/a.rs', old_string: 'a', new_string: 'b' })
  await $.turn.complete({ answer: 'done' } as never)
  const ui = await $.ui.mount({ plugin: 'otto', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, bodyColumns: 100 } } as never)

  expect((await ui.find({ type: 'Text', text: /Not proven/ })) !== undefined).toBe(true)
  expect((await ui.find({ type: 'Text', text: /a\.rs/ })) !== undefined).toBe(true)
  await ui.unmount()
})

test('after a reload the card still has its picture', async ($, on) => {
  const stored = { verdict: 'pass', checks: [], unverified: [], changed: 1, still: 'IAAAAAAAAAEAAAAB'.repeat(432) }
  on('state.get', () => ({ value: { value: { shape: 'proof-2', value: stored }, version: 1 } }))
  const ui = await $.ui.mount({ plugin: 'otto', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, bodyColumns: 100 } } as never)

  expect((await ui.find({ type: 'Raster' })) !== undefined).toBe(true)
  await ui.unmount()
})

test('one press asks Claude to verify, naming the files', async ($, on) => {
  const stored = { verdict: 'unsure', checks: [], unverified: ['a.rs'], changed: 1, still: '' }
  const sent: string[] = []
  on('state.get', () => ({ value: { value: { shape: 'proof-2', value: stored }, version: 1 } }))
  on('state.set', () => ({ value: { isSet: true, version: 2 } }))
  on('clock.now', () => ({ value: 1000 }))
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  const ui = await $.ui.mount({ plugin: 'otto', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false, bodyColumns: 100 } } as never)

  await ui.press({ key: 'act' })
  expect(sent).toEqual(['Run the tests or build covering a.rs as a command on its own, with no pipes and nothing chained after it. Reply briefly.'])
  await ui.unmount()
})

test('a file edited while the check ran is not verified', async ($, on) => {
  let now = 1000
  let finish = () => {}
  let started = () => {}
  const running = new Promise<void>(r => (started = r))
  const carded: string[][] = []
  on('clock.now', () => ({ value: ++now }))
  on('clock.every', () => ({ value: undefined }))
  on('process.run', (_, e) => {
    if (e.argv[1] === 'card') carded.push(e.argv.slice(2))
    return { value: { exitCode: e.argv[0] === 'git' ? 1 : 0, stdout: e.argv[1] === 'check' ? 'pass\n' : 'unsure\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('tool.call', async (_, e) => {
    if (e.tool === 'Bash') {
      started()
      await new Promise<void>(r => (finish = r))
    }
    return { result: {} }
  })
  on('turn.complete', () => ({ text: '' }))

  await $.tool.call({ tool: 'Edit', file_path: '/p/before.rs', old_string: 'a', new_string: 'b' })
  const check = $.tool.call({ tool: 'Bash', command: 'cargo test' })
  await running
  await $.tool.call({ tool: 'Edit', file_path: '/p/during.rs', old_string: 'a', new_string: 'b' })
  finish()
  await check
  await $.turn.complete({ answer: 'done' } as never)

  // Only during.rs is left unchecked: one file, one passing check.
  expect(carded).toEqual([['1', '1', 'pass']])
})
