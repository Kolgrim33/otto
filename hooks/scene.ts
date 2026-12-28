import type { Verdict } from '../types'

export const [WIDTH, ROWS] = [40, 7]
const HEIGHT = ROWS * 2
/** How long it takes, in frames. The last one is where it stays. */
export const FRAMES = 52
const STAMPS = 34

const DEFAULT = 0x01000000
const BODY = 0xd97757
const SHADE = 0xb85c3e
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

  // The spark rolls in, goes along the files, then steps back to see what it found.
  const walk = ease(t, 0, 10) * 11 + ease(t, 10, STAMPS - 6) * (sheets - 1) * 6 - ease(t, STAMPS - 6, STAMPS) * (sheets - 1) * 6
  const after = t - STAMPS - 4
  const hop = verdict === 'pass' && after >= 0 && after < 12 ? Math.abs(Math.sin((after / 6) * Math.PI)) * 2 : 0
  const shake = verdict === 'fail' && after >= 0 && after < 10 ? (after % 2 === 0 ? 1 : -1) : 0
  const cx = Math.round(-6 + walk + shake)
  const cy = Math.round(7 - hop + (verdict === 'fail' && after >= 0 ? 1 : 0))
  // It turns as far as it rolls, spins for joy on a pass, and rocks while it is unsure.
  const spin =
    walk / 4 +
    (verdict === 'pass' ? ease(after, 0, 12) * Math.PI : 0) +
    (verdict === 'unsure' && after >= 0 && after < 12 ? Math.sin((after / 6) * Math.PI) * 0.35 : 0)
  // It breathes as it reads, and draws itself in when something failed.
  const reach = verdict === 'fail' && after >= 0 ? 4 : t >= 10 && t < STAMPS - 6 && Math.floor(t / 3) % 2 ? 4 : 5
  for (let ray = 0; ray < 8; ray++) {
    const angle = spin + (ray * Math.PI) / 4
    const long = ray % 2 === 0 ? reach : reach - 1
    for (let d = 1; d <= long; d += 0.5) r(cx + Math.cos(angle) * d, cy + Math.sin(angle) * d, 1, 1, d > long - 1 ? SHADE : BODY)
  }
  r(cx - 1, cy - 1, 3, 3, BODY)

  // A magnifying glass, out while it reads.
  if (t >= 10 && t < STAMPS - 6) {
    const gx = cx + 7
    const gy = cy - 2 + Math.round(Math.sin(t / 1.6))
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
