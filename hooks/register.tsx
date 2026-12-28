import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Check, Proof } from '../types'
import { isCheck, outcomeOf, verdictOf } from './proof'
import { cells, FRAMES, pixels, ROWS, WIDTH } from './scene'

const proof = atom({ plugin: 'proof-card', key: 'proof' } as const, null)

const KEY = 'inspector'
const FRAME_MS = 80
const SHOWN = 4
const HEAD = { pass: 'Verified', fail: 'A check failed', unsure: 'Not proven' } as const
const COLOR = { pass: 'success', fail: 'error', unsure: 'warning' } as const
const SAYS = { pass: 'passed', fail: 'FAILED', unclear: 'unclear: exit code hidden by a pipe or ;', running: 'still running' } as const

type Live = {
  animate: boolean
  frame: number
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

async function play($: EngineInterface, live: Live, found: Proof) {
  stop(live)
  if (live.animate) {
    live.frame = 0
    live.timer = $.clock.every(FRAME_MS, () => {
      live.frame += 1
      if (live.site !== undefined) void $.ui.blit({ requestId: live.site, key: KEY, cells: cells(pixels(live.frame, found.verdict, found.changed)) })
      if (live.frame >= FRAMES - 1) stop(live)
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
    if (at !== undefined && at >= live.turnAt && at > live.passedAt) live.changed.set(path, at)
  }
}

export const register: Register = (on, options) => {
  const live: Live = { animate: options.animate !== false, frame: FRAMES - 1, turnAt: 0, passedAt: 0, changed: new Map(), checks: new Map() }
  const { changed, checks } = live

  on('session.start', async ($, e, next) => {
    live.turnAt = await $.clock.now()
    await $.command.register({ name: 'proof', description: 'Replay the last proof card' })

    return next(e)
  })

  on('command.run', { command: 'proof' }, async $ => {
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
    const out = await next(e)
    if (out.deny !== undefined) return out
    if (e.tool === 'Edit' || e.tool === 'Write' || e.tool === 'NotebookEdit') {
      const path = e.tool === 'NotebookEdit' ? e.notebook_path : e.file_path
      if (out.isError !== true) changed.set(path, await $.clock.now())
    } else if (e.tool === 'Bash' && isCheck(e.command)) {
      const background = (out.result as { backgroundTaskId?: string } | undefined)?.backgroundTaskId
      const outcome = outcomeOf(e.command, out.isError === true, out.text ?? '', background !== undefined)
      checks.delete(e.command)
      checks.set(e.command, { command: e.command, outcome })
      if (outcome === 'pass') {
        // shortcut: a file edited while the check ran counts as checked; compare with its start if that bites.
        live.passedAt = await $.clock.now()
        changed.clear()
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
        await play($, live, { verdict: verdictOf(ran, unverified.length), checks: ran, unverified, changed: unverified.length || 3 })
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
    if (e.surface === 'terminal' && e.props.bodyColumns >= WIDTH + 4) {
      const { Raster } = $.ui.resolve(e)
      live.site = e.requestId
      art = <Raster key={KEY} columns={WIDTH} rows={ROWS} cells={cells(pixels(live.frame, verdict, found.changed))} />
    }

    return (
      <Box borderStyle="round" borderColor={COLOR[verdict]} paddingX={1} gap={2} flexDirection={e.props.bodyColumns >= 90 ? 'row' : 'column'}>
        {art}
        <Box flexDirection="column" flexShrink={1}>
          <Text bold color={COLOR[verdict]}>{HEAD[verdict]}</Text>
          {found.checks.slice(-SHOWN).map(c => (
            <Text wrap="truncate-end">
              {c.command.replace(/\s+/g, ' ').slice(0, 40)}: {SAYS[c.outcome]}
            </Text>
          ))}
          {found.checks.length === 0 && <Text>No test, build or lint ran.</Text>}
          {unverified.length > 0 && (
            <Text wrap="truncate-end">
              Changed, not checked since: {unverified.slice(0, SHOWN).join(', ')}
              {more > 0 ? ` (+${more} more)` : ''}
            </Text>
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
