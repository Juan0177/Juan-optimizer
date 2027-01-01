import type { FirstOf } from './names'

/** A day of the calendar (UTC) */
export const dayOf = (now = Date.now()) =>
  new Date(now).toISOString().slice(0, 10)

/** The week (from Monday) a day is in */
const weekOf = (day: string) =>
  Math.floor((Date.parse(day) / (24 * 60 * 60 * 1000) + 3) / 7)

/** What a visit on `today` is the first one of; `last`: the day of the one before */
export function firstsOf(last: string | undefined, today: string): FirstOf[] {
  const firsts: FirstOf[] = []
  if (last !== today) firsts.push('day')
  if (!last || weekOf(last) !== weekOf(today)) firsts.push('week')
  if (last?.slice(0, 7) !== today.slice(0, 7)) firsts.push('month')
  if (!last) firsts.push('ever')
  return firsts
}
