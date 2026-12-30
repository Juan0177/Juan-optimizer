import type { GcsimExpr, GcsimStmt } from './gcsimScript'

/**
 * gcsim's "Q?1" before its "if .x.burst.ready": the loop's head that waits (`most` frames) while
 * the Skill or Burst (`ability`: ".x.burst") can still be ready in time
 */
export const waitLoop = (ability: string, most: number) =>
  `let i = 0; i < ${most} && !${ability}.ready && ${ability}.cd <= ${most} - i; i = i + 1`

const both = (e: GcsimExpr | undefined): GcsimExpr[] =>
  e?.kind === 'binary' && e.op === '&&'
    ? [...both(e.left), ...both(e.right)]
    : e
      ? [e]
      : []
const fieldOf = (e: GcsimExpr | undefined) =>
  e?.kind === 'field' ? e.path.join('.') : undefined

/** What a `waitLoop` waits for ("x.burst.ready") and for how many frames */
function waitedFor(s: GcsimStmt) {
  if (s.kind !== 'for') return undefined
  const [bound, asks, inTime, ...more] = both(s.cond)
  const ready = asks?.kind === 'unary' ? fieldOf(asks.arg) : undefined
  return !more.length &&
    bound?.kind === 'binary' &&
    bound.right.kind === 'number' &&
    ready?.endsWith('.ready') &&
    inTime?.kind === 'binary' &&
    fieldOf(inTime.left) === ready.replace(/ready$/, 'cd')
    ? { ready, frames: bound.right.value }
    : undefined
}

/** A script with each `waitLoop` read as how long the check after it waits; others as they are */
export function withPatience(script: readonly GcsimStmt[]): GcsimStmt[] {
  const read: GcsimStmt[] = []
  for (const [i, s] of script.entries()) {
    const own = waitedFor(s)
    const next = script[i + 1]
    if (own && next?.kind === 'if' && fieldOf(next.cond) === own.ready) continue
    const before = script[i - 1] && waitedFor(script[i - 1])
    if (s.kind === 'if')
      read.push({
        ...s,
        body: withPatience(s.body),
        otherwise: withPatience(s.otherwise),
        ...(before?.ready === fieldOf(s.cond) &&
          before && { patience: before.frames }),
      })
    else
      read.push(s.kind === 'while' ? { ...s, body: withPatience(s.body) } : s)
  }
  return read
}
