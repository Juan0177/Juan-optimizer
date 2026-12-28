/**
 * A buff that a kit's actions turn on is off in a rotation that never does it, whatever the party:
 * every one its source sets is known to the simulation (`simOnlyBuffs`), found by its own trial of
 * the kit or declared by it.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { rotationAttacks } from '../../rotationAttacks'
import { type Cons, play } from '../kit'

/** They follow HP, Bonds or stats, which not every simulation knows: the member's own switch counts */
const OWN_SWITCH: Partial<Record<CharacterKey, string[]>> = {
  Dori: ['c4BelowHp'],
  Gaming: ['c2Overheal'],
  HuTao: ['SanguineRouge', 'a4Below75', 'ButterflysEmbrace'],
  KukiShinobu: ['underHP', 'c6Trigger'],
  Neuvillette: ['a4Hp'],
  Sigewinne: ['a4TeamBond'],
  TravelerHydro: ['lockedPassiveHp'],
}

/** They need Accord, which a member alone does not make */
const WITH_ACCORD: Partial<Record<CharacterKey, string[]>> = {
  Chongyun: ['c6AfterCast'],
  Ganyu: ['c2Discernment', 'c6Crit'],
  HuTao: ['c1Umbra', 'c2BloodBlossom'],
  Xianyun: ['grandAccordRes', 'c6DefRed'],
  Xiao: ['c1Feathered'],
  Yanfei: ['sealedVerdict'],
  Zhongli: ['empyreanHit', 'c1TwoSteles', 'lithicUnity'],
}

/** The buffs a kit's source names in full (names put together in code are not read) */
function namedBuffs(key: CharacterKey) {
  const source = readFileSync(
    join(__dirname, '../../kits', `${key}.ts`),
    'utf8'
  )
  const names = source.matchAll(new RegExp(`\\[\\s*'${key}',\\s*'(\\w+)'`, 'g'))
  return new Set(
    [...names].map(([, name]) => name).filter((name) => !name.startsWith('_'))
  )
}

const known = (key: CharacterKey, others: CharacterKey[], cons: Cons = 6) =>
  new Set(
    (play(`${key} N1`, [key, ...others], { cons }).simOnlyBuffs ?? [])
      .filter((b) => b.owner === key)
      .map((b) => b.path[1])
  )

/** What a buff counts as in the attacks of `member`, whose own switch for it is at `own` */
const countedAs = (
  text: string,
  members: CharacterKey[],
  member: CharacterKey,
  path: string[],
  own: string,
  cons: Cons = 0
) => {
  const isPath = (b: { path: readonly string[] }) =>
    b.path.join() === path.join()
  const attacks = rotationAttacks(play(text, members, { cons }), (_, p) =>
    isPath({ path: p }) ? own : undefined
  )
  return new Set(
    (attacks[member] ?? []).map((attack) =>
      attack.limits?.some(isPath)
        ? 'off'
        : (attack.states?.find(isPath)?.value ?? own)
    )
  )
}

describe('buffs a rotation never triggers', () => {
  it.each(
    Object.keys(kitModels) as CharacterKey[]
  )('knows all of %s', (key) => {
    // (with a party that has Accord: some buffs are only there with it)
    const party = (['Xiao', 'Pingmo'] as CharacterKey[]).filter(
      (m) => m !== key
    )
    const alone = known(key, [])
    const together = known(key, party)
    const missing = [...namedBuffs(key)].filter(
      (name) =>
        !OWN_SWITCH[key]?.includes(name) &&
        !(
          together.has(name) &&
          (alone.has(name) || WITH_ACCORD[key]?.includes(name))
        )
    )
    expect(missing).toEqual([])
  })

  it("leaves what follows a member's HP to their switch", () => {
    for (const [key, names] of Object.entries(OWN_SWITCH)) {
      const decided = known(key as CharacterKey, [])
      expect(names.filter((name) => decided.has(name))).toEqual([])
    }
  })

  it('counts no buff of a constellation the member does not have', () => {
    expect([...known('Freminet', [], 3)]).not.toContain('c4C6Stacks')
    expect([...known('Freminet', [], 4)]).toContain('c4C6Stacks')
    expect([...known('HuTao', ['Yelan'], 1)]).not.toContain('c2BloodBlossom')
    expect([...known('HuTao', ['Yelan'], 2)]).toContain('c2BloodBlossom')
  })

  it("gives no Storm Pinion without Xianyun's plunge", () => {
    const party: CharacterKey[] = ['Xiao', 'Pingmo', 'Faruzan', 'Xianyun']
    const pinions = (xianyun: string) =>
      countedAs(
        `Pingmo E Q -> Faruzan Q -> Xianyun ${xianyun} -> Xiao E E Q 3[J HP]`,
        party,
        'Xiao',
        ['Xianyun', 'a1Stacks'],
        '2',
        { Xianyun: 1 }
      )
    expect(pinions('E Q')).toEqual(new Set(['off']))
    expect(pinions('E P Q')).toEqual(new Set(['2']))
  })

  it('gives Grand Accord only from the Skills and Bursts that make it', () => {
    const party: CharacterKey[] = ['Xiao', 'Xianyun', 'Faruzan', 'Bennett']
    const accord = (text: string, by: CharacterKey) =>
      countedAs(text, party, 'Xiao', [by, 'grandAccord'], 'on')
    const alone = 'Faruzan Q -> Xiao E E Q 3[J HP]'
    const paired = 'Xianyun E Q -> Xiao E E Q 3[J HP]'
    expect(accord(alone, 'Xiao')).toEqual(new Set(['off']))
    expect(accord(alone, 'Xianyun')).toEqual(new Set(['off']))
    // (on the switch of the one whose Skill or Burst completes it)
    expect(accord(paired, 'Xianyun')).toEqual(new Set(['off']))
    expect(accord(paired, 'Xiao')).toContain('on')
  })
})
