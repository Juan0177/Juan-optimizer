// @vitest-environment jsdom
/** A team's pages as the app opens them, on a real database: what they say, and what they change */
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import {
  hasTeamAttacks,
  memberPage,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  LocationCharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, LoadoutDatum } from '@genshin-optimizer/gi/db'
import type { TCWorkerResult } from '@genshin-optimizer/gi/solver-tc'
import { input } from '@genshin-optimizer/gi/wr'
import { act, fireEvent, waitFor } from '@testing-library/react'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  manualAttacksKey,
  rotationIdOf,
  storageKey,
  writeStored,
} from '../TeamOptimize/rotationStore'
import {
  replayTeam,
  withMemoryLocalStorage,
} from '../TeamOptimize/tests/replayTeam'
import { click, control, dialog, folded, panel, text } from './onPage'
import { openTeam, standInForBrowser } from './openTeam'
import { testTeam } from './testTeam'

// (as the site has it)
vi.mock('../featureFlags', () => ({ kqmTheorycraftingEnabled: true }))
withMemoryLocalStorage()
// (whole pages: slow on a busy machine)
vi.setConfig({ testTimeout: 60_000 })
beforeAll(standInForBrowser)

const errors: string[] = []
beforeEach(() => {
  errors.length = 0
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    const text = args.map(String).join(' ')
    // (jsdom knows no container queries)
    if (!text.includes('Could not parse CSS stylesheet')) errors.push(text)
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  expect(errors).toEqual([])
})

const vaporize = () =>
  testTeam([
    { key: 'HuTao', weapon: 'StaffOfHoma', set: 'CrimsonWitchOfFlames' },
    { key: 'Sucrose', set: 'ViridescentVenerer' },
    { key: 'Bennett', set: 'NoblesseOblige', constellation: 6 },
    { key: 'Xingqiu', constellation: 6 },
  ])

/** Sets a member's optimization target */
const optimizeFor = (
  { database, teamCharIdOf }: ReturnType<typeof testTeam>,
  key: CharacterKey,
  optimizationTarget: string[]
) =>
  database.optConfigs.set(
    database.teamChars.get(teamCharIdOf(key))!.optConfigId,
    { optimizationTarget }
  )

/** Has a member use a theorycraft copy of its gear; returns that build as it then is */
function theorycraft(
  { database, teamId, teamCharIdOf }: ReturnType<typeof testTeam>,
  key: CharacterKey
) {
  const { equippedWeapon, equippedArtifacts } = database.chars.get(key)!
  const buildTcId = database.buildTcs.newFromBuild(
    key,
    database.weapons.get(equippedWeapon),
    Object.values(equippedArtifacts).map((id) => database.arts.get(id)),
    teamCharIdOf(key)
  )!
  database.teams.set(teamId, ({ loadoutData }) => ({
    loadoutData: loadoutData.map((datum) =>
      datum?.teamCharId === teamCharIdOf(key)
        ? { ...datum, buildType: 'tc' as const, buildTcId }
        : datum
    ),
  }))
  return () => database.buildTcs.get(buildTcId)!
}

