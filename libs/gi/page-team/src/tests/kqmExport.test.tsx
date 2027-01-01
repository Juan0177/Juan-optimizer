import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { BuildTc, TeamOptKqm } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { TeamActions } from '../TeamActions'
import { showKqmBuilds } from '../TeamOptimize/kqmShownBuilds'
import { click, control, text } from './onPage'
import { InApp, standInForBrowser } from './openTeam'
import { testTeam } from './testTeam'

const raiden = (weapon: KqmBuild['weapon']['key']): KqmBuild => ({
  weapon: { key: weapon, refinement: 1 },
  sets: { EmblemOfSeveredFate: 4 },
  mains: { sands: 'enerRech_', goblet: 'electro_dmg_', circlet: 'critRate_' },
  rolls: { critRate_: 6, critDMG_: 10, enerRech_: 3, atk_: 1 },
})
const bennett: KqmBuild = {
  weapon: { key: 'TheAlleyFlash', refinement: 5 },
  sets: { NoblesseOblige: 4 },
  mains: { sands: 'enerRech_', goblet: 'pyro_dmg_', circlet: 'critRate_' },
  rolls: { critRate_: 10, enerRech_: 10 },
}
const resultOf = (builds: Partial<Record<CharacterKey, KqmBuild>>) => ({
  builds,
  constellations: { RaidenShogun: 2, Bennett: 6 },
  after: { total: 1, members: {} },
})

/** A team with a rotation in both tabs, each with its enemy, and a KQM run saved for it */
function team({
  run = true,
  bennettSets = bennett.sets,
  levels = undefined as TeamOptKqm['levels'],
  rotations = {
    inventory: { Text: 'Bennett Q E -> Raiden Q' },
    kqm: { Text: 'Bennett E -> Raiden E Q 2N5' },
  } as Record<string, { Text: string }>,
} = {}) {
  const made = testTeam(
    [
      { key: 'RaidenShogun', weapon: 'Deathmatch', set: 'GladiatorsFinale' },
      { key: 'Bennett', weapon: 'FavoniusSword' },
    ],
    {
      name: 'Raiden team',
      enemyOverride: { enemyLevel: 95 } as never,
      teamOpt: {
        ...initTeamOpt(),
        kqm: {
          talents: 9,
          levels,
          enemy: { enemyOverride: { enemyLevel: 103 } },
        },
      } as never,
      rotationDocuments: rotations as never,
    }
  )
  const { database, teamId } = made
  const teamOpt = database.teams.get(teamId)!.teamOpt!
  if (run)
    database.teamKqmResults.setRun(teamId, {
      savedAt: 1,
      members: ['RaidenShogun', 'Bennett'],
      run: {
        type: 'done',
        seconds: 1,
        teamOpt,
        result: resultOf({
          RaidenShogun: raiden('EngulfingLightning'),
          Bennett: { ...bennett, sets: bennettSets },
        }),
      } as never,
    })
  return made
}

/** Raiden's turn in the KQM tab's rotation alone */
const KQM_TURN = 'raidenshogun skill, burst, attack:5, attack:5'

let copied = ''
beforeAll(() => {
  standInForBrowser()
  vi.stubGlobal('navigator', {
    ...navigator,
    clipboard: {
      writeText: async (written: string) => {
        copied = written
      },
    },
  })
})
afterEach(() => {
  cleanup()
  copied = ''
})

const open = ({ database, teamId }: ReturnType<typeof team>, kqm: boolean) => {
  render(
    <InApp database={database}>
      <MemoryRouter>
        <TeamActions teamId={teamId} kqm={kqm} />
      </MemoryRouter>
    </InApp>
  )
  click(/Export/)
}
/** The exported team in another database: each member's build in use */
function imported() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const id = database.teams.import(JSON.parse(copied))
  return database.teams
    .get(id)!
    .loadoutData.flatMap((datum) =>
      datum
        ? [
            datum.buildType === 'tc'
              ? database.buildTcs.get(datum.buildTcId)!
              : undefined,
          ]
        : []
    )
}
const gear = (build?: BuildTc) =>
  build && [build.weapon.key, Object.keys(build.artifact.sets)]

