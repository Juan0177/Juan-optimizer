/** juanlab: the main's useful rolls, from the substats that raise its damage in the team's rotation */
import type {
  ArtifactSlotKey,
  CharacterKey,
  SubstatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allSubstatKeys,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact, TeamOpt } from '@genshin-optimizer/gi/db'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { KQM_SUBSTAT_ROLLS } from '@genshin-optimizer/gi/solver'
import { describe, expect, it } from 'vitest'
import { replayTeam, withMemoryLocalStorage } from '../tests/replayTeam'
import { mainUsefulRolls, usefulSubstats } from './usefulRolls'

withMemoryLocalStorage()

type Rolls = Partial<Record<SubstatKey, number>>

/** Five pieces holding, together, `rolls` average 5★ rolls of each substat (all on the flower) */
function piecesOf(rolls: Rolls) {
  const substats = (Object.entries(rolls) as [SubstatKey, number][]).map(
    ([key, n]) => ({
      key,
      accurateValue: n * KQM_SUBSTAT_ROLLS[key] * (key.endsWith('_') ? 100 : 1),
    })
  )
  return Object.fromEntries(
    allArtifactSlotKeys.map((slot, i) => [
      slot,
      { rarity: 5, mainStatKey: 'hp', substats: i ? [] : substats },
    ])
  ) as unknown as Record<ArtifactSlotKey, ICachedArtifact>
}

const useful: SubstatKey[] = ['critRate_', 'critDMG_', 'hp_', 'eleMas']
const base: Rolls = {
  critRate_: 7,
  critDMG_: 7,
  hp_: 7,
  eleMas: 7,
  def: 6,
}

describe('mainUsefulRolls', () => {
  it('sums the useful substats in average 5★ rolls', () => {
    expect(mainUsefulRolls(piecesOf(base), useful)).toEqual({
      rolls: 28,
      raw: expect.closeTo(28, 6),
      clamped: false,
      useful,
    })
  })

  it('counts Energy Recharge only up to the requirement', () => {
    // 4 ER rolls on the pieces; base 100: value 122.04
    const withEr = piecesOf({ ...base, enerRech_: 4 })
    expect(
      mainUsefulRolls(withEr, useful, { value: 122.04, required: 111.02 }).raw
    ).toBeCloseTo(28 + 2, 1)
    expect(
      mainUsefulRolls(withEr, useful, { value: 122.04, required: 100 }).raw
    ).toBeCloseTo(28, 1)
    expect(
      mainUsefulRolls(withEr, useful, { value: 122.04, required: 200 }).raw
    ).toBeCloseTo(28 + 4, 1)
    expect(mainUsefulRolls(withEr, useful).raw).toBeCloseTo(28 + 4, 1)
    // never counted twice, even when listed as useful
    expect(mainUsefulRolls(withEr, [...useful, 'enerRech_']).raw).toBeCloseTo(
      28 + 4,
      1
    )
  })

  it('clamps to KQM’s range and says so', () => {
    expect(mainUsefulRolls(piecesOf({ critRate_: 3 }), useful)).toMatchObject({
      rolls: 10,
      clamped: true,
    })
    const maxed = piecesOf(
      Object.fromEntries(allSubstatKeys.map((key) => [key, 6]))
    )
    expect(mainUsefulRolls(maxed, [...allSubstatKeys])).toMatchObject({
      rolls: 45,
      clamped: true,
    })
  })
})

/** A team with weapons, its written rotation played unless `play` is off */
function teamOf(
  weapons: [CharacterKey, WeaponKey][],
  text: string,
  play = true
) {
  const team = replayTeam(
    weapons.map(([key]) => key),
    text
  )
  // (a member without a weapon deals no damage)
  for (const [location, key] of weapons)
    team.database.weapons.new({
      key,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: location as never,
      lock: false,
    })
  if (play) team.apply()
  const teamOpt = () =>
    team.database.teams.get(team.teamId)!.teamOpt ?? initTeamOpt()
  const usefulOf = (main: CharacterKey, opt = teamOpt()) =>
    usefulSubstats(team.database, team.teamId, 'F', opt, main)?.sort()
  return { ...team, teamOpt, usefulOf }
}