/** The page's switches by name, but for Compare's: it shows another build's figures */
const switches = () =>
  [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    .map((el) => text(el.labels?.[0] ?? el))
    .filter((name) => !/compare/i.test(name))
describe('the pages of a team', () => {
  it.each([
    ['', ['Members', 'Staff of Homa', 'No rotation yet']],
    ['HuTao', ['Gear', 'Stats and damage']],
    ['HuTao/talent', ['Normal Attack', 'Skill', 'Burst']],
    ['HuTao/optimize', ['Artifact sets', 'Main stats', 'Generate builds']],
    ['HuTao/upopt', ['Stat value', 'Artifacts to level']],
    ['optimize', ['Write rotation', 'Members']],
    ['kqm', ['KQM']],
  ])('open at “%s”', async (path, says) => {
    await openTeam(vaporize(), path)
    for (const word of says) expect(text()).toContain(word)
  })

  it('open with one member, and with none', async () => {
    const one = await openTeam(testTeam([{ key: 'Furina' }]))
    expect(text()).toContain('Furina')
    one.unmount()
    await openTeam(testTeam([]))
    expect(control(/Add character/i)).toBeTruthy()
  })
})

const holdIn =
  (database: ArtCharDatabase) =>
  (location: LocationCharacterKey, key: WeaponKey) =>
    database.weapons.new({
      key,
      level: 90,
      ascension: 6,
      refinement: 1,
      location,
      lock: false,
    })

const ROTATION = 'Bennett Q E N1 -> Sucrose E N4 W15 N2'
/** Bennett and Sucrose with a played rotation: her last hits land once his field is over */
function played(
  members: CharacterKey[] = ['Bennett', 'Sucrose'],
  rotation = ROTATION,
  weapons: Partial<Record<LocationCharacterKey, WeaponKey>> = {}
) {
  const team = replayTeam(members, rotation)
  const { database, teamId } = team
  const hold = holdIn(database)
  for (const [key, weapon] of Object.entries(weapons))
    hold(key as LocationCharacterKey, weapon)
  team.apply()
  return {
    ...team,
    hold,
    teamNow: () => database.teams.get(teamId)!,
    membersNow: () =>
      teamOptMembers(database, teamId).map((m) => m.characterKey),
    dps: (key?: CharacterKey) => {
      const { teamOpt } = database.teams.get(teamId)!
      const { total, byMember } = evaluateTeamRotation(database, teamId, 'F', {
        arts: {},
        attacks: teamOpt!.attacks,
      })! as unknown as { total: number; byMember: Record<string, number> }
      return (key ? byMember[key] : total) / teamOpt!.rotationTime!
    },
  }
}

/** The same attacks, entered by hand: nothing says when a buff is on */
function byHand() {
  const team = played(undefined, undefined, {
    Bennett: 'SkywardBlade',
    Sucrose: 'SacrificialFragments',
  })
  writeStored(team.database, manualAttacksKey(rotationIdOf(team.teamId)), '1')
  team.setTeamOpt((teamOpt) => {
    delete teamOpt.rotationBuffs
    for (const list of Object.values(teamOpt.attacks))
      for (const attack of list ?? []) {
        delete attack.states
        delete attack.limits
      }
  })
  return team
}

/** (a rotation played and worked out on a busy machine) */
const slow = { timeout: 30_000 }

describe('the Team page', () => {
  it('has the DPS of the rotation with the gear the team has', async () => {
    const team = played()
    await openTeam(team)
    const shown = () =>
      `Team DPS${Math.round(team.dps()).toLocaleString('en-US')}`
    await waitFor(() => expect(text()).toContain(shown()), slow)
    // (the rotation is played again with a weapon that lasts into it)
    const { attacks } = team.teamNow().teamOpt!
    await act(
      async () => void team.hold('Sucrose', 'ThrillingTalesOfDragonSlayers')
    )
    await waitFor(
      () => expect(team.teamNow().teamOpt!.attacks).not.toEqual(attacks),
      slow
    )
    await waitFor(() => expect(text()).toContain(shown()), slow)
  })

  it('takes over the team’s KQM rotation in one click, and Undo gives it back', async () => {
    const team = replayTeam(['Bennett', 'Sucrose'], ROTATION)
    writeStored(
      team.database,
      storageKey(rotationIdOf(team.teamId, true)),
      ROTATION
    )
    team.apply(true)
    const teamNow = () => team.database.teams.get(team.teamId)!
    const before = teamNow()
    await openTeam(team)
    expect(text()).toContain('KQM rotation')
    expect(text()).not.toContain('No rotation yet')
    expect(hasTeamAttacks(teamNow().teamOpt)).toBe(false)
    click('Use this rotation')
    await waitFor(() => expect(text()).toMatch(/Team DPS[\d,]+/), slow)
    // (played with the members' own gear, it says when each buff is on)
    expect(teamNow().teamOpt!.rotationBuffs?.length).toBeGreaterThan(0)
    expect(text()).not.toContain('Use this rotation')
    click('Undo')
    expect(teamNow().teamOpt).toEqual(before.teamOpt)
    expect(teamNow().rotationDocuments).toEqual(before.rotationDocuments)
    click('Use this rotation')
    await waitFor(
      () => expect(teamNow().teamOpt!.rotationBuffs?.length).toBeGreaterThan(0),
      slow
    )
  })

  it('shows no damage of one rotation over the length of another', async () => {
    vi.stubGlobal('Worker', undefined)
    const team = replayTeam(['Bennett', 'Sucrose'], ROTATION)
    const hold = holdIn(team.database)
    hold('Bennett', 'SkywardBlade')
    hold('Sucrose', 'SacrificialFragments')
    writeStored(
      team.database,
      storageKey(rotationIdOf(team.teamId, true)),
      ROTATION
    )
    team.apply(true)
    // (as with other gear on the KQM tab, which waits longer for its Bursts)
    team.setTeamOpt((teamOpt) => {
      teamOpt.kqm!.rotationTime = 60
    })
    const buffs = () =>
      team.database.teams.get(team.teamId)!.teamOpt!.rotationBuffs?.length
    const seen = new Set<string | undefined>()
    const use = async () => {
      click('Use this rotation')
      const see = () => seen.add(/Team DPS([\d,]+)/.exec(text())?.[1])
      see()
      await waitFor(() => {
        see()
        expect(buffs()).toBeGreaterThan(0)
      }, slow)
      await waitFor(() => {
        see()
        expect(text()).toMatch(/Team DPS[1-9]/)
      }, slow)
    }
    await openTeam(team)
    await use()
    click('Undo')
    await use()
    await act(() => new Promise((done) => setTimeout(done, 400)))
    seen.add(/Team DPS([\d,]+)/.exec(text())?.[1])
    seen.delete(undefined)
    expect(seen.size).toBe(1)
    vi.unstubAllGlobals()
  })

  it('does not offer a KQM rotation with someone who has left the team', async () => {
    const team = replayTeam(['Bennett', 'Sucrose'], ROTATION)
    team.apply(true)
    writeStored(
      team.database,
      storageKey(rotationIdOf(team.teamId, true)),
      `${ROTATION} -> Xiangling E Q`
    )
    await openTeam(team)
    expect(text()).toContain('No rotation yet')
    expect(control('Use this rotation')).toBeUndefined()
  })

  it('takes a member out, and Undo brings it back with its attacks', async () => {
    const team = played()
    await openTeam(team)
    const { loadoutData, teamOpt } = team.teamNow()
    expect(teamOpt!.attacks.Bennett!.length).toBeGreaterThan(0)
    click('Change, move or remove')
    click('Remove from team')
    expect(team.membersNow()).toEqual(['Sucrose'])
    expect(team.teamNow().teamOpt?.attacks.Bennett).toBeUndefined()
    expect(text()).toContain('Bennett removed from the team')
    click('Undo')
    expect(team.teamNow().loadoutData).toEqual(loadoutData)
    expect(team.teamNow().teamOpt!.attacks).toEqual(teamOpt!.attacks)
  })
})

describe('members changing places on Team optimize', () => {
  it('leave the rotation as it was played', async () => {
    const team = played()
    await openTeam(team, 'optimize')
    // (played once more on opening, at the Bursts its runs count on)
    await waitFor(
      () =>
        expect(team.teamNow().rotationDocuments!.inventory!.Cadence).not.toBe(
          '[]'
        ),
      slow
    )
    const { rotationDocuments, teamOpt, lastEdit } = team.teamNow()
    click('Change, move or remove')
    click('Move right')
    expect(team.membersNow()).toEqual(['Sucrose', 'Bennett'])
    // (time enough for it to be played again)
    await act(async () => await new Promise((done) => setTimeout(done, 1500)))
    expect(text()).not.toContain('played again')
    expect(team.teamNow().rotationDocuments).toEqual(rotationDocuments)
    expect(team.teamNow().teamOpt).toEqual(teamOpt)
    expect(team.teamNow().lastEdit).toBe(lastEdit)
  })
})

describe('a rotation saved before it kept the buffs it times', () => {
  const older = () => {
    const team = played()
    team.setTeamOpt((teamOpt) => {
      delete teamOpt.rotationBuffs
    })
    return team
  }

  it.each(['', 'Bennett'])('is played again on opening “%s”', async (path) => {
    const team = older()
    await openTeam(team, path)
    await waitFor(() =>
      expect(team.teamNow().teamOpt!.rotationBuffs?.length).toBeGreaterThan(0)
    )
  })

  it('is left alone once its attacks were edited', async () => {
    const team = older()
    team.setTeamOpt((teamOpt) => {
      teamOpt.attacks.Bennett!.pop()
    })
    const { attacks } = team.teamNow().teamOpt!
    await openTeam(team)
    expect(team.teamNow().teamOpt!.attacks).toEqual(attacks)
  })
})

describe('the buffs on Team optimize', () => {
  const field = /inside the ability's field/
  // (what each is worth is worked out on the page: no worker answers here)
  beforeEach(() => void vi.stubGlobal('Worker', undefined))
  afterEach(() => void vi.unstubAllGlobals())

  it('are set there for attacks entered by hand, those that count', async () => {
    const team = byHand()
    await openTeam(team, 'optimize')
    click(/^Team buffs/)
    await waitFor(() => expect(control(field)).toBeTruthy(), slow)
    await waitFor(
      () => expect(text()).toMatch(/\+\d+\.\d% team DPS when on/),
      slow
    )
    const before = team.dps()
    click(field)
    await waitFor(() => expect(team.dps()).toBeGreaterThan(before))
    click(field)
    await waitFor(() => expect(team.dps()).toBeCloseTo(before))
  })

  it('are the rotation’s where one is written', async () => {
    await openTeam(played(), 'optimize')
    await waitFor(() => expect(text()).toMatch(/Extra buffs/), slow)
    expect(control(/^Team buffs/)).toBeUndefined()
    expect(text()).not.toContain('Buffs the rotation can’t tell')
  })

  it('on the enemy’s HP are set beside it until the enemy has HP', async () => {
    const team = played(['Diluc', 'Bennett'], 'Bennett Q E -> Diluc E E E N4', {
      Diluc: 'SerpentSpine',
      Bennett: 'SkywardBlade',
    })
    team.database.chars.set('Diluc', { constellation: 1 })
    await openTeam(team, 'optimize')
    const fold = /^Buffs the rotation can’t tell/
    await waitFor(() => expect(control(fold)).toBeTruthy(), slow)
    click(fold)
    const before = team.dps()
    const high = /HP/
    const own = () =>
      control(high, control(fold)!.closest('div')!.parentElement!)
    await waitFor(() => expect(own()).toBeTruthy(), slow)
    click(high, control(fold)!.closest('div')!.parentElement!)
    await waitFor(() => expect(team.dps()).toBeGreaterThan(before))
  })
})

describe('a member’s pages', () => {
  it('take the artifacts off, and Undo puts them back', async () => {
    const team = vaporize()
    await openTeam(team, 'HuTao')
    const worn = () =>
      Object.values(team.database.chars.get('HuTao')!.equippedArtifacts).filter(
        Boolean
      ).length
    expect(worn()).toBe(5)
    click('Take off artifacts')
    expect(worn()).toBe(0)
    click('Undo')
    expect(worn()).toBe(5)
  })

  it('save the gear as a build under a name of its own, and Undo removes it', async () => {
    const team = vaporize()
    await openTeam(team, 'HuTao')
    const saved = () => team.database.builds.forCharacter('HuTao')
    click('Save as a build')
    click('Save as a build')
    expect(new Set(saved().map((b) => b.name)).size).toBe(2)
    click('Undo')
    expect(saved()).toHaveLength(1)
  })

  it('count the buffs of a standard rotation where the team has none', async () => {
    const team = vaporize()
    const attack = () =>
      team.dataFor('HuTao').HuTao!.target.get(input.total.atk).value
    const alone = attack()
    const saved = JSON.stringify(team.database.teams.get(team.teamId))
    await openTeam(team, 'HuTao')
    expect(attack()).toBeGreaterThan(alone)
    expect(text()).toContain('With the buffs of a standard rotation')
    // (for its pages only: the team has none still)
    expect(JSON.stringify(team.database.teams.get(team.teamId))).toBe(saved)
  })

  it('count the buffs of the team’s KQM rotation before a standard one', async () => {
    const team = replayTeam(['Bennett', 'Sucrose'], ROTATION)
    writeStored(
      team.database,
      storageKey(rotationIdOf(team.teamId, true)),
      ROTATION
    )
    team.apply(true)
    await openTeam(team, 'Sucrose')
    expect(text()).toContain('With the buffs of the team’s KQM rotation')
  })

  it('light up the hit type clicked at once, the figures right after', async () => {
    const team = vaporize()
    await openTeam(team, 'HuTao')
    const hitMode = () =>
      team.database.teamChars.get(team.teamCharIdOf('HuTao'))!.hitMode
    const pressed = () =>
      control('CRIT Hit DMG')!.getAttribute('aria-pressed') === 'true'
    expect(pressed()).toBe(false)
    click('CRIT Hit DMG')
    expect(pressed()).toBe(true)
    expect(hitMode()).toBe('avgHit')
    await waitFor(() => expect(hitMode()).toBe('critHit'))
    // (changed elsewhere, back to what it was: the buttons follow)
    act(() => {
      team.database.teamChars.set(team.teamCharIdOf('HuTao'), {
        hitMode: 'avgHit',
      })
    })
    expect(pressed()).toBe(false)
  })

  it.each([
    ['a rotation of its own', () => played()],
    ['attacks entered by hand', () => byHand()],
    ['no rotation', () => vaporize()],
  ])('have no buff to switch: %s', async (_, make) => {
    const team = make()
    for (const path of ['', 'Bennett', 'Bennett/talent']) {
      const { unmount } = await openTeam(team, path)
      expect(switches()).toEqual([])
      expect(control(/inside the ability's field/)).toBeUndefined()
      if (path === 'Bennett/talent')
        expect(text()).toMatch(/inside the ability's field\s*(On|Off)/)
      unmount()
    }
  })

  it('equip a saved build of another’s gear, and Undo gives it back', async () => {
    const team = vaporize()
    const { database } = team
    const worn = (key: CharacterKey) => ({
      ...database.chars.get(key)!.equippedArtifacts,
    })
    const [hers, borrowed] = [worn('HuTao'), worn('Sucrose')]
    database.builds.new({
      characterKey: 'HuTao',
      name: 'Borrowed',
      artifactIds: borrowed,
      weaponId: database.chars.get('HuTao')!.equippedWeapon,
    })
    await openTeam(team, 'HuTao')
    click(/Switch build/)
    click('All builds…')
    click('Equip', dialog())
    expect(text(dialog())).toContain('Equip on Hu Tao')
    expect(text(dialog())).toMatch(/Sucrose/)
    click('Equip', dialog())
    expect(worn('HuTao')).toEqual(borrowed)
    expect(Object.values(worn('Sucrose')).filter(Boolean)).not.toEqual(
      Object.values(borrowed)
    )
    click('Undo')
    expect(worn('HuTao')).toEqual(hers)
    expect(worn('Sucrose')).toEqual(borrowed)
  })

  it('use, rename, duplicate and delete a build in the build list', async () => {
    const team = vaporize()
    const { database, teamId } = team
    const { equippedArtifacts, equippedWeapon } = database.chars.get('HuTao')!
    const buildId = database.builds.new({
      characterKey: 'HuTao',
      name: 'First',
      artifactIds: { ...equippedArtifacts },
      weaponId: equippedWeapon,
    })
    const saved = () => database.builds.forCharacter('HuTao').map((b) => b.name)
    const inUse = () => {
      const { buildType, buildId } = database.teams.get(teamId)!.loadoutData[0]!
      return buildType === 'real' ? buildId : buildType
    }
    await openTeam(team, 'HuTao')
    const openList = () => {
      click(/Switch build/)
      click('All builds…')
    }
    openList()
    click('Use', dialog())
    expect(inUse()).toBe(buildId)

    openList()
    click('Name and description', dialog())
    const name = dialog().querySelector<HTMLInputElement>('form input')!
    fireEvent.change(name, { target: { value: 'Renamed' } })
    fireEvent.blur(name)
    click('Done', dialog())
    expect(saved()).toEqual(['Renamed'])

    click('Duplicate', dialog())
    expect(saved()).toHaveLength(2)
    click('Undo')
    expect(saved()).toEqual(['Renamed'])

    click('Delete', dialog())
    expect(text(dialog())).toContain('Used by 1 team')
    click('Delete', dialog())
    expect([saved(), inUse()]).toEqual([[], 'equipped'])
    click('Undo')
    expect([saved(), inUse()]).toEqual([['Renamed'], buildId])
  })

  it('theorycraft copies of the gear, each under a name of its own', async () => {
    const team = vaporize()
    await openTeam(team, 'HuTao')
    const copy = () => {
      click(/Switch build/)
      click('All builds…')
      click('Theorycraft a copy', dialog())
    }
    copy()
    expect(text()).toContain('Back to Equipped')
    copy()
    const names = team.database.buildTcs
      .forCharacter('HuTao')
      .map((b) => b.name)
    expect([names.length, new Set(names).size]).toEqual([2, 2])
  })

  it('use a new loadout or a copy of a shared one, and Undo goes back', async () => {
    const team = vaporize()
    const { database, teamId, teamCharIdOf } = team
    const shared = teamCharIdOf('HuTao')
    database.teamChars.set(shared, { bonusStats: { atk: 100 } })
    database.teams.new({
      name: 'Another',
      loadoutData: [{ teamCharId: shared }] as LoadoutDatum[],
    })
    const now = () => database.teams.get(teamId)!.loadoutData[0]!.teamCharId
    const loadouts = () =>
      database.teamChars.values.filter((c) => c.key === 'HuTao').length
    await openTeam(team, 'HuTao')
    click('Edit loadout')
    click('New loadout')
    expect(now()).not.toBe(shared)
    expect(database.teamChars.get(now())!.bonusStats).toEqual({})
    click('Undo')
    expect([now(), loadouts()]).toEqual([shared, 1])

    click('Use a copy in this team')
    expect(now()).not.toBe(shared)
    expect(database.teamChars.get(now())!.bonusStats).toEqual({ atk: 100 })
    click('Undo')
    expect([now(), loadouts()]).toEqual([shared, 1])
  })

  it('change the character’s levels, or a theorycraft build’s own', async () => {
    const team = vaporize()
    const { database } = team
    const constellation = () => database.chars.get('HuTao')!.constellation
    const page = await openTeam(team, 'HuTao')
    click(/Edit level, constellation/)
    click('Constellation Lv. 2', dialog())
    expect(constellation()).toBe(2)
    page.unmount()

    const buildTc = theorycraft(team, 'HuTao')
    await openTeam(team, 'HuTao')
    click(/Edit level, constellation/)
    click(/Own levels for this build/, dialog())
    click('Constellation Lv. 6', dialog())
    expect(constellation()).toBe(2)
    expect(buildTc().character!.constellation).toBe(6)
    click(/Own levels for this build/, dialog())
    expect(buildTc().character).toBeUndefined()
  })

  it('set a theorycraft build’s substats to the KQM Standards, and Undo', async () => {
    const team = vaporize()
    const buildTc = theorycraft(team, 'HuTao')
    const { stats } = buildTc().artifact.substats
    await openTeam(team, 'HuTao')
    click('Use KQMS')
    expect(buildTc().artifact.substats.stats).not.toEqual(stats)
    click('Undo')
    expect(buildTc().artifact.substats.stats).toEqual(stats)
  })

  it('show each set’s effect in the Artifact sets dialog as the search counts it', async () => {
    const team = vaporize()
    const { database, teamId, teamCharIdOf } = team
    const counted = () =>
      Object.keys(
        memberPage(database, teamId, 'HuTao')!.conditionals.HuTao!
          .ADayCarvedFromRisingWinds ?? {}
      )
    const stored = () =>
      database.teamChars.get(teamCharIdOf('HuTao'))!.conditional
    await openTeam(team, 'HuTao/optimize')
    expect(text()).toContain('Set effectsAutomatic')
    click('Edit')
    expect(text(dialog())).toMatch(/^Artifact sets/)
    click(/^All\d+$/, dialog())
    const row = () =>
      [...dialog().querySelectorAll('[role="listitem"]')].find((el) =>
        text(el).includes('A Day Carved From Rising Winds')
      )!
    const effect = () => row().querySelector('[role="switch"]')!
    const on = () => effect().getAttribute('aria-checked')
    expect(counted()).toHaveLength(1)
    expect(on()).toBe('true')
    expect(text(row())).not.toContain('By hand')

    fireEvent.click(effect())
    expect(on()).toBe('false')
    expect(text(row())).toContain('By hand')
    expect(counted()).toEqual([])

    click('Reset 1 effect', dialog())
    expect(on()).toBe('true')
    expect(stored()).toEqual({})
    click('Undo')
    expect(on()).toBe('false')
  })

  it('exclude the artifacts found, and Undo uses them again', async () => {
    const team = vaporize()
    const { database, teamCharIdOf } = team
    const { optConfigId } = database.teamChars.get(teamCharIdOf('HuTao'))!
    const excluded = () => database.optConfigs.get(optConfigId)!.artExclusion
    await openTeam(team, 'HuTao/optimize')
    click('Manage')
    click('Find artifacts', dialog())
    click(/^Flower/, dialog())
    click('Exclude these 3', dialog())
    expect(excluded().map((id) => database.arts.get(id)!.slotKey)).toEqual(
      Array(3).fill('flower')
    )
    click('Undo')
    expect(excluded()).toEqual([])
  })

  it('distribute rolls on a theorycraft build, and Undo takes them back', async () => {
    const team = vaporize()
    const buildTc = theorycraft(team, 'HuTao')
    optimizeFor(team, 'HuTao', ['normal', '0'])
    const { artifact, optimization } = structuredClone(buildTc())
    /** Answers that 3 rolls of CRIT DMG are best */
    class Worker {
      onmessage?: (message: { data: TCWorkerResult }) => void
      postMessage() {
        const maxBuffer = { critDMG_: 0.2 }
        const counts = { tested: 1, failed: 0, skipped: 0 }
        const data = {
          resultType: 'finalize',
          found: true,
          distributed: 3,
          maxBuffer,
          ...counts,
        } as TCWorkerResult
        queueMicrotask(() => this.onmessage?.({ data }))
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', Worker)
    await openTeam(team, 'HuTao')
    click('Distribute')
    await waitFor(() => expect(text()).toContain('3 rolls distributed'))
    expect(buildTc().artifact.substats.stats.critDMG_).toBeCloseTo(
      artifact.substats.stats.critDMG_ + 20
    )
    click('Undo')
    expect(buildTc().artifact.substats).toEqual(artifact.substats)
    expect(buildTc().optimization).toEqual(optimization)
    vi.unstubAllGlobals()
  })

  it('save a generated build in one click, and Undo', async () => {
    const team = vaporize()
    const { database, teamCharIdOf } = team
    const { optConfigId } = database.teamChars.get(teamCharIdOf('HuTao'))!
    optimizeFor(team, 'HuTao', ['normal', '0'])
    database.optConfigs.newOrSetGeneratedBuildList(optConfigId, {
      builds: [
        {
          artifactIds: { ...database.chars.get('Sucrose')!.equippedArtifacts },
          weaponId: database.chars.get('HuTao')!.equippedWeapon,
        },
      ],
      buildDate: 1,
    })
    const saved = () => database.builds.forCharacter('HuTao')
    await openTeam(team, 'HuTao/optimize')
    expect(folded('All stats and damage')).toBe(true)
    click('Save')
    expect(saved().map((b) => b.name)).toEqual([
      'Optimized: Viridescent Venerer',
    ])
    expect(text()).toContain('Saved as “Optimized: Viridescent Venerer”')
    click('Undo')
    expect(saved()).toEqual([])
  })

  it('take a custom target as text, and lose a hit until Undo', async () => {
    const team = vaporize()
    const id = team.teamCharIdOf('HuTao')
    const targets = () => team.database.teamChars.get(id)!.customMultiTargets
    const total = () =>
      Math.round(
        Number(
          (
            team.dataFor('HuTao').HuTao!.target.getDisplay()[
              'custom'
            ] as Record<string, { value: number }>
          )[0].value
        )
      ).toLocaleString('en-US')
    await openTeam(team, 'HuTao')
    click('Edit loadout')
    click(/^Multi-optimization targets/, dialog())
    click('Import', dialog())
    const field = () => dialog().querySelector('textarea')!
    fireEvent.change(field(), { target: { value: 'not a target' } })
    click(/^Import/, dialog())
    expect(text(dialog())).toContain('This is not a target’s text.')
    fireEvent.change(field(), {
      target: {
        value: JSON.stringify({
          name: 'Two hits',
          targets: [
            { weight: 2, path: ['normal', '0'], hitMode: 'avgHit' },
            { weight: 1, path: ['charged', 'dmg'], hitMode: 'avgHit' },
          ],
        }),
      },
    })
    click(/^Import/, dialog())
    expect(targets().map(({ name }) => name)).toEqual(['Two hits'])
    const both = total()
    click(/^Two hits/, dialog())
    expect(text(dialog())).toContain(`Total ${both}`)

    click(/Charged/, dialog())
    click('Remove this hit', dialog())
    expect(targets()[0].targets).toHaveLength(1)
    expect(text(dialog())).toContain(`Total ${total()}`)
    expect(total()).not.toBe(both)
    click('Undo')
    expect(targets()[0].targets.map(({ path }) => path[0])).toEqual([
      'normal',
      'charged',
    ])
  })

  it('show how a figure is worked out, the others folded below', async () => {
    await openTeam(vaporize(), 'HuTao')
    // (its first figure: HP)
    fireEvent.click(
      panel('Stats and damage').querySelector('[data-testid=HelpIcon]')!
    )
    expect(text(dialog())).toContain('Total HP 23443')
    expect(folded('All formulas', dialog())).toBe(true)
  })
})
