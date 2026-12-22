import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { expect, it } from 'vitest'
import type { ChargeFollows } from '../../chargedAttacks'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import { constellationsOf, elementsOf, names } from '../kit'

/** Whose Charged Attack doesn't follow what their weapon's do (gcsim's and kqmsim's own overrides) */
const OWN: Partial<Record<CharacterKey, ChargeFollows>> = {
  Skirk: 'nothing',
  Furina: 'nothing',
  Arlecchino: 'nothing',
  Wriothesley: 'normal',
  ShikanoinHeizou: 'open',
  Prune: 'open',
}

const followsOf = (key: CharacterKey): ChargeFollows =>
  OWN[key] ??
  (['sword', 'polearm'].includes(getCharStat(key).weaponType)
    ? 'open'
    : 'nothing')

const AFTER_SKILL = [
  'E N1 CA',
  'E D N1 CA',
  'hE N1 CA',
  'E Q N1 CA',
  'Q E N1 CA',
]
/**
 * The visits whose tap is an attack of its own, which neither simulator lets a Charged Attack
 * follow: Durin's Transmutation, Iansan's Swift Stormflight, Valeriy's converted mortar (his
 * tooltip's 0.8 s). Kachina's is a slam of the drill she rides.
 */
const SPECIAL_TAP: Partial<
  Record<CharacterKey, (cons: number) => readonly string[]>
> = {
  Durin: () => [...AFTER_SKILL, 'E -> OTHER N1 -> ME N1 CA'],
  Iansan: () => [...AFTER_SKILL, 'E E N1 CA', 'E -> OTHER N1 -> ME N1 CA'],
  Valeriy: () => [...AFTER_SKILL, 'E E N1 CA'],
  Kachina: (cons) => [
    'hE N1 CA',
    'E E N1 CA',
    // (C2: her Burst puts the drill out, so her Skill mounts it)
    ...(cons >= 2 ? ['Q E N1 CA'] : []),
  ],
}

const stringLengths = new Map<CharacterKey, number>()
/** The hits of a member's Normal Attack string, as its kit plays it */
function stringLength(key: CharacterKey) {
  let most = stringLengths.get(key)
  if (most === undefined) {
    most = 0
    simulateRotation({
      rotation: parseRotation(`${key} N1`, names([key])),
      members: [key],
      elements: elementsOf([key]),
      constellations: {},
      repeats: 1,
      keep: 'all',
      normalStrings: (_, n) => {
        most = Math.max(most ?? 0, n)
      },
    })
    stringLengths.set(key, most)
  }
  return most
}

/** The Charged Attacks a rotation of one member (and who it swaps with) is told off for, by order */
function unledIn(text: string, key: CharacterKey, cons: number) {
  const other: CharacterKey = key === 'Bennett' ? 'Xingqiu' : 'Bennett'
  const members = [key, other]
  const written = text.replaceAll('ME', key).replaceAll('OTHER', other)
  const sim = simulateRotation({
    rotation: parseRotation(written, names(members), true),
    members,
    elements: elementsOf(members),
    constellations: constellationsOf(members, cons),
    repeats: 1,
    keep: 'all',
  })
  const places = [...written.matchAll(/\bCA\b/g)].map((m) => m.index)
  const told = new Set(sim.unledCharges?.map((c) => c.at))
  expect(
    [...told].every((at) => at !== undefined && places.includes(at)),
    `${written}: every place told of is a Charged Attack's`
  ).toBe(true)
  return {
    written,
    unled: places.flatMap((at, i) => (told.has(at) ? [i] : [])),
    warnings: sim.warnings,
  }
}

/** Visits whose Charged Attacks all follow a Normal Attack whose string goes on */
const LEGAL_VISITS = [
  'N1 CA',
  'N1 CA N1 CA',
  '2[N1 CA D]',
  'N1 W0.3 CA',
  'N1 W1.5 CA',
  'D N1 CA',
  'J N1 CA',
  'N1 D N1 CA',
  'N1 CA E N1 N1 CA',
  'E N1 CA',
  'E D N1 CA',
  'E N1 D N1 CA',
  'E E N1 CA',
  'hE N1 CA',
  'Q N1 CA',
  'Q N1 D N1 CA',
  'E Q N1 CA',
  'Q E N1 CA',
  'E N1 -> OTHER N1 -> ME N1 CA',
  'E -> OTHER N1 -> ME N1 CA',
  'Q -> OTHER N1 -> ME N1 CA',
]

/** Visits with one Charged Attack that follows no Normal Attack of its member's */
const NONE_BEFORE = [
  'CA',
  'N1 D CA',
  'N1 J CA',
  'N1 WK0.2 CA',
  'N1 -> OTHER N1 -> ME CA',
  'D CA',
]

/** Every member the rule is about, or could be by mistake */
const chargers = (Object.keys(kitModels) as CharacterKey[]).filter((k) =>
  ['sword', 'polearm', 'catalyst'].includes(getCharStat(k).weaponType)
)

const noCharge = (warning: string) =>
  /a Charged Attack can't follow|no Charged Attack while/.test(warning)

/** The rule for every member's own rotations, at each of these constellations */
export function chargeRuleSuite(constellations: readonly number[]) {
  it.each(chargers)('%s: a legal Charged Attack is never told off', (key) => {
    const visits = [
      ...LEGAL_VISITS,
      ...(stringLength(key) > 2 ? ['N2 CA'] : []),
    ]
    for (const cons of constellations)
      for (const visit of visits) {
        const { written, unled, warnings } = unledIn(`ME ${visit}`, key, cons)
        const special = SPECIAL_TAP[key]?.(cons).includes(visit)
        expect(
          special ? warnings.filter(noCharge).length : unled.length,
          `C${cons} ${written}`
        ).toBe(special ? 1 : 0)
      }
  })

  it.each(
    chargers
  )('%s: one that follows nothing is, where it has to', (key) => {
    const told = followsOf(key) === 'nothing' ? [] : [0]
    for (const cons of constellations)
      for (const visit of NONE_BEFORE) {
        // (her own string of C4 doesn't see a walk)
        if (key === 'Zibai' && cons >= 4 && /WK/.test(visit)) continue
        const { written, unled } = unledIn(`ME ${visit}`, key, cons)
        expect(unled, `C${cons} ${written}`).toEqual(told)
      }
  })

  it.each(
    chargers
  )('%s: after another Charged Attack, or its string’s last hit', (key) => {
    const follows = followsOf(key)
    const last = `ME N${stringLength(key)} CA`
    for (const cons of constellations) {
      expect(unledIn('ME N1 CA CA', key, cons).unled).toEqual(
        follows === 'nothing' ? [] : [1]
      )
      expect(unledIn(last, key, cons).unled).toEqual(
        follows === 'open' ? [0] : []
      )
    }
  })
}
