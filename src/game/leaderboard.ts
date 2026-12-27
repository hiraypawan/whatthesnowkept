// Daily leaderboard with a local (offline) board and an optional remote adapter.
// RUN deploys can plug a remote adapter in by setting:
//   window.__WTSK_LEADERBOARD__ = { submit(day, variant, time), top(day, variant) }
// Until then the board is local-only, which also covers the offline fallback case.

export interface BoardRow {
  time: number
  day: number
  mine?: boolean
}

const MAX_ROWS = 5

function key(day: number, variantId: string): string {
  return `wtsk:board:${day}:${variantId}`
}

interface Adapter {
  submit?: (day: number, variantId: string, time: number) => Promise<void> | void
  top?: (day: number, variantId: string) => Promise<BoardRow[]> | BoardRow[]
}

function adapter(): Adapter | null {
  try {
    const a = (globalThis as unknown as { __WTSK_LEADERBOARD__?: Adapter }).__WTSK_LEADERBOARD__
    return a && typeof a === 'object' ? a : null
  } catch {
    return null
  }
}

function readLocal(day: number, variantId: string): BoardRow[] {
  try {
    const raw = localStorage.getItem(key(day, variantId))
    if (!raw) return []
    const rows = JSON.parse(raw) as BoardRow[]
    if (!Array.isArray(rows)) return []
    return rows.filter((r) => typeof r?.time === 'number' && r.time > 0)
  } catch {
    return []
  }
}

function writeLocal(day: number, variantId: string, rows: BoardRow[]): void {
  try {
    localStorage.setItem(key(day, variantId), JSON.stringify(rows.slice(0, MAX_ROWS)))
  } catch {
    /* noop */
  }
}

export function getBoard(day: number, variantId: string): BoardRow[] {
  return readLocal(day, variantId)
    .map((r) => ({ ...r, mine: false }))
    .sort((a, b) => a.time - b.time)
    .slice(0, MAX_ROWS)
}

export function submitRun(day: number, variantId: string, time: number): { rows: BoardRow[]; rank: number } {
  const rows = readLocal(day, variantId)
  rows.push({ time, day })
  rows.sort((a, b) => a.time - b.time)
  const trimmed = rows.slice(0, MAX_ROWS)
  writeLocal(day, variantId, trimmed)

  const rank = rows.findIndex((r) => r.time === time) + 1
  const out: BoardRow[] = trimmed.map((r, i) => ({
    ...r,
    mine: r.time === time && i === rank - 1,
  }))

  const a = adapter()
  if (a?.submit) {
    try {
      void Promise.resolve(a.submit(day, variantId, time)).catch(() => {})
    } catch {
      /* noop */
    }
  }
  return { rows: out, rank }
}
