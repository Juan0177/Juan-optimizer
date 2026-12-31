import type { GcsimExpr, GcsimStmt } from './gcsimScript'
import type { SimulationResult } from './simulationTypes'

/** gcsim's name for Archaic Petra's window */
const WINDOW = 'archaic-4pc'
/** An Archaic Petra wearer's window has run down enough for another shard, as gcsim asks it */
export const shardDue = (name: string) => `.${name}.mods.${WINDOW} < 360`

const asksShardDue = (e: GcsimExpr | undefined): boolean =>
  e?.kind === 'binary'
    ? asksShardDue(e.left) || asksShardDue(e.right)
    : e?.kind === 'field' && e.path.at(-1) === WINDOW

const picksUp = (s: GcsimStmt | undefined) =>
  s?.kind === 'expr' &&
  s.expr.kind === 'call' &&
  s.expr.name === 'pick_up_crystallize'

/** "dash; if .gadgets.crystallizeshard.all { pick_up_crystallize(…); }": what any dash does here */
const isDashPickup = (s: GcsimStmt, before: GcsimStmt | undefined) =>
  s.kind === 'if' &&
  s.cond.kind === 'field' &&
  s.cond.path.join('.') === 'gadgets.crystallizeshard.all' &&
  s.body.length === 1 &&
  picksUp(s.body[0]) &&
  !s.otherwise.length &&
  before?.kind === 'action' &&
  before.actions.at(-1)?.verb === 'dash'

/**
 * A script without the shards the export has the party pick up on a dash, or Archaic Petra's wearer
 * dash to (`shardDue`), which the simulator does by itself; any other script as it is
 */
export function withoutShardPickups(script: readonly GcsimStmt[]): GcsimStmt[] {
  let found = false
  const each = (
    body: readonly GcsimStmt[],
    keep: (s: GcsimStmt) => boolean
  ): GcsimStmt[] =>
    body
      .filter((s, i) => !isDashPickup(s, body[i - 1]) && keep(s))
      .map((s) =>
        s.kind === 'if'
          ? {
              ...s,
              body: each(s.body, keep),
              otherwise: each(s.otherwise, keep),
            }
          : s.kind === 'while'
            ? { ...s, body: each(s.body, keep) }
            : s
      )
  const rest = each(script, (s) => {
    const own = (s.kind === 'if' || s.kind === 'for') && asksShardDue(s.cond)
    found ||= own
    return !own
  })
  return found ? each(rest, (s) => !picksUp(s)) : rest
}

/**
 * The written actions after which an Archaic Petra wearer waits for a Crystallize shard about to
 * land, by their place in the first rotation and in the rotation: gcsim can't ask for a shard that
 * has not landed.
 */
export function shardWaits(actions: SimulationResult['actions']) {
  const opener = new Set<number>()
  const loop = new Set<number>()
  actions.forEach((dash, i) => {
    const last = actions[i - 1]
    if (!dash.shardDash || !last || last.start + last.frames >= dash.start)
      return
    if (last.index !== undefined) loop.add(last.index)
    if (last.openerIndex !== undefined) opener.add(last.openerIndex)
  })
  return { opener, loop }
}
