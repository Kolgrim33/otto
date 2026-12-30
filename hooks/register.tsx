import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Check, Outcome, Proof, Verdict } from '../types'

// As `src/scene.rs` draws them.
const [WIDTH, ROWS, FRAMES] = [48, 9, 60]

const proof = atom({ plugin: 'otto', key: 'proof' } as const, null, { shape: 'proof-2' })

const KEY = 'inspector'
const FRAME_MS = 80
const SHOWN = 4
const HEAD = { pass: 'Verified', fail: 'A check failed', unsure: 'Not proven' } as const
const COLOR = { pass: 'success', fail: 'error', unsure: 'warning' } as const
const SAYS = { pass: 'passed', fail: 'FAILED', unclear: 'unclear: exit code hidden by a pipe or ;', running: 'still running' } as const

type Live = {
  animate: boolean
  frame: number
  /** The card's frames, drawn by the binary. */
  frames: string[]
  timer?: Timer
  /** Where the card is drawn, for repainting it. */
  site?: string
  turnAt: number
  passedAt: number
  /** Files changed since the last passing check, by when. It carries over turns. */
  changed: Map<string, number>
  checks: Map<string, Check>
}

const stop = (live: Live) => {
  live.timer?.cancel()
  live.timer = undefined
  live.frame = FRAMES - 1
}

/** The Rust side, which answers in lines; nothing when it isn't built. */
async function rust($: EngineInterface, args: string[], stdin = ''): Promise<string[]> {
  const run = await $.process.run([`${$.plugin.root}/target/release/otto`, ...args], { stdin }).catch(() => undefined)

  return run?.exitCode === 0 ? run.stdout.split('\n').filter(Boolean) : []
}

async function play($: EngineInterface, live: Live, card: Omit<Proof, 'verdict' | 'still'>) {
  stop(live)
  const args = ['card', String(card.changed), String(card.unverified.length), ...card.checks.map(c => c.outcome)]
  const [verdict = 'unsure', ...frames] = await rust($, args)
  live.frames = frames
  // The last picture is kept with the card: a reload forgets `live`.
  const found: Proof = { ...card, verdict: verdict as Verdict, still: frames[FRAMES - 1] ?? '' }
  if (live.animate && live.frames.length > 1) {
    live.frame = 0
    live.timer = $.clock.every(FRAME_MS, () => {
      // The entrance plays once, then the rest goes round until the card is dismissed.
      live.frame = live.frame + 1 < live.frames.length ? live.frame + 1 : FRAMES
      const art = live.frames[live.frame]
      if (live.site !== undefined && art !== undefined) void $.ui.blit({ requestId: live.site, key: KEY, cells: art })
    })
  }
  await update($, proof, () => found)
}

// Edits made by a shell command are seen too, by what git says changed since the prompt.
async function sweep($: EngineInterface, live: Live) {
  const top = await $.process.run(['git', 'rev-parse', '--show-toplevel'])
  if (top.exitCode !== 0) return
  const root = top.stdout.trim()
  const status = await $.process.run(['git', '-C', root, 'status', '--porcelain', '-z', '-uall', '--no-renames'])
  for (const entry of status.stdout.split('\0').filter(Boolean).slice(0, 500)) {
    const path = `${root}/${entry.slice(3)}`
    const at = await $.fs.stat(path).then(s => s.mtimeMs, () => undefined)
    // Already checked, or from before this turn.
    if (at !== undefined && at >= live.turnAt && at >= live.passedAt) live.changed.set(path, at)
  }
}

// Anything chained on, even `echo $?`, hides the exit code.
const ALONE = 'as a command on its own, with no pipes and nothing chained after it'

/** One short prompt, sent only when the button is pressed. */
function askFor({ checks, unverified }: Proof): string {
  const broke = checks.filter(c => c.outcome === 'fail').map(c => `${c.command}${c.why ? ` (${c.why})` : ''}`)
  if (broke.length > 0) return `Fix this failing check, then rerun it ${ALONE}: ${broke.join('; ')}. Reply briefly.`
  const what = unverified.length > 0 ? ` covering ${unverified.slice(0, 8).join(', ')}` : ''

  return `Run the tests or build${what} ${ALONE}. Reply briefly.`
}

