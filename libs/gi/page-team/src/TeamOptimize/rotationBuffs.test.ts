/**
 * A written rotation decides the buffs it times: its attacks list them wherever they are on, and the
 * members' switches for them, left on from before or flipped later, change nothing in its damage.
 */
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import {
  isRotationBuff,
  memberPage,
  setMemberPageState,
  teamConditionals,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import {
  applyTeamRotation,
  initTeamOpt,
  teamRotationExport,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { kqmOwnSetUp } from './kqmOwn'
import { refreshSavedRotation } from './rotationReplay'
import {
  i18nStub,
  replayTeam,
  withMemoryLocalStorage,
} from './tests/replayTeam'
import {
  damageInputsKey,
  kqmRotationSetUp,
  sameRunSettings,
} from './useTeamOpt'

const MEMBERS: CharacterKey[] = ['Bennett', 'Sucrose']
// (Sucrose's last hits land once Bennett's field is over, the rest inside it)
const TEXT = 'Bennett Q E N1 -> Sucrose E N4 W15 N2'
const FIELD = { owner: 'Bennett' as const, path: ['Bennett', 'activeInArea'] }

withMemoryLocalStorage()

function setup() {
  const team = replayTeam(MEMBERS, TEXT)
  const { database, teamId, members, setTeamOpt } = team
  const teamOpt = () => database.teams.get(teamId)!.teamOpt!
  const flip = (value: string | undefined) =>
    database.teamChars.set(members[0].teamCharId, (teamChar) => {
      teamChar.conditional = value ? { Bennett: { activeInArea: value } } : {}
    })
  const damage = () =>
    evaluateTeamRotation(database, teamId, 'F', {
      arts: {},
      attacks: teamOpt().attacks,
    })!.total
  /** The rotation as versions before the list saved it */
  const forgetBuffs = () =>
    setTeamOpt((o) => {
      delete o.rotationBuffs
    })
  const refresh = () =>
    refreshSavedRotation(database as never, teamId, {
      i18n: i18nStub,
      gender: 'F',
    })
  return { ...team, teamOpt, flip, damage, forgetBuffs, refresh }
}

describe('the buffs a written rotation times', () => {
  it('are kept with it, and flipping their switches later changes no damage', () => {
    const { apply, teamOpt, flip, damage, database, teamId } = setup()
    apply()
    expect(isRotationBuff(teamOpt(), FIELD)).toBe(true)
    const played = damage()
    expect(played).toBeGreaterThan(0)
    flip('activeInArea')
    expect(damage()).toBe(played)
    expect(
      teamConditionals(database, teamId).filter(
        (c) => c.ref.owner === 'Bennett'
      )
    ).toEqual([])
  })

  it('are played the same with their switches on already', () => {
    const { apply, teamOpt, flip, damage } = setup()
    apply()
    const [attacks, played] = [teamOpt().attacks, damage()]
    flip('activeInArea')
    apply()
    expect(teamOpt().attacks).toEqual(attacks)
    expect(damage()).toBe(played)

    const switchedOnFirst = setup()
    switchedOnFirst.flip('activeInArea')
    switchedOnFirst.apply()
    expect(switchedOnFirst.teamOpt().attacks).toEqual(attacks)
    expect(switchedOnFirst.damage()).toBeCloseTo(played, 6)
  })

  it('show on a member’s own pages as most of its hits have them', () => {
    const { apply, database, teamId } = setup()
    const field = (key: CharacterKey) =>
      memberPage(database, teamId, key)!.stateOf(FIELD)
    expect(field('Sucrose')).toMatchObject({ value: '', timed: false })
    apply()
    expect(field('Bennett')).toEqual({
      value: 'activeInArea',
      automatic: { value: 'activeInArea', from: 'rotation', share: 1 },
      byHand: false,
      timed: true,
    })
    const { automatic } = field('Sucrose')
    expect(automatic.value).toBe('activeInArea')
    expect(automatic.share).toBeGreaterThan(0.5)
    expect(automatic.share).toBeLessThan(1)
    const page = memberPage(database, teamId, 'Sucrose')!
    expect(page.onField).toBe('Sucrose')
    expect(page.conditionals.Bennett).toMatchObject({
      Bennett: { activeInArea: 'activeInArea' },
    })
    expect(page.conditionals.Bennett?.Bennett).not.toHaveProperty('timeline')
  })

  it('are nobody’s to set: the rotation says when they are on', () => {
    const { apply, database, teamId } = setup()
    apply()
    const field = () => memberPage(database, teamId, 'Sucrose')!.stateOf(FIELD)
    const [before, team] = [field(), database.teams.get(teamId)]
    setMemberPageState(database, teamId, 'Sucrose', FIELD, '')
    expect(field()).toEqual(before)
    expect(database.teams.get(teamId)).toBe(team)
  })

  it('are worked out once for a rotation saved before they were kept, not for edited attacks', async () => {
    const { apply, teamOpt, forgetBuffs, refresh, setTeamOpt } = setup()
    apply()
    const attacks = teamOpt().attacks
    forgetBuffs()
    expect(await refresh()).toBe(true)
    expect(isRotationBuff(teamOpt(), FIELD)).toBe(true)
    expect(teamOpt().attacks).toEqual(attacks)
    expect(await refresh()).toBe(false)

    forgetBuffs()
    setTeamOpt((o) => {
      o.attacks.Bennett![0].hits += 1
    })
    expect(await refresh()).toBe(false)
    expect(teamOpt().rotationBuffs).toBeUndefined()
  })

  it('leave a result found before they were kept up to date', () => {
    const { apply, teamOpt, flip, database, teamId } = setup()
    apply()
    flip('activeInArea')
    const now = teamOpt()
    // (as it was saved: the attacks said only where a buff that is switched on is off)
    const { rotationBuffs: _, ...before } = structuredClone(now) as TeamOpt
    for (const list of Object.values(before.attacks))
      for (const attack of list ?? []) delete attack.states
    expect(sameRunSettings(before, now)).toBe(true)
    before.attacks.Sucrose![0].hits += 1
    expect(sameRunSettings(before, now)).toBe(false)
    // (a result found since is told apart by its buffs too)
    const edited = structuredClone(now)
    delete edited.attacks.Bennett!.find((a) => a.states)!.states
    expect(sameRunSettings(edited, now)).toBe(false)

    const key = damageInputsKey(database, teamId)
    const everySwitch = damageInputsKey(database, teamId, true)
    expect(everySwitch).not.toBe(key)
    flip(undefined)
    expect(damageInputsKey(database, teamId)).not.toBe(everySwitch)
  })

  it('stay off in KQM’s own switches, which the copied attacks list too', () => {
    const { apply, flip, setTeamOpt, teamOpt, database, teamId } = setup()
    apply()
    database.teams.set(teamId, (team) => {
      team.conditional = {
        ...team.conditional,
        reaction: { superconduct: 'on' },
      } as never
    })
    flip('activeInArea')
    setTeamOpt(kqmRotationSetUp)
    kqmOwnSetUp(database as never, teamId)
    const kqm = teamOpt().kqm!
    expect(kqm.passives?.Bennett?.['Bennett']).toBeUndefined()
    expect(kqm.teamConditional?.reaction).toEqual({ superconduct: 'on' })
  })

  it('go with the rotation to another team', () => {
    const { apply, teamOpt } = setup()
    apply()
    const copied = teamRotationExport(teamOpt(), MEMBERS)
    const other = setup()
    other.flip('activeInArea')
    other.setTeamOpt((o) => {
      applyTeamRotation(o, copied, MEMBERS)
    })
    expect(other.teamOpt().rotationBuffs).toEqual(teamOpt().rotationBuffs)
    const played = other.damage()
    other.flip(undefined)
    expect(other.damage()).toBe(played)
  })
})

describe('a result found with a written rotation', () => {
  const settings = () => {
    const energyCalculator = defaultEnergyCalculator(MEMBERS, 19)
    energyCalculator.members.Bennett!.favoniusProcs = 1
    return {
      ...initTeamOpt(),
      attacks: { Bennett: [{ path: ['skill', 'press'], hits: 1 }] },
      energyCalculator,
    } as TeamOpt
  }

  it('is up to date once its gear, and so what the rotation plays, is in use', () => {
    const now = settings()
    now.attacks.Bennett![0].states = [{ ...FIELD, value: 'activeInArea' }]
    now.energyCalculator!.nightsoulBursts = 2
    now.energyCalculator!.members.Bennett!.favoniusProcs = 3
    expect(sameRunSettings(settings(), now, true)).toBe(true)
    expect(sameRunSettings(settings(), now)).toBe(false)
  })

  it.each<[string, (o: TeamOpt) => void]>([
    ['a member is kept', (o) => (o.keep = ['Bennett'])],
    [
      'an Energy input is set by hand',
      (o) => {
        const member = o.energyCalculator!.members.Bennett!
        member.favoniusProcs = 3
        member.edited = ['favoniusProcs']
      },
    ],
    ['the fight is shorter', (o) => (o.energyCalculator!.clearTime = 30)],
  ])('is not once %s', (_, change) => {
    const now = settings()
    change(now)
    expect(sameRunSettings(settings(), now, true)).toBe(false)
  })
})
