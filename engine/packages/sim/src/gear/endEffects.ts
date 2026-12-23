import { SHIELDED } from './constants'
import type { GearState } from './gearState'
import { nighttimeEnd } from './nighttimeWhispers'

/** The run ends at `t` */
export function endEffects(g: GearState, t: number) {
  g.weapons.end(t)
  for (const k of g.members)
    for (const [item, path, value, set] of SHIELDED) {
      const how = g.triedGear(k, item, set)
      if (!how) continue
      const offOnly = how === 'unheld'
      const spans = g.protectedSpans(k, t)
      if (item !== 'BeaconOfTheReedSea') {
        for (const [from, to] of spans)
          g.window(k, [item, path], value, from, to, offOnly)
        continue
      }
      // (Beacon of the Reed Sea: while not protected)
      let from = 0
      for (const [start, to] of spans) {
        if (start > from) g.window(k, [item, path], value, from, start, offOnly)
        from = to
      }
      if (t > from) g.window(k, [item, path], value, from, t, offOnly)
    }
  nighttimeEnd(g, t)
  g.shields.length = 0
  for (const [k, s] of g.sparks) {
    g.settleSparks(k, t)
    if (s.n) g.window(k, s.path, 'on', s.since, t)
  }
  g.sparks.clear()
  for (const s of g.stacks.values())
    g.window(s.owner, s.path, `${s.count}`, s.start, Math.min(t, s.end))
  g.stacks.clear()
  for (const { owner, path, cap, list } of g.intervals.values()) {
    const edges = list
      .filter(([start]) => start < t)
      .flatMap(([start, end]): [number, number][] => [
        [start, 1],
        [Math.min(end, t), -1],
      ])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    let count = 0
    let from = 0
    for (const [at, change] of edges) {
      if (count > 0 && at > from)
        g.window(owner, path, `${Math.min(cap, count)}`, from, at)
      count += change
      from = at
    }
  }
  g.intervals.clear()
  for (const [k, since] of g.aubadeOff)
    g.window(k, ['AubadeOfMorningstarAndMoon', 'set4'], 'on', since, t)
  g.aubadeOff.clear()
  for (const [k, s] of g.jadeStates) {
    if (
      s.activeSince === undefined &&
      s.offSince !== undefined &&
      t >= s.offSince + 300
    )
      s.activeSince = s.offSince + 300
    g.closeJade(
      k,
      s,
      s.onSince === undefined ? t : Math.min(t, s.onSince + 600)
    )
  }
  g.jadeStates.clear()
  for (const [k, since] of g.offSince)
    g.window(k, ['GoldenTroupe', 'set4'], 'on', since, t)
  g.offSince.clear()
}
