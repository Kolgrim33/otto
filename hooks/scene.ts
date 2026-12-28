import type { Verdict } from '../types'

export const [WIDTH, ROWS] = [40, 7]
const HEIGHT = ROWS * 2
/** How long it takes, in frames. The last one is where it stays. */
export const FRAMES = 52
const STAMPS = 34

const DEFAULT = 0x01000000
const BODY = 0x9b6fd4
const SHADE = 0x7449b0
const SHINE = 0xc9a8ef
const INK = 0x1c1230
const WHITE = 0xf4f1ea
const LINE = 0x9a9a9a
const GOLD = 0xe8b84a
const GLASS = 0xa8dcf0
export const TINT: Record<Verdict, number> = { pass: 0x4caf6a, fail: 0xd9534f, unsure: 0xe8a33a }

const MARK: Record<Verdict, readonly string[]> = {
  pass: ['.......', '......#', '.....##', '#...##.', '##.##..', '.###...', '..#....'],
  fail: ['##...##', '###.###', '.#####.', '..###..', '.#####.', '###.###', '##...##'],
  unsure: ['.#####.', '##...##', '....##.', '...##..', '...##..', '.......', '...##..'],
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v))
/** 0 before `from`, 1 after `to`, and smooth between. */
const ease = (t: number, from: number, to: number): number => {
  const u = clamp((t - from) / (to - from))

  return u * u * (3 - 2 * u)
}

