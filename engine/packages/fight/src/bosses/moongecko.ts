import type { ElementWithPhyKey } from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import { dpsAt, FIGHT_LIMIT, openingOf, phaseRes } from '../fightModel'
import type {
  FightEstimate,
  FightEvent,
  FightNote,
  FightSegment,
  FightSettings,
  FightTeam,
} from '../fightTypes'
import type { StygianBoss, StygianRes } from '../stygianBosses'

/** Radiant Moongecko: Entangled Fangs' stage (its boss id) */
export const MOONGECKO_BOSS = 1008061

/**
 * Radiant Moongecko: Entangled Fangs, Fearless/Dire: the game files' values for it in Stygian
 * Onslaught (its LeyLineChallenge_MonsterLevelHigh branch), with the Fandom wiki and stygian.moe
 */
export const MOONGECKO = {
  /** Its leap to the arena's centre, until its Moonstone Anchor's ward is up (estimate) */
  entry: 2,
  /** The time the ward has (its ShieldTimer: 35 s in Fearless/Dire, 25 s elsewhere) */
  window: 35,
  /** After it, out of reach until the Anchor's blast (Gecko_UltimateAttackDelay) */
  blast: 1.5,
  /** The ward: 9 layers of 4U Geo (100 durability each; 70 outside Fearless/Dire) */
  layers: 9,
  layerDurability: 100,
  /** After each broken layer, the next one's delay (its MulShieldInterval) */
  layerGap: 0.1,
  /**
   * The ward broken: it takes 10% of the DMG the Anchor took and 70% of its Geo DMG (the wiki and
   * stygian.moe read it as 70% of the Geo DMG and 10% of the rest), at most 40% of its Max HP
   */
  geo: 0.7,
  other: 0.1,
  cap: 0.4,
  /** Then stunned (Gecko_WeakStateTimer_LeyLineChallenge) */
  stun: 4.36,
  /** Back on the ground until the next Anchor (Gecko_StageChangeTimer) */
  stage: 40,
  /** Into that time, its roar: the Radiant Cocoon (estimate) */
  roar: 2,
  /** The cocoon's RES: +60% Geo RES (all RES after a ward not broken in time) */
  cocoonRes: 60,
  /** Disentangled: +15% CRIT Rate, +50% DMG Bonus for 15 s */
  disentangled: 15,
  /** A team with a healer: healed to full this long after the roar */
  heal: 3,
  /** The ward's time neither set nor known from the written rotation */
  wardDefault: 15,
} as const

/**
 * Radiant Moongecko: Entangled Fangs (Fearless/Dire, `MOONGECKO`): the fight opens with its
 * Vagrant Reverberation, and another one comes after each 40 s back on the ground. Its Moonstone
 * Anchor's ward (9 layers of 4U Geo) takes the team's damage, its HP untouched; broken within
 * 35 s, it takes 70% of the Geo DMG the Anchor took and 10% of the rest (at most 40% of its Max
 * HP) and is stunned 4.36 s; not broken, it blasts the team, and its next cocoon raises all its
 * RES. Back on the ground it roars: Radiant Cocoon on the team (−100% CRIT Rate, −50% DMG Bonus)
 * and +60% Geo RES on it, until the team is healed to full; then Disentangled (+15% CRIT Rate,
 * +50% DMG Bonus) for 15 s, and its RES back to 10%. The ward's time: as set, else the written
 * rotation's (`FightTeam.wardSeconds`), else assumed; healed to full: as set, else a few seconds
 * after the roar for a team with a healer.
 */
