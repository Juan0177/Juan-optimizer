/**
 * Team optimize's replay of a written rotation in the replay worker (`backgroundTeamReplay`: its
 * snapshot of the team's part of the database) plays what it plays on the page's database: the
 * Optimize gear dialog's timed set effects, every set a candidate
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  databaseSnapshot,
  parseFrameData,
  parseTiming,
  simTeamOf,
  teamOptMembers,
  writtenKqmReplay,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { setup, teams } from './playedTeams'

describe('a team replay on the replay worker’s snapshot', () => {
  for (const team of teams.slice(0, 4))
    it(`${team.name}: the same attacks as on the page`, () => {
      const { database, teamId } = setup(team)
      const { dbIndex, entries } = databaseSnapshot(database, { teamId })
      const copy = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
      const [page, worker] = [database, copy].map((db) => {
        const members = teamOptMembers(db, teamId)
        const own = simTeamOf(members, db).gear
        return writtenTeamReplay({
          database: db,
          teamId,
          members,
          gender: 'F',
          teamOpt: initTeamOpt(),
          names: team.members.map((characterKey) => ({
            characterKey,
            name: characterKey,
          })),
          text: team.text,
          opener: '',
          timing: parseTiming(null),
          frameData: parseFrameData(null),
          includeEnergy: false,
        })!({
          gear: Object.fromEntries(
            Object.entries(own).map(([k, gear]) => [
              k,
              {
                ...gear,
                candidates: { sets: allArtifactSetKeys, weapons: [] },
              },
            ])
          ),
          overrides: {},
        }).attacks
      })
      expect(Object.values(page).flat().length).toBeGreaterThan(4)
      expect(worker).toEqual(page)
    })

  it('KQM replay on a slim snapshot (omitTeamAttacks) matches the page database', () => {
    const team = teams[0]
    const { database, teamId } = setup(team)
    const { dbIndex, entries } = databaseSnapshot(database, {
      teamId,
      omitTeamAttacks: true,
    })
    const copy = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
    const [page, worker] = [database, copy].map((db) => {
      const members = teamOptMembers(db, teamId)
      const own = simTeamOf(members, db).gear
      return writtenKqmReplay({
        database: db,
        teamId,
        members,
        gender: 'F',
        teamOpt: initTeamOpt(),
        names: team.members.map((characterKey) => ({
          characterKey,
          name: characterKey,
        })),
        text: team.text,
        opener: '',
        timing: parseTiming(null),
        frameData: parseFrameData(null),
      })!({
        constellations: {},
        gear: Object.fromEntries(
          Object.entries(own).map(([k, gear]) => [
            k,
            {
              ...gear,
              candidates: { sets: allArtifactSetKeys, weapons: [] },
            },
          ])
        ),
        overrides: { ownBuild: false },
      })
    })
    expect(worker.attacks).toEqual(page.attacks)
    expect(worker.energy).toEqual(page.energy)
  })
})