const huTaoTeam = (play = true) =>
  teamOf(
    [
      ['HuTao', 'WhiteTassel'],
      ['Xingqiu', 'DullBlade'],
    ],
    'Xingqiu E Q N1 -> HuTao E N1C N1C N1C Q',
    play
  )

const huTaoUseful = [
  'atk',
  'atk_',
  'critDMG_',
  'critRate_',
  'eleMas',
  'hp',
  'hp_',
].sort()

describe('usefulSubstats', () => {
  it('finds what raises the main’s damage without an optimization target', () => {
    const { teamOpt, usefulOf } = huTaoTeam()
    expect(teamOpt().optimizationTarget).toBeUndefined()
    expect(usefulOf('HuTao')).toEqual(huTaoUseful)
  })

  it('keeps a capped stat the main’s pieces hold', () => {
    const { database, usefulOf } = huTaoTeam()
    // CRIT Rate: 5 base, 23.4 weapon, 31.1 circlet, 93.2 from four substats: over 100%
    for (const slotKey of allArtifactSlotKeys)
      database.arts.new({
        setKey: 'CrimsonWitchOfFlames',
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey:
          slotKey === 'flower'
            ? 'hp'
            : slotKey === 'plume'
              ? 'atk'
              : slotKey === 'sands'
                ? 'eleMas'
                : slotKey === 'goblet'
                  ? 'pyro_dmg_'
                  : 'critRate_',
        location: 'HuTao',
        lock: false,
        substats:
          slotKey === 'circlet' ? [] : [{ key: 'critRate_', value: 23.3 }],
      })
    expect(usefulOf('HuTao')).toEqual(huTaoUseful)
  })

  it('adds to the team’s own bonus stats', () => {
    const { teamOpt, usefulOf } = huTaoTeam()
    // CRIT Rate capped by a bonus stat, and no piece holds any
    expect(
      usefulOf('HuTao', {
        ...teamOpt(),
        bonusStats: { HuTao: { critRate_: 100 } },
      })
    ).toEqual(huTaoUseful.filter((key) => key !== 'critRate_'))
  })

  it('leaves Energy Recharge out for a main whose damage scales with it', () => {
    const { usefulOf } = teamOf(
      [['RaidenShogun', 'TheCatch']],
      'RaidenShogun E Q N1 N1C'
    )
    const useful = usefulOf('RaidenShogun')!
    expect(useful).toContain('critDMG_')
    expect(useful).toContain('atk_')
    expect(useful).not.toContain('enerRech_')
  })

  it('reads the rules for gear from the attacks given, not from those stored', () => {
    // (his weapon turns HP into Elemental Mastery once his Skill hits)
    const { database, teamId, usefulOf } = teamOf(
      [
        ['KaedeharaKazuha', 'KeyOfKhajNisut'],
        ['Xingqiu', 'DullBlade'],
      ],
      '',
      false
    )
    const attacks: TeamOpt['attacks'] = {
      KaedeharaKazuha: [
        { path: ['skill', 'press'], hits: 1, hitMode: 'avgHit' },
        { path: ['reaction', 'hydroSwirl'], hits: 3, hitMode: 'avgHit' },
      ],
    }
    database.teams.set(teamId, { teamOpt: { ...initTeamOpt(), attacks: {} } })
    expect(
      usefulOf('KaedeharaKazuha', { ...initTeamOpt(), attacks })
    ).toContain('hp_')
    // (without a Skill hit the weapon does nothing for it)
    expect(
      usefulOf('KaedeharaKazuha', {
        ...initTeamOpt(),
        attacks: { KaedeharaKazuha: [attacks.KaedeharaKazuha![1]!] },
      })
    ).not.toContain('hp_')
  })

  it('has no answer for a team that deals no damage', () => {
    expect(huTaoTeam(false).usefulOf('HuTao')).toBeUndefined()
    // a main without an attack of its own
    const { teamOpt, usefulOf } = huTaoTeam()
    const opt = teamOpt()
    expect(
      usefulOf('HuTao', { ...opt, attacks: { Xingqiu: opt.attacks.Xingqiu! } })
    ).toBeUndefined()
  })
})
