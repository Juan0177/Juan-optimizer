import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { uiInput } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { teamOptSheetUIData, teamOptUIData } from '../display'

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
})
