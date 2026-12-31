import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { beforeAll, describe, expect, it } from 'vitest'
import type { TeamInput } from '../catalog'
import { tabRotation } from '../fight'
import type { AgentNames } from '../names'
import { loadNames } from '../names'
import { askedTeam } from '../team'
import { createTeam } from '../teamDatabase'
import { englishText } from './englishText'
import { madeUpGood } from './madeUpGood'
import { testAgent } from './testAgent'

const crit = { critRate_: 33, critDMG_: 66 }
const huTao: TeamInput['members'][number] = {
  character: 'Hu Tao',
  level: 80,
  talents: { auto: 9, skill: 9, burst: 6 },
  weapon: { name: 'Homa', level: 80, ascension: 5 },
  artifacts: {
    sets: { Crimson: 4 },
    sands: 'hp_',
    goblet: 'pyro_dmg_',
    circlet: 'critRate_',
    substats: { ...crit, eleMas: 80 },
    pieces: { circlet: { rarity: 5, level: 16 } },
  },
}
const yelan: TeamInput['members'][number] = {
  character: 'Yelan',
  weapon: { name: 'Fav Bow' },
  artifacts: {
    sets: { 'Heart of Depth': 2, Noblesse: 2 },
    sands: 'hp_',
    goblet: 'hydro_dmg_',
    circlet: 'critDMG_',
    substats: { ...crit, enerRech_: 45 },
  },
}

let names: AgentNames
beforeAll(async () => {
  names = await loadNames(englishText)
})

/** A player's database with their gear, and what to save teams in it with */
function player() {
  const database = new ArtCharDatabase(1, new SandboxStorage())
  database.importGOOD(madeUpGood() as never, false, false, false)
  const { agent } = testAgent({ database })
  const save = (
    name: string,
    input: TeamInput,
    {
      isEquipped = false,
      fields = {},
      ...changes
    }: {
      isEquipped?: boolean
      fields?: Record<string, string>
      enemyOverride?: Record<string, number>
    } = {}
  ) => {
    const team = askedTeam(input, names, (characterKey) => ({
      ...askedTeam(
        { members: [{ character: characterKey }] },
        names,
        undefined as never
      ).members[0]!,
    }))
    const id = createTeam(database, team, names, { builds: !isEquipped })
    database.teams.set(id, { name, ...changes })
    if (input.rotation)
      database.teams.setRotationFields(id, {
        Text: input.rotation,
        Opener: input.opener ?? null,
        ...fields,
      })
    return id
  }
  return { database, agent, save }
}

const raidenTeam = ['Raiden', 'Xingqiu', 'Bennett', 'Xiangling'].map(
  (character) => ({ character })
)
const raidenRotation =
  'Raiden E -> Xingqiu E Q N1 -> Bennett Q E -> Xiangling Q E -> Raiden Q N4C N4C'

