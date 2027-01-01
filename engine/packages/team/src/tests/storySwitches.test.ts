import { SandboxStorage } from '@genshin-optimizer/common/database'
import { TRAVELER_STORY } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  LoadoutDatum,
  StatFilters,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { tapeValues } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { constValue, teamRotationNodes } from '../objective'
import { createTeamProgram } from '../teamProgram'
import { addBuffStates } from '../teamProgramPlay'

const keys: CharacterKey[] = ['TravelerDendro', 'Xiangling']
const story = TRAVELER_STORY.map((name) => ({
  owner: 'TravelerDendro' as const,
  path: ['Traveler', name],
}))
const states = story.map((ref) => ({ ...ref, value: 'on' }))
const attacks: TeamOpt['attacks'] = {
  TravelerDendro: [
    { path: ['skill', 'dmg'], hits: 1, hitMode: 'avgHit', states },
  ],
  Xiangling: [{ path: ['burst', 'dmgNado'], hits: 1, hitMode: 'avgHit' }],
}
const filter: StatFilters = {
  [JSON.stringify(['basic', 'enerRech_'])]: [{ value: 150, disabled: false }],
}

/** The Traveler's and Xiangling's Energy Recharge as a run asks for it, and the play's damage */
function asked({ unlocked, timed }: { unlocked: boolean; timed: boolean }) {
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
  const teamCharIds = keys.map((key) => database.teamChars.new(key))
  const switches: Partial<Record<string, Record<string, string>>> = {
    Traveler: Object.fromEntries(TRAVELER_STORY.map((name) => [name, 'on'])),
  }
  if (unlocked)
    database.teamChars.set(teamCharIds[0], { conditional: switches })
  const teamId = database.teams.new({
    loadoutData: teamCharIds.map((teamCharId) => ({
      teamCharId,
    })) as LoadoutDatum[],
    teamOpt: {
      ...initTeamOpt(),
      attacks,
      ...(timed && { rotationBuffs: story }),
    },
  })
  const statFilters = { TravelerDendro: filter, Xiangling: filter }
  const nodes = teamRotationNodes(database, teamId, 'F', {
    arts: {},
    attacks,
    statFilters,
  })!
  const contexts = new Map()
  addBuffStates(contexts, attacks)
  const program = createTeamProgram(database, teamId, 'F', {}, {}, contexts)!
  const { tape, constraints } = program.everyone({
    play: program.plan(attacks),
    statFilters,
  })
  const values = tapeValues(
    tape,
    tape.columns.map(() => 0)
  )
  return {
    direct: nodes.constraints.map(({ value }) => constValue(value)),
    shared: constraints.map(({ step }) => values[step]),
    damage: nodes.terms.reduce((sum, { node }) => sum + constValue(node), 0),
  }
}

describe('the Traveler’s story bonuses in what a run asks for', () => {
  it('count once a written rotation takes them as unlocked, whatever the switches say', () => {
    for (const unlocked of [false, true]) {
      const { direct, shared } = asked({ unlocked, timed: true })
      expect(direct[0]).toBeCloseTo(1.2, 9)
      expect(direct[1]).toBeCloseTo(1, 9)
      expect(shared).toEqual(direct)
    }
  })

  it('are as the switches are without one', () => {
    expect(asked({ unlocked: false, timed: false }).direct[0]).toBeCloseTo(1, 9)
    expect(asked({ unlocked: true, timed: false }).direct[0]).toBeCloseTo(
      1.2,
      9
    )
  })

  it('leave the damage of its attacks, which list them, as it is', () => {
    const { damage } = asked({ unlocked: false, timed: false })
    expect(damage).toBeGreaterThan(0)
    expect(asked({ unlocked: false, timed: true }).damage).toBeCloseTo(
      damage,
      6
    )
    expect(asked({ unlocked: true, timed: true }).damage).toBeCloseTo(damage, 6)
  })
})