export function moongecko(
  boss: StygianBoss,
  hp: number,
  team: FightTeam,
  settings: FightSettings = {}
): FightEstimate {
  const M = MOONGECKO
  const dull = phaseRes(boss, 'dullCarapace')!
  const plus = (add: (e: ElementWithPhyKey) => number) =>
    Object.fromEntries(
      allElementWithPhyKeys.map((e) => {
        const v = dull[e]
        return [e, v === 'immune' ? v : v + add(e)]
      })
    ) as StygianRes
  const cocoonRes = plus((e) => (e === 'geo' ? M.cocoonRes : 0))
  const enhancedRes = plus(() => M.cocoonRes)
  const own = team.dps
  const cocooned = team.cocooned ?? own
  const freed = team.disentangled ?? own
  const dpsOf = {
    own: dpsAt(team, dull, own),
    freed: dpsAt(team, dull, freed),
    cocoon: dpsAt(team, cocoonRes, cocooned),
    enhanced: dpsAt(team, enhancedRes, cocooned),
  }
  // what the Anchor takes per second (at its Dull Carapace RES: the cocoon's RES goes as it
  // leaps), its Geo DMG and the rest
  const into = (dps: Partial<Record<ElementWithPhyKey, number>>) => ({
    geo: dpsAt(team, dull, dps, (e) => e === 'geo'),
    other: dpsAt(team, dull, dps, (e) => e !== 'geo'),
  })
  const intoOwn = into(own)
  const intoFreed = into(freed)
  // its first rotation from no energy (no Bursts): its own DPS, the share of the rotation's
  const open = openingOf(team, settings)
  const openEnd = open ? open.seconds : 0
  const intoOpen = open ? into(open.dps) : intoOwn
  const openShare =
    open && dpsOf.own > 0 ? dpsAt(team, dull, open.dps) / dpsOf.own : 1

  const notes: FightNote[] = []
  const ward = settings.wardSeconds ?? team.wardSeconds ?? M.wardDefault
  notes.push(
    settings.wardSeconds !== undefined
      ? 'wardSet'
      : team.wardSeconds !== undefined
        ? 'wardEstimated'
        : 'wardAssumed'
  )
  const broken = ward <= M.window
  const heal =
    settings.healSeconds !== undefined
      ? settings.healSeconds >= 0
        ? settings.healSeconds
        : undefined
      : team.healer
        ? M.heal
        : undefined
  if (heal === undefined) notes.push('noHealer')
  if (!team.cocooned || !team.disentangled) notes.push('cocoonApprox')
  if (open) notes.push('opening')

  const segments: FightSegment[] = []
  const events: FightEvent[] = []
  let t = 0
  let left = hp
  // Disentangled on until then (a late heal: into the next Anchor)
  let freedUntil = Number.NEGATIVE_INFINITY
  let anchors = 0
  let brokenCount = 0
  let capped = 0
  let transfer = 0
  let cocoons = 0
  let cocoonTime = 0
  let freedTime = 0
  // a stretch at `dps` until `until` (the fight's limit at most): whether it falls in it
  const fall = (state: FightSegment['state'], until: number, dps: number) => {
    // (its first rotation from no energy: at its share of the DPS)
    if (
      t < openEnd - 1e-9 &&
      until > t + 1e-9 &&
      fallAt(state, Math.min(until, openEnd), dps * openShare)
    )
      return true
    return fallAt(state, until, dps)
  }
  const fallAt = (state: FightSegment['state'], until: number, dps: number) => {
    const end = Math.min(until, FIGHT_LIMIT)
    if (end <= t + 1e-9) return false
    const hpStart = left / hp
    const reaches = dps > 0 && dps * (end - t) >= left
    const stop = reaches ? t + left / dps : end
    left = reaches ? 0 : left - dps * (end - t)
    segments.push({
      start: t,
      end: stop,
      state,
      hpStart,
      hpEnd: left / hp,
      dps,
      meterStart: 0,
      meterEnd: 0,
    })
    if (state === 'cocooned' || state === 'enhancedCocoon')
      cocoonTime += stop - t
    if (state === 'disentangled') freedTime += stop - t
    t = stop
    return reaches
  }
  // at its Dull Carapace RES: the team's own stats, or Disentangled while it lasts
  const stretch = (state: 'stunned' | 'dullCarapace', until: number) => {
    if (
      t < freedUntil &&
      fall(
        state === 'stunned' ? state : 'disentangled',
        Math.min(until, freedUntil),
        dpsOf.freed
      )
    )
      return true
    return fall(state, until, dpsOf.own)
  }
  // out of reach (no damage) until `until`
  const pause = (until: number) => {
    const end = Math.min(until, FIGHT_LIMIT)
    if (end > t + 1e-9)
      segments.push({
        start: t,
        end,
        state: 'leap',
        hpStart: left / hp,
        hpEnd: left / hp,
        dps: 0,
        meterStart: 0,
        meterEnd: 0,
      })
    t = end
  }
  // the layers left, `elapsed` seconds after the ward is up (worn down evenly)
  const layersAt = (elapsed: number) =>
    Number.isFinite(ward)
      ? Math.max(0, M.layers * (1 - elapsed / ward))
      : M.layers
  while (left > 0 && t < FIGHT_LIMIT) {
    // Vagrant Reverberation: its leap, then its Anchor's ward
    pause(t + M.entry)
    if (t >= FIGHT_LIMIT) break
    anchors++
    const wardStart = t
    const wardEnd = wardStart + (broken ? ward : M.window)
    let geo = 0
    let other = 0
    while (t < wardEnd - 1e-9 && t < FIGHT_LIMIT) {
      const freedNow = t < freedUntil
      const opening = t < openEnd - 1e-9
      const end = Math.min(
        wardEnd,
        freedNow ? freedUntil : wardEnd,
        opening ? openEnd : wardEnd,
        FIGHT_LIMIT
      )
      const into = opening ? intoOpen : freedNow ? intoFreed : intoOwn
      const total = into.geo + into.other
      segments.push({
        start: t,
        end,
        state: 'ward',
        hpStart: left / hp,
        hpEnd: left / hp,
        dps: total,
        meterStart: layersAt(t - wardStart),
        meterEnd: layersAt(end - wardStart),
        backlashRatio:
          total > 0 ? (M.geo * into.geo + M.other * into.other) / total : 0,
        backlashCap: M.cap,
        absorbedBefore: geo + other,
        backlashBefore: Math.min(M.geo * geo + M.other * other, M.cap * hp),
      })
      geo += into.geo * (end - t)
      other += into.other * (end - t)
      t = end
    }
    if (t >= FIGHT_LIMIT) break
    let enhanced = false
    if (broken) {
      brokenCount++
      const raw = M.geo * geo + M.other * other
      if (raw > M.cap * hp) capped++
      const taken = Math.min(raw, M.cap * hp, left)
      transfer += taken
      left -= taken
      events.push({ t, kind: 'wardBreak', hp: taken / hp })
      if (left <= 0) break
      if (stretch('stunned', t + M.stun)) break
    } else {
      pause(t + M.blast)
      if (t >= FIGHT_LIMIT) break
      events.push({ t, kind: 'blast', hp: 0 })
      enhanced = true
    }
    // back on the ground for 40 s: its roar, then the cocoon until the team is healed to full
    const stageEnd = t + M.stage
    if (stretch('dullCarapace', t + M.roar)) break
    if (t >= FIGHT_LIMIT) break
    cocoons++
    const cocoonEnd =
      heal !== undefined ? Math.min(t + heal, stageEnd) : stageEnd
    if (
      fall(
        enhanced ? 'enhancedCocoon' : 'cocooned',
        cocoonEnd,
        enhanced ? dpsOf.enhanced : dpsOf.cocoon
      )
    )
      break
    if (heal !== undefined && t < stageEnd - 1e-9)
      freedUntil = t + M.disentangled
    if (stretch('dullCarapace', stageEnd)) break
  }
  const seconds = left <= 0 && t <= FIGHT_LIMIT ? t : undefined
  return {
    seconds,
    parts: [
      ...(anchors
        ? [
            {
              key: 'anchors' as const,
              count: anchors,
              seconds: broken ? ward : M.window,
              broken: brokenCount,
            },
          ]
        : []),
      ...(brokenCount
        ? [
            {
              key: 'wardBreak' as const,
              count: brokenCount,
              hp: transfer / hp,
              capped,
            },
          ]
        : []),
      ...(cocoons
        ? [
            {
              key: 'cocoon' as const,
              count: cocoons,
              seconds: cocoonTime,
              ...(heal !== undefined ? { healed: heal } : {}),
            },
          ]
        : []),
      ...(freedTime
        ? [{ key: 'disentangled' as const, seconds: freedTime }]
        : []),
    ],
    timeline: {
      segments,
      events,
      meter: { key: 'ward', max: M.layers },
    },
    notes,
    modelled: true,
  }
}

/** Disentangled's buffs (percent points) */
export const MOONGECKO_DISENTANGLED = { critRate_: 15, all_dmg_: 50 } as const