describe('the saved teams', () => {
  it('are listed, the last changed first, and found by who is in them', async () => {
    const { agent, save, database } = player()
    const first = save('Tao', { members: [huTao, yelan] })
    const last = save('National', {
      members: raidenTeam,
      rotation: raidenRotation,
    })
    database.teams.set(first, { lastEdit: 1 })
    database.teams.set(last, { lastEdit: 2 })
    const { data, text } = await agent.call('list_teams', {})
    expect(data).toEqual({
      count: 2,
      teams: [
        {
          name: 'National',
          members: ['Raiden Shogun', 'Xingqiu', 'Bennett', 'Xiangling'],
          hasRotation: true,
        },
        { name: 'Tao', members: ['Hu Tao', 'Yelan'], hasRotation: false },
      ],
    })
    expect(text).toContain('Tao: Hu Tao, Yelan (no rotation)')
    const { data: withYelan } = await agent.call('list_teams', {
      with: ['Yelan'],
    })
    expect(withYelan).toMatchObject({ count: 1, teams: [{ name: 'Tao' }] })
  })

  it('come back as they were given', async () => {
    const { agent, save } = player()
    const input: TeamInput = {
      members: [huTao, yelan],
      rotation: 'Yelan E Q? N1 -> Hu Tao E 6[N2 CA D]',
      opener: 'Yelan Q E -> Hu Tao E 6[N2 CA D]',
      enemy: { level: 95, resistance: 30 },
    }
    save('Tao', input)
    const { data } = await agent.call('list_teams', { team: 'tao' })
    const { team, notes } = data as { team: TeamInput; notes: string[] }
    expect(notes).toEqual([])
    const asGiven = await agent.call('simulate_team', input)
    const asSaved = await agent.call('simulate_team', team)
    expect((asSaved.data as { dps: number }).dps).toBe(
      (asGiven.data as { dps: number }).dps
    )
  })

  it('wear what the player has on, where they do so there', async () => {
    const { agent, save } = player()
    save(
      'National',
      { members: raidenTeam, rotation: raidenRotation },
      { isEquipped: true }
    )
    const { data } = await agent.call('list_teams', { team: 'National' })
    expect(data).toMatchObject({
      team: {
        members: [
          { character: 'Raiden Shogun', equipped: true },
          { character: 'Xingqiu', equipped: true },
          { character: 'Bennett', equipped: true },
          { character: 'Xiangling', equipped: true },
        ],
        rotation: raidenRotation,
      },
      notes: [],
    })
  })

  it('keep their boss, their buffs and how they are played', async () => {
    const { agent, save, database } = player()
    const input: TeamInput = {
      members: [huTao, yelan],
      rotation: 'Yelan E Q? N1 -> Hu Tao E 6[N2 CA D]',
      enemy: { boss: 'Wavebinder: Stormfang', difficulty: 'fearless' },
      fight: {
        startingEnergy: 'full',
        startingHp: { 'Hu Tao': 40 },
        rotationsCounted: 2,
        playerSkill: 'normal',
        ping: 50,
      },
      buffs: { team: { atk_: 20 }, 'Hu Tao': { charged_dmg_: 10 } },
    }
    const { timing } = tabRotation(askedTeam(input, names, undefined as never))
    save('Stygian', input, { fields: { Timing: JSON.stringify(timing) } })
    const { data } = await agent.call('list_teams', { team: 'Stygian' })
    const { team, notes } = data as { team: TeamInput; notes: string[] }
    expect(notes).toEqual([])
    const { enemy, fight, buffs } = input
    expect(team).toMatchObject({ enemy, fight, buffs })

    const id = save('Resists', {
      members: [huTao, yelan],
      rotation: input.rotation,
      enemy: { level: 95, resistances: { pyro: 70 } },
    })
    const enemyOf = async () =>
      (
        (await agent.call('list_teams', { team: 'Resists' })).data as {
          team: TeamInput
        }
      ).team.enemy
    expect(await enemyOf()).toEqual({
      level: 95,
      resistance: 10,
      resistances: { pyro: 70 },
    })
    database.teams.set(id, { enemyOverride: {} })
    expect(await enemyOf()).toBeUndefined()
  })

  it('say what is left out of them', async () => {
    const { agent, save } = player()
    save('Bare', { members: raidenTeam })
    save(
      'Edited',
      { members: raidenTeam, rotation: raidenRotation },
      {
        fields: {
          Timing: JSON.stringify({
            edits: {
              0: { characterKey: 'RaidenShogun', text: 'E', frames: 9 },
            },
          }),
        },
      }
    )
    const notesOf = async (team: string) =>
      (
        (await agent.call('list_teams', { team })).data as { notes: string[] }
      ).notes.join('\n')
    expect(await notesOf('Bare')).toContain('No rotation is written')
    expect(await notesOf('Edited')).toContain('lengths of their own')
  })

  it('are told apart, and suggested', async () => {
    const { agent, save } = player()
    save('Mine', { members: raidenTeam })
    save('Mine', { members: [huTao, yelan] })
    const { data } = await agent.call('list_teams', {})
    expect(
      (data as { teams: { name: string }[] }).teams.map((t) => t.name).sort()
    ).toEqual(['Mine', 'Mine (2)'])
    await expect(agent.call('list_teams', { team: 'Vape' })).rejects.toThrow(
      'No saved team is called "Vape". There are: "Mine'
    )
    await expect(testAgent().agent.call('list_teams', {})).rejects.toThrow(
      'No teams are saved here'
    )
  })
})
