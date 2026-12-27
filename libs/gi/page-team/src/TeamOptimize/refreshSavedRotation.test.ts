import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { cadenceReplay, refreshSavedRotation } from './rotationReplay'
import {
  changedMembers,
  membersKey,
  noteHandEdit,
  readStored,
  saveRotationTiming,
  storageKey,
  writeStored,
} from './rotationStore'
import {
  i18nStub,
  replayTeam,
  withMemoryLocalStorage,
} from './tests/replayTeam'

const MEMBERS: CharacterKey[] = ['Bennett', 'Sucrose']
const TEXT = 'Bennett Q E N1 W15 -> Sucrose E N2 -> Bennett'

withMemoryLocalStorage()

function setup() {
  const { database, teamId, setTeamOpt, apply } = replayTeam(MEMBERS, TEXT)
  const bennettEvery = (burstEvery: number) =>
    setTeamOpt((o) => {
      const calc = defaultEnergyCalculator(MEMBERS)
      o.energySource = 'calculator'
      o.energyCalculator = {
        ...calc,
        members: {
          ...calc.members,
          Bennett: { ...calc.members.Bennett!, burstEvery },
        },
      }
    })
  const burstHits = () =>
    (database.teams.get(teamId)?.teamOpt?.attacks.Bennett ?? [])
      .filter((a) => a.path[0] === 'burst')
      .reduce((n, a) => n + (a.hits ?? 1), 0)
  const refresh = () =>
    refreshSavedRotation(database as never, teamId, {
      i18n: i18nStub,
      gender: 'F',
    })
  return {
    database,
    teamId,
    setTeamOpt,
    apply,
    bennettEvery,
    burstHits,
    refresh,
  }
}