export const register: Register = (on, options) => {
  const live: Live = { animate: options.animate !== false, frame: FRAMES - 1, frames: [], turnAt: 0, passedAt: 0, changed: new Map(), checks: new Map() }
  const { changed, checks } = live

  on('session.start', async ($, e, next) => {
    live.turnAt = await $.clock.now()
    await $.command.register({ name: 'otto', description: 'Replay the last proof card' })
    // An installed copy has no binary. Not awaited, so the session starts at once; a no-op when built.
    void $.process.run(['cargo', 'build', '--release'], { cwd: $.plugin.root, timeoutMs: 120_000 }).catch(() => undefined)

    return next(e)
  })

  on('command.run', { command: 'otto' }, async $ => {
    const last = await read($, proof)
    if (last === null) return { text: 'No proof card yet.' }
    await play($, live, last)

    return { text: 'Replaying the proof card.' }
  })

  on('prompt.submit', async ($, e, next) => {
    if (!e.command && !e.text.includes('<task-id>')) {
      stop(live)
      live.turnAt = await $.clock.now()
      checks.clear()
      await update($, proof, () => null)
    }

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    // A check only speaks for what was on disk when it started.
    const startedAt = e.tool === 'Bash' ? await $.clock.now() : 0
    const out = await next(e)
    if (out.deny !== undefined) return out
    if (e.tool === 'Edit' || e.tool === 'Write' || e.tool === 'NotebookEdit') {
      const path = e.tool === 'NotebookEdit' ? e.notebook_path : e.file_path
      if (out.isError !== true) changed.set(path, await $.clock.now())
    } else if (e.tool === 'Bash') {
      const background = (out.result as { backgroundTaskId?: string } | undefined)?.backgroundTaskId
      const args = ['check', out.isError === true ? '1' : '0', background !== undefined ? '1' : '0']
      const [outcome = 'none', why] = await rust($, args, `${e.command}\0${out.text ?? ''}`)
      if (outcome === 'none') return out
      checks.delete(e.command)
      checks.set(e.command, { command: e.command, outcome: outcome as Outcome, why })
      if (outcome === 'pass') {
        live.passedAt = Math.max(live.passedAt, startedAt)
        for (const [path, at] of changed) if (at < startedAt) changed.delete(path)
      }
    }

    return out
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      await sweep($, live).catch(() => {})
      const ran = [...checks.values()]
      if (ran.length > 0 || changed.size > 0) {
        const unverified = [...changed.keys()].map(p => p.slice(p.lastIndexOf('/') + 1))
        await play($, live, { checks: ran, unverified, changed: unverified.length || 3 })
      }
    }

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const found = await read($, proof)
    if (e.props.hasSurvey || found === null) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const { verdict, unverified } = found
    const more = unverified.length - SHOWN
    let art = null
    if (e.surface === 'terminal' && e.props.bodyColumns >= WIDTH + 4 && found.still !== '') {
      const { Raster } = $.ui.resolve(e)
      live.site = e.requestId
      art = <Raster key={KEY} columns={WIDTH} rows={ROWS} cells={live.frames[live.frame] ?? found.still} />
    }

    return (
      <Box borderStyle="round" borderColor={COLOR[verdict]} paddingX={1} gap={2} flexDirection={e.props.bodyColumns >= 100 ? 'row' : 'column'}>
        {art}
        <Box flexDirection="column" flexShrink={1}>
          <Text bold color={COLOR[verdict]}>Otto: {HEAD[verdict]}</Text>
          {found.checks.slice(-SHOWN).map(c => (
            <Box flexDirection="column">
              <Text wrap="truncate-end">
                {c.command.replace(/\s+/g, ' ').slice(0, 40)}: {SAYS[c.outcome]}
              </Text>
              {c.why && (
                <Text dimColor wrap="truncate-end">
                  {c.why}
                </Text>
              )}
            </Box>
          ))}
          {found.still === '' && <Text>Build it: cargo build --release in {$.plugin.root}</Text>}
          {found.checks.length === 0 && <Text>No test, build or lint ran.</Text>}
          {unverified.length > 0 && (
            <Text wrap="truncate-end">
              Changed, not checked since: {unverified.slice(0, SHOWN).join(', ')}
              {more > 0 ? ` (+${more} more)` : ''}
            </Text>
          )}
          {verdict !== 'pass' && (
            <Button
              key="act"
              label={verdict === 'fail' ? 'Fix it' : 'Verify'}
              onPress={async () => {
                // A mod's own prompt skips its `prompt.submit` hook, so start the new turn here.
                stop(live)
                live.turnAt = await $.clock.now()
                checks.clear()
                await update($, proof, () => null)
                await $.prompt.submit({ text: askFor(found), wait: false })
              }}
            />
          )}
          <Button
            key="dismiss"
            label="Dismiss"
            onPress={() => {
              stop(live)
              return update($, proof, () => null)
            }}
          />
        </Box>
      </Box>
    )
  })
}
