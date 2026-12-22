import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimSnapshots } from './simSnapshots'
import type { SimLive, SimTimeline } from './simTimeline'
import type { SimulationRequest } from './simulate'
import type { BondChange, HpChange, SimContext, SimHit } from './types'

/**
 * The members' HP and Bond of Life as the rotation plays: the kits' context for them, heals from
 * heal hits, and the markers and hooks every change sends
 */
export function createSimHealth({
  live,
  kits,
  members,
  states,
  calculateAt,
  ctxAt,
  setResource,
}: {
  live: SimLive
  kits: NonNullable<SimulationRequest['kits']>
  members: SimulationRequest['members']
  states: Map<CharacterKey, unknown>
  calculateAt: SimSnapshots['calculateAt']
  ctxAt: (t: number, actor: CharacterKey) => SimContext
  setResource: SimTimeline['setResource']
}) {
  /** The members on the timeline's HP and Bond of Life rows: from their first change (and the start) */
  const shown = new Set<string>()
  const show = (
    t: number,
    member: CharacterKey,
    meter: typeof HP_METER | typeof BOND_METER,
    before: number,
    after: number
  ) => {
    const key = `${member}|${meter.name}`
    if (!shown.has(key)) {
      shown.add(key)
      setResource(0, member, meter.name, percent(before), meter.display(before))
    }
    setResource(t, member, meter.name, percent(after), meter.display(after))
  }
  const hpChanged = (t: number, change: HpChange) => {
    if (change.amount > 1e-9)
      show(t, change.characterKey, HP_METER, change.before, change.after)
    if (change.amount > 1e-9)
      ctxAt(t, change.characterKey).hit(0, {
        path: ['_marker', 'hpChange', change.kind],
        tag: 'other',
        element: 'physical',
        label: change.kind === 'drain' ? 'Tracked HP drain' : 'Tracked HP heal',
        hpChange: change,
      })
    // (every heal a member receives, even one that restores nothing: what healers' gear counts)
    if (change.kind === 'heal')
      ctxAt(t, change.characterKey).hit(0, {
        path: ['_marker', 'healed'],
        tag: 'other',
        element: 'physical',
        label: 'Healed',
        hpChange: change,
      })
    for (const member of members)
      kits[member]?.onHpChange?.(ctxAt(t, member), states.get(member), change)
  }
  const bondChanged = (
    t: number,
    characterKey: CharacterKey,
    source: CharacterKey,
    {
      before,
      after,
      cleared,
    }: { before: number; after: number; cleared: number }
  ) => {
    if (Math.abs(after - before) <= 1e-9) return
    show(t, characterKey, BOND_METER, before, after)
    const kind = after > before ? 'gain' : 'loss'
    const change: BondChange = {
      kind,
      characterKey,
      source,
      before,
      after,
      cleared,
    }
    ctxAt(t, characterKey).hit(0, {
      path: ['_marker', 'bondOfLife', after <= 1e-9 ? 'clear' : kind],
      tag: 'other',
      element: 'physical',
      label: kind === 'gain' ? 'Bond of Life gained' : 'Bond of Life lost',
      bondChange: change,
    })
    for (const member of members)
      kits[member]?.onBondChange?.(ctxAt(t, member), states.get(member), change)
  }
  /** A heal of `amount` (bonuses included) after the target's kit had its say */
  const applyHeal = (
    t: number,
    source: CharacterKey,
    target: CharacterKey,
    amount: number,
    party: boolean,
    label?: string
  ) => {
    if (!live.health || !live.healthTracked) return
    live.healthFrame = t
    const asked =
      kits[target]?.onBeforeHeal?.(ctxAt(t, target), states.get(target), {
        characterKey: target,
        source,
        amount,
        label,
      }) ?? amount
    const allowed = Number.isFinite(asked) ? Math.max(0, asked) : 0
    const bondBefore = live.health.bondRatio(target)
    const result = live.health.heal(target, allowed)
    if (result.bondAbsorbed > 0)
      bondChanged(t, target, source, {
        before: bondBefore,
        after: live.health.bondRatio(target),
        cleared: live.health.bondClearedOf(target),
      })
    hpChanged(t, {
      ...result,
      blocked: Math.max(0, amount - allowed),
      source,
      characterKey: target,
      kind: 'heal',
      party,
    })
  }
  const healAt = (
    t: number,
    source: CharacterKey,
    target: CharacterKey,
    raw: number,
    party: boolean,
    label?: string
  ) => {
    if (!live.healthTracked) return
    const outgoing = calculateAt(t, source, ['total', 'heal_']) ?? 0
    const incoming = calculateAt(t, target, ['total', 'incHeal_']) ?? 0
    applyHeal(t, source, target, raw * (1 + outgoing + incoming), party, label)
  }

  /** A heal hit's heal: its sheet node's value to its targets (`healPercent`'s and `healAmount`'s are done) */
  const healFromHit = (hit: SimHit) => {
    if (
      !live.healthTracked ||
      hit.path[1] === '_percent' ||
      hit.path[1] === '_amount'
    )
      return
    const source = hit.characterKey
    const value = calculateAt(hit.t, source, ['display', ...hit.path.slice(1)])
    if (value === undefined) return
    const outgoing = calculateAt(hit.t, source, ['total', 'heal_']) ?? 0
    const incoming = calculateAt(hit.t, source, ['total', 'incHeal_']) ?? 0
    const raw = value / (1 + outgoing + incoming)
    const targets =
      hit.healTargets ??
      ((hit.weight ?? 1) === members.length ? members : [live.onField])
    for (const target of targets)
      healAt(hit.t, source, target, raw, targets.length > 1)
  }

  const hpRatio = (t: number, member: CharacterKey) => {
    if (!live.healthTracked) return undefined
    live.healthFrame = t
    return live.health?.ratio(member)
  }
  const bondRatio = (member: CharacterKey) =>
    live.health?.bondRatio(member) ?? 0
  /** `source` lowers a member's HP (`SimContext.drainHp`) */
  const drainHp = (
    t: number,
    source: CharacterKey,
    member: CharacterKey,
    fraction: number,
    threshold = 0,
    options: Parameters<SimContext['drainHp']>[3] = {}
  ) => {
    if (!live.health || !live.healthTracked) return 0
    live.healthFrame = t
    const result = live.health.drain(member, fraction, {
      ...options,
      threshold,
    })
    hpChanged(t, {
      ...result,
      source,
      characterKey: member,
      kind: 'drain',
      party: false,
    })
    return result.amount
  }
  const healAmount = (
    t: number,
    source: CharacterKey,
    target: CharacterKey,
    amount: number,
    label?: string
  ) => {
    ctxAt(t, source).hit(0, {
      characterKey: source,
      path: ['_heal', '_amount'],
      tag: 'other',
      element: 'physical',
      healTargets: [target],
      label: label ?? 'Heal',
    })
    applyHeal(t, source, target, amount, false, label)
  }
  const healPercent = (
    t: number,
    source: CharacterKey,
    fraction: number,
    targets: readonly CharacterKey[] = members
  ) => {
    // (a heal event for what heals trigger, as kit heals are: Tidal Shadow, Dialogues; no sheet
    // node, so it heals nothing itself: the tracked HP below does)
    ctxAt(t, source).hit(0, {
      characterKey: source,
      path: ['_heal', '_percent'],
      tag: 'other',
      element: 'physical',
      healTargets: [...targets],
      label: 'Heal (Max HP %)',
    })
    for (const member of targets) {
      const max = calculateAt(t, member, ['total', 'hp'])
      if (max) healAt(t, source, member, max * fraction, targets.length > 1)
    }
  }
  const addBond = (
    t: number,
    source: CharacterKey,
    member: CharacterKey,
    fraction: number,
    cap?: number
  ) => {
    if (!live.health) return
    live.healthFrame = t
    bondChanged(t, member, source, live.health.addBond(member, fraction, cap))
  }
  const consumeBond = (
    t: number,
    source: CharacterKey,
    member: CharacterKey,
    fraction: number
  ) => {
    if (!live.health) return
    live.healthFrame = t
    bondChanged(t, member, source, live.health.consumeBond(member, fraction))
  }
  const clearBond = (t: number, source: CharacterKey, member: CharacterKey) => {
    if (!live.health) return
    live.healthFrame = t
    bondChanged(t, member, source, live.health.clearBond(member))
  }

  /** The timeline's HP row from the start for members who start below full (tracked HP) */
  const showStart = () => {
    if (!live.health || !live.healthTracked) return
    for (const member of members) {
      const ratio = live.health.ratio(member)
      if (ratio < 1) show(0, member, HP_METER, ratio, ratio)
    }
  }

  return {
    addBond,
    bondRatio,
    clearBond,
    consumeBond,
    drainHp,
    healAmount,
    healFromHit,
    healPercent,
    hpRatio,
    showStart,
  }
}

export type SimHealth = ReturnType<typeof createSimHealth>

/** A share of Max HP as the timeline shows it: a percentage to 0.1 */
const percent = (share: number) => Math.round(share * 1000) / 10

/** The timeline rows (`SimContext.resource`'s): tracked HP, and Bond of Life */
const HP_METER = {
  name: 'HP',
  display: (share: number) => ({
    max: 100,
    text: `${percent(share)}%`,
    about:
      'Tracked HP, as a share of Max HP: costs, drains and heals move it (the enemy deals no damage).',
  }),
}
const BOND_METER = {
  name: 'Bond of Life',
  // (shown on a 100% scale, 200% once it is over 100%: the row takes its windows' largest)
  display: (share: number) => ({
    max: share > 1 ? 200 : 100,
    text: `${percent(share)}%`,
    about:
      'Bond of Life, as a share of Max HP (up to 200%): healing pays it off before it restores HP.',
  }),
}
