/** A link to a team that counts its main stats at +20 has them there: what its sharer was shown */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { expect, it } from 'vitest'
import { addOwnTeam } from '../share/addOwnTeam'
import { teamToShare } from '../share/makeLink'
import { readSharedTeam } from '../share/ownTeam'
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

/** Bennett wears a +0 ATK goblet; `assume`: the team counts it at +20 */
async function opened(assume: boolean) {
  const { database, teamId, apply } = replayTeam(
    MEMBERS,
    'Bennett Q E N1 W15 -> Sucrose E N2',
    2
  )
  database.weapons.ensureEquipments()
  database.arts.new({
    setKey: 'NoblesseOblige',
    slotKey: 'goblet',
    rarity: 5,
    level: 0,
    mainStatKey: 'atk_',
    substats: [{ key: 'critRate_', value: 3.9 }],
    location: 'Bennett',
    lock: false,
  })
  apply()
  database.teams.set(teamId, (team) => {
    team.teamOpt!.assumeMaxMain = assume
  })
  const { own } = readSharedTeam(await teamToShare(database, teamId, settings))
  const other = new ArtCharDatabase(1, new SandboxStorage({}))
  return { database, teamId, other, added: addOwnTeam(other, own!)! }
}

it('is counted as its sharer had it, with the switch on or off', async () => {
  const off = await opened(false)
  const on = await opened(true)
  expect(damageOf(off.other, off.added)).toBeCloseTo(
    damageOf(off.database, off.teamId),
    3
  )
  const assumed = damageOf(on.database, on.teamId, 20)
  expect(assumed).toBeGreaterThan(damageOf(on.database, on.teamId) * 1.01)
  // (its own artifact stays as it is)
  expect(on.database.arts.values.map(({ level }) => level)).toEqual([0])
  expect(damageOf(on.other, on.added)).toBeCloseTo(assumed, 3)
})