describe('Export team on the KQM tab', () => {
  it('gives each member its KQM build, at the levels KQM counts', () => {
    open(team(), true)
    expect(text()).toContain('Only the KQM builds shown here')
    click('Copy to clipboard')
    const [first, second] = imported()
    expect(gear(first)).toEqual(['EngulfingLightning', ['EmblemOfSeveredFate']])
    expect(gear(second)).toEqual(['TheAlleyFlash', ['NoblesseOblige']])
    expect(first).toMatchObject({
      name: 'KQM · Raiden team',
      character: {
        level: 90,
        constellation: 2,
        talent: { auto: 9, skill: 9, burst: 9 },
      },
    })
    expect(second?.weapon.refinement).toBe(5)
  })

  it('gives a member raised to level 95 or 100 at that level, to gcsim too', () => {
    const made = team({ levels: { RaidenShogun: 95, Bennett: 100 } })
    open(made, true)
    click('Copy to clipboard')
    expect(imported().map((build) => build?.character?.level)).toEqual([
      95, 100,
    ])
    click(/Export/)
    click(/gcsim config/)
    const config = text(
      document.querySelector('pre[aria-label="gcsim config"]')!
    )
    expect(config).toMatch(/raidenshogun char lvl=95\//)
    expect(config).toMatch(/bennett char lvl=100\//)
  })

  it('gives the equipment picked in its results, while they show it', () => {
    const made = team()
    const { database, teamId } = made
    const end = showKqmBuilds(database, teamId, {
      result: resultOf({
        RaidenShogun: raiden('TheCatch'),
        Bennett: bennett,
      }) as never,
      kqm: undefined,
    })
    open(made, true)
    click('Copy to clipboard')
    expect(gear(imported()[0])?.[0]).toBe('TheCatch')
    end()
    click(/Export/)
    click('Copy to clipboard')
    expect(gear(imported()[0])?.[0]).toBe('EngulfingLightning')
  })

  it('takes every saved build too, a KQM build saved before only once', () => {
    const made = team()
    const { database, teamId } = made
    open(made, true)
    click('Copy to clipboard')
    const saved = JSON.parse(copied).loadoutData[0].buildTcs[0]
    database.buildTcs.new({ ...saved, name: 'KQM', srcTeamId: teamId })
    database.buildTcs.new({
      ...saved,
      name: 'KQM on another weapon',
      weapon: { ...saved.weapon, key: 'TheCatch' },
    })
    click(/Export/)
    fireEvent.click(screen.getByRole('menuitemcheckbox'))
    expect(text()).toContain('The KQM builds, and all builds')
    click('Copy to clipboard')
    const { buildTcs, activeBuildTc } = JSON.parse(copied).loadoutData[0]
    expect(buildTcs.map((b: BuildTc) => b.name)).toEqual([
      'KQM · Raiden team',
      'Equipped(Converted)',
      'KQM on another weapon',
    ])
    expect(activeBuildTc).toBe(0)
  })

  it('leaves the other tabs, and a team KQM has not run for, on their own builds', () => {
    for (const [made, kqm] of [
      [team(), false],
      [team({ run: false }), true],
    ] as const) {
      open(made, kqm)
      expect(text()).toContain('Only the build each member uses')
      click('Copy to clipboard')
      expect(gear(imported()[0])).toEqual(['Deathmatch', ['GladiatorsFinale']])
      cleanup()
    }
  })
})

describe('Export team of a team with variants', () => {
  const family = () => {
    const made = team()
    const { database, teamId } = made
    const id = database.teams.duplicate(teamId)
    database.teams.set(id, { name: 'Raiden C3', versionOf: teamId })
    const run = database.teamKqmResults.getRun(teamId)!
    database.teamKqmResults.setRun(id, {
      ...run,
      run: {
        ...run.run,
        result: resultOf({
          RaidenShogun: raiden('TheCatch'),
          Bennett: bennett,
        }),
      } as never,
    })
    return { ...made, id }
  }
  const names = () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const root = database.teams.import(JSON.parse(copied))
    return database.teams.values.map(({ name, versionOf, loadoutData }) => [
      name,
      versionOf === root,
      database.buildTcs.get(loadoutData[0]?.buildTcId)?.weapon.key,
    ])
  }

  it('takes them along, each on its KQM builds, unless they are unticked', () => {
    open(family(), true)
    click('Copy to clipboard')
    expect(names()).toEqual([
      ['Raiden team (Imported)', false, 'EngulfingLightning'],
      ['Raiden C3', true, 'TheCatch'],
    ])
    click(/Export/)
    fireEvent.click(
      screen.getByRole('menuitemcheckbox', { name: 'Team variants (1)' })
    )
    click('Copy to clipboard')
    expect(names()).toHaveLength(1)
  })

  it('gives a variant’s own export alone', () => {
    const { database, id } = family()
    open({ database, teamId: id } as ReturnType<typeof team>, true)
    expect(screen.queryByRole('menuitemcheckbox', { name: /variants/ })).toBe(
      null
    )
    click('Copy to clipboard')
    expect(names()).toEqual([['Raiden C3 (Imported)', false, 'TheCatch']])
  })
})

describe('gcsim config of a team', () => {
  const config = () =>
    text(document.querySelector('pre[aria-label="gcsim config"]')!)
  const openGcsim = (made: ReturnType<typeof team>, kqm: boolean) => {
    open(made, kqm)
    click(/gcsim config/)
  }

  it('has the KQM builds and the KQM rotation on the KQM tab', () => {
    openGcsim(team(), true)
    expect(config()).toContain('add weapon="engulfinglightning" refine=1')
    expect(config()).toContain(
      'raidenshogun char lvl=90/90 cons=2 talent=9,9,9'
    )
    expect(config()).toContain('add set="emblemofseveredfate" count=4')
    expect(config()).toContain('add weapon="thealleyflash" refine=5')
    expect(config()).toContain(KQM_TURN)
    expect(text()).not.toContain('No KQM builds yet')
  })

  it('has the builds in use on the other tabs, and all of KQM’s once chosen', () => {
    openGcsim(team(), false)
    expect(config()).toContain('add weapon="deathmatch"')
    expect(config()).toContain('lvl=95')
    expect(config()).not.toContain('attack:5')
    click('KQM')
    expect(config()).toContain('add weapon="engulfinglightning"')
    expect(config()).toContain('add weapon="thealleyflash"')
    expect(config()).toContain('lvl=103')
    expect(config()).toContain(KQM_TURN)
    expect(screen.queryAllByRole('combobox')).toHaveLength(0)
    expect(text()).toContain('Engulfing Lightning R1')
    click('Team optimize')
    expect(config()).toContain('add weapon="deathmatch"')
    expect(config()).toContain('add weapon="favoniussword"')
    expect(config()).toContain('lvl=95')
    expect(screen.getAllByRole('combobox')).toHaveLength(2)
  })

  it('picks up shards for whoever wears Archaic Petra in the builds chosen', () => {
    openGcsim(team({ bennettSets: { ArchaicPetra: 4 } }), true)
    expect(config()).toContain('.bennett.mods.archaic-4pc')
    expect(config()).toContain('pick_up_crystallize("any");')
    click('Team optimize')
    expect(config()).not.toContain('crystallize')
  })

  it('goes to Team optimize from the KQM tab', () => {
    openGcsim(team(), true)
    click('Team optimize')
    expect(config()).toContain('add weapon="deathmatch"')
    expect(config()).toContain('lvl=95')
    expect(config()).not.toContain('attack:5')
  })

  it('says when Team optimize has no rotation and KQM’s is taken', () => {
    openGcsim(
      team({ rotations: { kqm: { Text: 'Bennett E -> Raiden E Q 2N5' } } }),
      false
    )
    expect(text()).toContain('KQM’s: Team optimize has none written')
    expect(config()).toContain(KQM_TURN)
    expect(config()).toContain('add weapon="deathmatch"')
    expect(config()).toContain('lvl=95')
    click('KQM')
    expect(text()).not.toContain('Team optimize has none written')
    expect(config()).toContain(KQM_TURN)
  })

  it('has nothing to choose for a team KQM was never used for', () => {
    openGcsim(
      team({
        run: false,
        rotations: { inventory: { Text: 'Bennett Q E -> Raiden Q' } },
      }),
      false
    )
    expect(config()).toContain('add weapon="deathmatch"')
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('says so on the KQM tab when KQM has not run', () => {
    openGcsim(team({ run: false }), true)
    expect(text()).toContain('No KQM builds yet')
    expect(config()).toContain('add weapon="deathmatch"')
    expect(config()).toContain(KQM_TURN)
    expect(control('KQM')).toBeDefined()
    click('Team optimize')
    expect(text()).not.toContain('No KQM builds yet')
  })
})