describe('refreshing the saved rotation away from its writer', () => {
  it('plays it again as the writer would when its Burst cadence changed', async () => {
    const { database, teamId, apply, bennettEvery, burstHits, refresh } =
      setup()
    apply()
    const everyRotation = burstHits()
    bennettEvery(2)
    expect(await refresh()).toBe(true)
    expect(cadenceReplay(database as never, teamId)).toBeUndefined()
    expect(burstHits()).toBeCloseTo(everyRotation / 2)
  })

  it('leaves a rotation that is up to date as it is', async () => {
    const { database, teamId, apply, burstHits, refresh } = setup()
    apply()
    const before = JSON.stringify(database.teams.get(teamId)?.teamOpt?.attacks)
    const hits = burstHits()
    expect(await refresh()).toBe(false)
    expect(burstHits()).toBe(hits)
    expect(JSON.stringify(database.teams.get(teamId)?.teamOpt?.attacks)).toBe(
      before
    )
  })

  describe('once a member changed on another page', () => {
    function geared() {
      const team = setup()
      const { database, teamId } = team
      const stat = { level: 20, substats: [], lock: false, rarity: 5 } as const
      const wear = (
        location: 'Bennett' | 'Sucrose',
        setKey: ArtifactSetKey
      ) => {
        for (const slotKey of allArtifactSlotKeys)
          database.arts.new({
            ...stat,
            setKey,
            slotKey,
            mainStatKey: slotKey === 'flower' ? 'hp' : 'atk_',
            location,
          })
      }
      const hold = (location: 'Bennett' | 'Sucrose', key: WeaponKey) =>
        database.weapons.new({
          key,
          level: 90,
          ascension: 6,
          refinement: 5,
          location,
          lock: false,
        })
      const teamOpt = () => database.teams.get(teamId)!.teamOpt!
      const damage = () =>
        evaluateTeamRotation(database, teamId, 'F', {
          arts: {},
          attacks: teamOpt().attacks,
        })!.total
      const changed = () => changedMembers(database as never, teamId)
      return { ...team, wear, hold, teamOpt, damage, changed }
    }

    it.each([
      [
        'a set',
        ({ wear }: ReturnType<typeof geared>) =>
          wear('Sucrose', 'ViridescentVenerer'),
      ],
      [
        'a weapon',
        ({ hold }: ReturnType<typeof geared>) =>
          hold('Sucrose', 'ThrillingTalesOfDragonSlayers'),
      ],
      [
        'a constellation',
        ({ database }: ReturnType<typeof geared>) =>
          database.chars.set('Bennett', (char) => {
            char.constellation = 6
          }),
      ],
    ])('plays it again with %s, as using it now would', async (_, change) => {
      const team = geared()
      team.apply()
      const before = team.teamOpt().attacks
      expect(team.changed()).toBe(false)
      change(team)
      expect(team.changed()).toBe(true)
      expect(await team.refresh()).toBe(true)
      expect(team.changed()).toBe(false)
      expect(team.teamOpt().attacks).not.toEqual(before)
      const [attacks, damage] = [team.teamOpt().attacks, team.damage()]
      // (played from nothing with the same members)
      writeStored(team.database as never, membersKey(team.teamId), null)
      expect(await team.refresh()).toBe(true)
      expect(team.teamOpt().attacks).toEqual(attacks)
      expect(team.damage()).toBe(damage)
      expect(await team.refresh()).toBe(false)
    })

    it('leaves it alone for a level, a single piece or the party’s order', () => {
      const team = geared()
      const { database, teamId, changed } = team
      team.apply()
      database.chars.set('Bennett', (char) => {
        char.talent.burst = 10
      })
      database.arts.new({
        setKey: 'ViridescentVenerer',
        slotKey: 'plume',
        rarity: 5,
        level: 20,
        mainStatKey: 'atk',
        substats: [],
        location: 'Sucrose',
        lock: false,
      })
      expect(changed()).toBe(false)
      database.teams.set(teamId, (t) => {
        t.loadoutData = [...t.loadoutData].reverse()
      })
      expect(changed()).toBe(false)
    })

    it('leaves attacks edited by hand alone', async () => {
      const team = geared()
      team.apply()
      noteHandEdit(team.database as never, team.teamId)
      team.setTeamOpt((o) => {
        o.attacks.Bennett!.pop()
      })
      const { attacks } = team.teamOpt()
      team.wear('Sucrose', 'ViridescentVenerer')
      expect(team.changed()).toBe(false)
      expect(await team.refresh()).toBe(false)
      expect(team.teamOpt().attacks).toBe(attacks)
    })

    it('does not count as an edit of the team', async () => {
      const team = geared()
      team.apply()
      const { database, teamId } = team
      database.teams.set(teamId, (t) => {
        t.lastEdit = 1000
      })
      team.wear('Sucrose', 'ViridescentVenerer')
      expect(await team.refresh()).toBe(true)
      expect(database.teams.get(teamId)!.lastEdit).toBe(1000)
    })

    it('plays one at Casual again once when its presses are worked out otherwise', async () => {
      const team = geared()
      const { teamId, changed, refresh } = team
      const database = team.database as never
      const print = () => readStored(database, membersKey(teamId))!
      team.apply()
      const pro = print()
      saveRotationTiming(database, teamId, { edits: {}, playerSkill: 'casual' })
      expect(await refresh()).toBe(true)
      expect(print().startsWith(pro)).toBe(true)
      expect(changed()).toBe(false)
      // (saved by the version before)
      writeStored(database, membersKey(teamId), pro)
      expect(changed()).toBe(true)
      expect(await refresh()).toBe(true)
      expect(await refresh()).toBe(false)
    })

    it('tries one that can’t be played only once', async () => {
      const team = geared()
      team.apply()
      const { attacks } = team.teamOpt()
      writeStored(team.database as never, storageKey(team.teamId), 'Nobody')
      team.wear('Sucrose', 'ViridescentVenerer')
      expect(team.changed()).toBe(true)
      expect(await team.refresh()).toBe(false)
      expect(team.changed()).toBe(false)
      expect(team.teamOpt().attacks).toBe(attacks)
    })
  })
})
