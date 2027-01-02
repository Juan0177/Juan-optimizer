import { SandboxStorage } from '@genshin-optimizer/common/database'
import { TRAVELER_STORY } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { uiInput } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { teamOptHitUIData, teamOptSheetUIData, teamOptUIData } from '../display'

function team(keys: CharacterKey[]) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of keys)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
  database.weapons.ensureEquipments()
  const teamCharIds = keys.map((k) => database.teamChars.new(k))
  const teamId = database.teams.new({
    loadoutData: teamCharIds.map((teamCharId) => ({
      teamCharId,
    })) as LoadoutDatum[],
    conditional: { resonance: { FerventFlames: 'on' }, reaction: {} },
  })
  return { database, teamId, teamCharIds }
}

describe("a member's stats as its character screen shows them", () => {
  it("leaves out teammates' buffs, resonance and its own switches: the member alone", () => {
    const { database, teamId, teamCharIds } = team(['Xiangling', 'Bennett'])
    database.teamChars.set(teamCharIds[1], {
      conditional: { Bennett: { activeInArea: 'activeInArea' } },
    })
    const teamOpt = { ...initTeamOpt(), onField: 'Xiangling' as const }
    const atk = (data: ReturnType<typeof teamOptUIData>) =>
      data?.Xiangling?.get(uiInput.total.atk).value ?? 0
    const final = atk(teamOptUIData(database, teamId, 'F', teamOpt))
    const sheet = atk(teamOptSheetUIData(database, teamId, 'F', teamOpt))
    // (alone with no switches on: the same as a team of her only)
    const solo = team(['Xiangling'])
    const alone = atk(
      teamOptUIData(solo.database, solo.teamId, 'F', { ...initTeamOpt() })
    )
    expect(sheet).toBeGreaterThan(0)
    expect(final).toBeGreaterThan(sheet * 1.2)
    expect(sheet).toBeCloseTo(alone, 6)
  })

  it('has the Traveler’s story bonuses, as their switches are', () => {
    const { database, teamId, teamCharIds } = team(['TravelerCryo', 'Bennett'])
    const energyRecharge = () =>
      teamOptSheetUIData(
        database,
        teamId,
        'F',
        initTeamOpt()
      )?.TravelerCryo?.get(uiInput.total.enerRech_).value
    expect(energyRecharge()).toBeCloseTo(1, 6)
    const switches: Partial<Record<string, Record<string, string>>> = {
      Traveler: Object.fromEntries(TRAVELER_STORY.map((each) => [each, 'on'])),
    }
    database.teamChars.set(teamCharIds[0], { conditional: switches })
    expect(energyRecharge()).toBeCloseTo(1.2, 6)
  })

  it('has them once a written rotation takes them as unlocked', () => {
    const { database, teamId } = team(['TravelerCryo', 'Xiangling'])
    const rotationBuffs = TRAVELER_STORY.map((each) => ({
      owner: 'TravelerCryo' as const,
      path: ['Traveler', each],
    }))
    const shown = teamOptSheetUIData(database, teamId, 'F', {
      ...initTeamOpt(),
      rotationBuffs,
    })
    const energyRecharge = (key: 'TravelerCryo' | 'Xiangling') =>
      shown?.[key]?.get(uiInput.total.enerRech_).value
    expect(energyRecharge('TravelerCryo')).toBeCloseTo(1.2, 6)
    expect(energyRecharge('Xiangling')).toBeCloseTo(1, 6)
  })
})

describe("a member's stats as most of its hits have them", () => {
  const { database, teamId } = team(['Xiangling', 'Bennett'])
  const atkOf = (
    data: ReturnType<typeof teamOptUIData>,
    key: 'Xiangling' | 'Bennett'
  ) => data?.[key]?.get(uiInput.total.atk).value ?? 0
  const field = { owner: 'Bennett', path: ['Bennett', 'activeInArea'] } as const
  const hit = (path: string[], hits: number, up: boolean) => ({
    path,
    hits,
    hitMode: 'avgHit' as const,
    onField: 'Xiangling' as const,
    ...(up && {
      states: [{ ...field, path: [...field.path], value: 'activeInArea' }],
    }),
  })
  const teamOpt = {
    ...initTeamOpt(),
    onField: 'Bennett' as const,
    attacks: {
      Xiangling: [hit(['burst', 'dmgNado'], 9, true), hit(['skill'], 4, false)],
      Bennett: [hit(['burst'], 1, false)],
    },
    rotationBuffs: [{ owner: field.owner, path: [...field.path] }],
  }
  const usual = teamOptUIData(database, teamId, 'F', teamOpt)

  it('takes each buff the rotation times in the state most hits have it in, member by member', () => {
    const shown = teamOptHitUIData(database, teamId, 'F', teamOpt)
    expect(atkOf(shown, 'Xiangling')).toBeGreaterThan(
      atkOf(usual, 'Xiangling') * 1.2
    )
    expect(atkOf(shown, 'Bennett')).toBeCloseTo(atkOf(usual, 'Bennett'), 6)
  })

  it('takes the usual states for attacks that keep no buffs', () => {
    const { rotationBuffs: _, ...byHand } = teamOpt
    expect(
      atkOf(teamOptHitUIData(database, teamId, 'F', byHand), 'Xiangling')
    ).toBeCloseTo(
      atkOf(teamOptUIData(database, teamId, 'F', byHand), 'Xiangling'),
      6
    )
  })
})
