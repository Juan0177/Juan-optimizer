import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { GcsimExpr, GcsimStmt } from './gcsimScript'
import type { ParsedRotation } from './parse'
import { simulateRotation } from './simulate'

/** gcsim's name for Archaic Petra's window */
const WINDOW = 'archaic-4pc'
/** An Archaic Petra wearer's window has run down enough for another shard, as gcsim asks it */
export const shardDue = (name: string) => `.${name}.mods.${WINDOW} < 360`

const asksShardDue = (e: GcsimExpr | undefined): boolean =>
  e?.kind === 'binary'
    ? asksShardDue(e.left) || asksShardDue(e.right)
    : e?.kind === 'field' && e.path.at(-1) === WINDOW

/**
 * A script without the shards the export has Archaic Petra's wearer pick up (`shardDue`), which the
 * simulator does by itself; any other script as it is
 */
export function withoutShardPickups(script: readonly GcsimStmt[]): GcsimStmt[] {
  let found = false
  const each = (
    body: readonly GcsimStmt[],
    keep: (s: GcsimStmt) => boolean
  ): GcsimStmt[] =>
    body.filter(keep).map((s) =>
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
  return found
    ? each(
        rest,
        (s) =>
          !(
            s.kind === 'expr' &&
            s.expr.kind === 'call' &&
            s.expr.name === 'pick_up_crystallize'
          )
      )
    : [...script]
}

/**
 * The written actions after which an Archaic Petra wearer (`petra`) waits for a Crystallize shard
 * about to land, by their place in the first rotation and in the rotation: gcsim can't ask for a
 * shard that has not landed.
 */
export function shardWaits(
  rotation: ParsedRotation,
  members: readonly CharacterKey[],
  petra: readonly CharacterKey[],
  constellations: Partial<Record<CharacterKey, number>>
) {
  const opener = new Set<number>()
  const loop = new Set<number>()
  if (!petra.length) return { opener, loop }
  const { actions } = simulateRotation({
    rotation,
    members: [...members],
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    constellations,
    gear: Object.fromEntries(
      petra.map((k) => [k, { sets: { ArchaicPetra: 4 } }])
    ),
    repeats: 4,
    keep: 'all',
  })
  actions.forEach((dash, i) => {
    const last = actions[i - 1]
    if (!dash.shardDash || !last || last.start + last.frames >= dash.start)
      return
    if (last.index !== undefined) loop.add(last.index)
    if (last.openerIndex !== undefined) opener.add(last.openerIndex)
  })
  return { opener, loop }
}