/** The pixels of frame `t`, two to a terminal cell from top to bottom. */
export function pixels(t: number, verdict: Verdict, files: number): number[] {
  const px: number[] = new Array(WIDTH * HEIGHT).fill(DEFAULT)
  const r = (x: number, y: number, w: number, h: number, color: number): void => {
    for (let j = Math.round(y); j < Math.round(y) + h; j++)
      for (let i = Math.round(x); i < Math.round(x) + w; i++) if (i >= 0 && i < WIDTH && j >= 0 && j < HEIGHT) px[j * WIDTH + i] = color
  }
  const isStamped = t >= STAMPS
  const sheets = Math.max(1, Math.min(3, files))

  // The floor, and the changed files standing on it.
  r(0, 13, WIDTH, 1, 0x55555f)
  for (let i = 0; i < sheets; i++) {
    const x = 11 + i * 6
    const isRead = t >= 12 + i * 7
    r(x, 6, 4, 7, isStamped ? TINT[verdict] : WHITE)
    r(x + 3, 6, 1, 1, DEFAULT)
    for (let line = 0; line < 3; line++) r(x + 1, 8 + line * 2, 2, 1, isStamped ? WHITE : isRead ? BODY : LINE)
  }

  // The octopus swims in, goes along the files, then steps back to see what it found.
  const walk = ease(t, 0, 10) * 11 + ease(t, 10, STAMPS - 6) * (sheets - 1) * 6 - ease(t, STAMPS - 6, STAMPS) * (sheets - 1) * 6
  const after = t - STAMPS - 4
  const isDone = after >= 0
  const hop = verdict === 'pass' && isDone && after < 12 ? Math.abs(Math.sin((after / 6) * Math.PI)) * 2 : 0
  const shake = verdict === 'fail' && isDone && after < 10 ? (after % 2 === 0 ? 1 : -1) : 0
  const isSad = verdict === 'fail' && isDone
  const cx = Math.round(-6 + walk + shake)
  const top = Math.round(3 - hop + (isSad ? 2 : 0))
  // A round head.
  r(cx - 2, top, 5, 1, BODY)
  r(cx - 3, top + 1, 7, 1, BODY)
  r(cx - 4, top + 2, 9, 4, BODY)
  r(cx - 3, top + 6, 7, 1, SHADE)
  r(cx - 2, top + 1, 1, 1, SHINE)
  const isShut = t % 23 === 21 || (verdict === 'pass' && isDone)
  for (const ex of [-3, 1]) {
    if (isShut) r(cx + ex, top + 4, 3, 1, INK)
    else {
      r(cx + ex, top + 3, 3, 2, WHITE)
      r(cx + ex + 1, top + (isSad ? 4 : 3), 1, verdict === 'unsure' && isDone && ex > 0 ? 2 : 1, INK)
    }
  }
  // Four arms, rippling one after another while it moves and resting when it has finished.
  const isStill = t >= FRAMES - 1 || isSad
  for (let arm = 0; arm < 4; arm++) {
    const side = arm < 2 ? -1 : 1
    const from = cx + [-3, -1, 1, 3][arm]!
    const wave = isStill ? 0 : Math.round(Math.sin(t / 1.5 + arm * 1.7))
    r(from, top + 7, 1, 2, BODY)
    r(from + wave, top + 9, 1, 1, BODY)
    r(from + wave + side, isSad ? top + 9 : top + 9 - (wave > 0 ? 1 : 0), 1, 1, SHADE)
  }
  // Both outer arms go up on a pass.
  if (verdict === 'pass' && isDone)
    for (const side of [-1, 1]) {
      r(cx + side * 5, top + 3, 1, 3, BODY)
      r(cx + side * 6, top + 2, 1, 1, SHADE)
    }

  // A magnifying glass in one arm, out while it reads.
  if (t >= 10 && t < STAMPS - 6) {
    const gx = cx + 7
    const gy = top + 1 + Math.round(Math.sin(t / 1.6))
    r(cx + 5, gy + 3, 2, 1, BODY)
    r(gx, gy - 1, 3, 1, GOLD)
    r(gx - 1, gy, 1, 3, GOLD)
    r(gx + 3, gy, 1, 3, GOLD)
    r(gx, gy + 3, 3, 1, GOLD)
    r(gx, gy, 3, 3, GLASS)
    r(gx, gy, 1, 1, WHITE)
  }

  // The stamp comes down hard, throws dust, and leaves its mark.
  if (t >= STAMPS - 4) {
    const fall = ease(t, STAMPS - 4, STAMPS)
    const top = Math.round(-9 + fall * 11)
    MARK[verdict].forEach((row, j) => [...row].forEach((c, i) => c === '#' && r(31 + i, top + j, 1, 1, isStamped ? TINT[verdict] : LINE)))
    const u = t - STAMPS
    if (u >= 0 && u < 6) for (const side of [-1, 1]) r(34 + side * (4 + u), 12 - Math.floor(u / 2), 1, 1, LINE)
  }
  if (verdict === 'pass' && after >= 0 && t < FRAMES - 1)
    [[9, 1], [28, 3], [18, 2], [38, 0]].forEach(([sx = 0, sy = 0], i) => {
      if ((after + i * 2) % 6 > 2) return
      r(sx, sy, 1, 1, WHITE)
      r(sx - 1, sy, 1, 1, GOLD)
      r(sx + 1, sy, 1, 1, GOLD)
      r(sx, sy - 1, 1, 1, GOLD)
      r(sx, sy + 1, 1, 1, GOLD)
    })

  return px
}

/** The pixels as a Raster takes them: a half block to a cell. */
export function cells(px: readonly number[]): string {
  const words = new Uint32Array(WIDTH * ROWS * 3)
  for (let row = 0; row < ROWS; row++)
    for (let x = 0; x < WIDTH; x++) {
      const top = px[row * 2 * WIDTH + x] ?? DEFAULT
      const low = px[(row * 2 + 1) * WIDTH + x] ?? DEFAULT
      const cell = top === DEFAULT ? (low === DEFAULT ? [0x20, DEFAULT, DEFAULT] : [0x2584, low, DEFAULT]) : [0x2580, top, low]
      words.set(cell, (row * WIDTH + x) * 3)
    }

  return new Uint8Array(words.buffer).toBase64()
}
