import type { Analysis, Lift } from './analysis.ts'

/** What is kept of a lift. The video itself is never stored. */
export type SavedLift = Analysis & { lift: Lift; savedAt: string; weight: number | null }

const KEY = 'technique-lifts'
const MOST = 200

export function savedLifts(): SavedLift[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function lastLift(lift: Lift): SavedLift | null {
  return savedLifts().findLast((saved) => saved.lift === lift) ?? null
}

/** Throws when the browser has no room or doesn't allow storage. */
export function saveLift(saved: SavedLift) {
  localStorage.setItem(KEY, JSON.stringify([...savedLifts(), saved].slice(-MOST)))
}
