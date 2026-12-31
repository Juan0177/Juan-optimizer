/** A link to a team whose runs count artifacts as leveled has them at the levels its DPS is for */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { expect, it } from 'vitest'
import { addOwnTeam } from '../share/addOwnTeam'
import { teamToShare } from '../share/makeLink'
import { readSharedTeam } from '../share/ownTeam'
import { showFoundBuilds } from '../TeamOptimize/foundBuilds'
import { i18nStub, replayTeam } from '../TeamOptimize/tests/replayTeam'

const MEMBERS: CharacterKey[] = ['Bennett', 'Sucrose']
const settings = {
  i18n: i18nStub,
  gender: 'F' as const,
  kqm: false,
  kqmName: 'KQM',
}
const damageOf = (
  database: ArtCharDatabase,
  teamId: string,
  mainStatAssumptionLevel = 0
) =>
  evaluateTeamRotation(database, teamId, 'F', {
    arts: {},
    attacks: database.teams.get(teamId)!.teamOpt!.attacks,
    mainStatAssumptionLevel,
  })!.total

/**
 * Bennett’s +0 ATK goblet, in the bag or (`isWorn`) on; `assume`: a run counts it as leveled;
 * `isFound`: the tab shows a result with it
 */
async function opened({
  assume = true,
  isWorn = true,
  isFound = false,
}: {
  assume?: boolean
  isWorn?: boolean
  isFound?: boolean
}) {
  const { database, teamId, apply } = replayTeam(
    MEMBERS,
    'Bennett Q E N1 W15 -> Sucrose E N2',
    2
  )
  database.weapons.ensureEquipments()
  const goblet = database.arts.new({
    setKey: 'NoblesseOblige',
    slotKey: 'goblet',
    rarity: 5,
    level: 0,
    mainStatKey: 'atk_',
    substats: [{ key: 'critRate_', value: 3.9 }],
    location: isWorn ? 'Bennett' : '',
    lock: false,
  })
  apply()
  database.teams.set(teamId, (team) => {
    team.teamOpt!.assumeMaxMain = assume
  })
  const close = isFound
    ? showFoundBuilds(database, teamId, {
        result: {
          optimized: ['Bennett'],
          builds: { Bennett: { goblet } },
          weapons: {},
        } as unknown as TeamOptResult,
        damage: { total: 1_000_000, seconds: 20 },
      })
    : undefined
  const { own } = readSharedTeam(await teamToShare(database, teamId, settings))
  close?.()
  const other = new ArtCharDatabase(1, new SandboxStorage({}))
  return { database, teamId, other, added: addOwnTeam(other, own!)! }
}

it('has the team’s own artifacts at the levels they are, whatever its runs count', async () => {
  for (const assume of [false, true]) {
    const { database, teamId, other, added } = await opened({ assume })
    expect(damageOf(other, added)).toBeCloseTo(damageOf(database, teamId), 3)
  }
})

it('has a found build leveled where its DPS is', async () => {
  const worn = await opened({})
  const leveled = damageOf(worn.database, worn.teamId, 20)
  expect(leveled).toBeGreaterThan(damageOf(worn.database, worn.teamId) * 1.01)
  const found = await opened({ isWorn: false, isFound: true })
  expect(damageOf(found.other, found.added)).toBeCloseTo(leveled, 3)
  // (its own artifact stays as it is)
  expect(found.database.arts.values.map(({ level }) => level)).toEqual([0])
  const asIs = await opened({ isWorn: false, isFound: true, assume: false })
  expect(damageOf(asIs.other, asIs.added)).toBeLessThan(leveled * 0.99)
})
