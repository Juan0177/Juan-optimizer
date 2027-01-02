import { SandboxStorage } from '@genshin-optimizer/common/database'
import { evaluateTeamRotation } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import {
  encodeTeamLink,
  TEAM_LINK_FORMAT,
} from '@genshin-optimizer/gi/team-link'
import {
  act,
  cleanup,
  render,
  renderHook,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import PageTeam from '..'
import { addOwnTeam, takeBackTeam } from '../share/addOwnTeam'
import type { GuestState } from '../share/guest'
import { keepGuest, shareIdOfTeam, useGuest } from '../share/guest'
import { shareIdIn } from '../share/linkData'
import { ownTeamOf, teamToShare } from '../share/makeLink'
import { packSharedTeam, readSharedTeam } from '../share/ownTeam'
import { TEAM_SHARE } from '../TeamActions'
import { showFoundBuilds } from '../TeamOptimize/foundBuilds'
import { shownKqm } from '../TeamOptimize/kqmShownBuilds'
import { i18nStub, replayTeam } from '../TeamOptimize/tests/replayTeam'
import { click, control, text } from './onPage'
import { InApp, standInForBrowser } from './openTeam'
import { testTeam } from './testTeam'

vi.mock('../featureFlags', () => ({ kqmTheorycraftingEnabled: true }))

const settings = {
  i18n: i18nStub,
  gender: 'F' as const,
  buildName: 'From a link',
}
const inventory = { ...settings, kqm: false, kqmName: 'KQM' }
const kqm = { ...inventory, kqm: true }

/** What the Worker keeps, by the links' ids */
const kept = new Map<string, string>()
let isOffline = false
let made = 0
const keep = (data: string) => {
  const id = `Test${++made}aa`
  kept.set(id, data)
  return id
}
beforeAll(() => {
  standInForBrowser()
  // (rotations are played on the page where there are no workers)
  vi.stubGlobal('Worker', undefined)
  Element.prototype.scrollIntoView = () => {}
  vi.stubGlobal('fetch', async (url: string) => {
    if (isOffline) throw new TypeError('Failed to fetch')
    const data = kept.get(url.split('/').at(-1)!)
    return data
      ? new Response(data)
      : new Response('{"error":"gone"}', { status: 404 })
  })
})
afterAll(() => vi.unstubAllGlobals())
afterEach(() => {
  cleanup()
  isOffline = false
})
vi.setConfig({ testTimeout: 60_000 })

const nobodys = () => new ArtCharDatabase(1, new SandboxStorage({}))
const MEMBERS: CharacterKey[] = ['Bennett', 'Sucrose']
/** The same team in a guide: its link is in what its page says */
const GUIDE = 'bennett-sucrose'
const guideData = () => {
  const team = {
    name: 'Two of a guide',
    members: MEMBERS.map((character) => ({ character })),
    // (how often her Burst comes is worked out once the team is open: the rotation is played again)
    rotation: { text: 'Bennett E N1 W18 -> Sucrose E Q? N2' },
  }
  return encodeTeamLink({
    format: TEAM_LINK_FORMAT,
    version: 1,
    teams: [team],
  } as never)
}
const keepGuide = () => {
  const link = `https://guides.test/#/teams/import?data=${guideData()}`
  kept.set(`${GUIDE}.json`, JSON.stringify({ link }))
}
/** A team with a rotation, played */
function playedTeam() {
  const made = replayTeam(MEMBERS, 'Bennett Q E N1 W15 -> Sucrose E N2', 2)
  made.database.weapons.ensureEquipments()
  made.apply()
  made.database.teams.set(made.teamId, {
    name: 'Two of them',
    rotationDocuments: {
      inventory: {
        Text: 'Bennett Q E N1 W15 -> Sucrose E N2',
        Draft: 'Bennett Q',
      },
    } as never,
  })
  return made
}
const damageOf = (database: ArtCharDatabase, teamId: string) =>
  evaluateTeamRotation(database, teamId, 'F', {
    arts: {},
    attacks: database.teams.get(teamId)!.teamOpt!.attacks,
  })!.total

const rolls = { critRate_: 6, critDMG_: 10, enerRech_: 3, atk_: 1 }
const buildOf = (weapon: string, set: string) => ({
  weapon: { key: weapon, refinement: 1 },
  sets: { [set]: 4 },
  mains: { sands: 'enerRech_', goblet: 'atk_', circlet: 'critRate_' },
  rolls,
})
/** A team with KQM results */
function teamWithKqmRun() {
  const made = testTeam(
    [
      { key: 'RaidenShogun', weapon: 'Deathmatch' },
      { key: 'Bennett', weapon: 'FavoniusSword' },
    ],
    { name: 'Raiden team', teamOpt: { ...initTeamOpt(), rotationTime: 20 } }
  )
  const { database, teamId } = made
  database.teamKqmResults.setRun(teamId, {
    savedAt: 1,
    members: ['RaidenShogun', 'Bennett'],
    run: {
      type: 'done',
      seconds: 12,
      teamOpt: database.teams.get(teamId)!.teamOpt!,
      result: {
        builds: {
          RaidenShogun: buildOf('EngulfingLightning', 'EmblemOfSeveredFate'),
          Bennett: buildOf('TheAlleyFlash', 'NoblesseOblige'),
        },
        optimized: ['RaidenShogun', 'Bennett'],
        constellations: { RaidenShogun: 2, Bennett: 6 },
        after: { total: 2_000_000, members: {} },
        energyRecharge: {},
      },
    } as never,
  })
  return made
}

describe('what a short link keeps', () => {
  it('is the team as it was, in a database that has nothing of it', async () => {
    const { database, teamId } = playedTeam()
    const data = await teamToShare(database, teamId, inventory)
    const { own, link } = readSharedTeam(data)
    expect(link.teams[0].team).toMatchObject({ name: 'Two of them' })
    expect(link.teams[0].team.reference?.dps).toBeGreaterThan(0)

    const other = nobodys()
    const added = addOwnTeam(other, own!)
    const team = other.teams.get(added)!
    expect(team.name).toBe('Two of them')
    expect(team.importedFrom?.added).toEqual(MEMBERS)
    expect(team.rotationDocuments).toEqual({
      inventory: { Text: 'Bennett Q E N1 W15 -> Sucrose E N2' },
    })
    expect(damageOf(other, added)).toBeCloseTo(damageOf(database, teamId), 3)
    // (and shared on from there it is still that)
    const again = readSharedTeam(await teamToShare(other, added, inventory))
    expect(again.own).toEqual(own)
    expect(again.link).toEqual(link)
  })

  it('has the builds Team optimize shows, for members who don’t wear them', async () => {
    const { database, teamId } = playedTeam()
    const [bennett, sucrose] = teamOptMembers(database, teamId)
    const weapon = database.weapons.new({
      key: 'AquilaFavonia',
      level: 90,
      ascension: 6,
      refinement: 2,
      location: '',
      lock: false,
    })
    const flower = database.arts.new({
      setKey: 'NoblesseOblige',
      slotKey: 'flower',
      rarity: 5,
      level: 20,
      mainStatKey: 'hp',
      substats: [{ key: 'critRate_', value: 3.9 }],
      location: '',
      lock: false,
    })
    const result = {
      builds: {
        Bennett: { ...bennett.artifactIds, flower },
        Sucrose: sucrose.artifactIds,
      },
      weapons: { Bennett: weapon, Sucrose: sucrose.weaponId },
      optimized: MEMBERS,
    } as never
    const shared = async () => {
      const { own, link } = readSharedTeam(
        await teamToShare(database, teamId, inventory)
      )
      const other = nobodys()
      const team = other.teams.get(addOwnTeam(other, own!))!
      return {
        reference: link.teams[0].team.reference,
        builds: teamOptMembers(other, team.id).map(({ loadoutDatum }) => {
          const { name, weapon, artifact } = other.buildTcs.get(
            loadoutDatum.buildTcId
          )!
          return [name, weapon.key, artifact.slots.flower.piece?.setKey]
        }),
      }
    }
    const worn = await shared()
    expect(worn.builds.map(([name]) => name)).toEqual([
      'Equipped(Converted)',
      'Equipped(Converted)',
    ])

    const damage = { total: 1_000_000, seconds: 20 }
    const close = showFoundBuilds(database, teamId, { result, damage })
    const found = await shared()
    expect(found.reference).toMatchObject({ dps: 50_000 })
    expect(found.builds).toEqual([
      ['Two of them (team optimized)', 'AquilaFavonia', 'NoblesseOblige'],
      worn.builds[1],
    ])
    close()
    expect(await shared()).toEqual(worn)
  })

  it('has the KQM results shown, and the members on those builds', async () => {
    const { database, teamId } = teamWithKqmRun()
    const { own } = readSharedTeam(await teamToShare(database, teamId, kqm))
    expect(own).toMatchObject({ tab: 'kqm', results: { seconds: 12 } })
    const other = nobodys()
    const added = addOwnTeam(other, own!)
    expect(shownKqm(other, added)?.result.builds).toEqual(
      shownKqm(database, teamId)!.result.builds
    )
    const weapons = other.teams
      .get(added)!
      .loadoutData.map(
        (loadout) => loadout && other.teams.getLoadoutWeapon(loadout).key
      )
    expect(weapons.filter(Boolean)).toEqual([
      'EngulfingLightning',
      'TheAlleyFlash',
    ])
    // (Team optimize shares what it shows: the builds worn)
    const plain = readSharedTeam(await teamToShare(database, teamId, inventory))
    expect(plain.own).toMatchObject({ tab: 'optimize' })
    expect(plain.own!.results).toBeUndefined()
  })

  it('leaves the results out rather than the team where both are too much', () => {
    const { database, teamId } = teamWithKqmRun()
    const own = ownTeamOf(database, teamId, { withResults: true })
    const noise = Array.from({ length: 40_000 }, (_, i) =>
      Math.sin(i).toString(36)
    )
    own.results!.result = { ...own.results!.result, noise }
    const link = { format: TEAM_LINK_FORMAT, version: 1, teams: [{}] } as never
    expect(packSharedTeam(link, own)).not.toContain('~')
  })
})

describe('a team added from a link', () => {
  it('is taken back out with what came with it, and only that', async () => {
    const { database, teamId } = playedTeam()
    const { own } = readSharedTeam(
      await teamToShare(database, teamId, inventory)
    )
    const other = nobodys()
    other.chars.getWithInitWeapon('Sucrose')
    const before = other.exportGOOD()
    const added = addOwnTeam(other, own!)
    expect(other.chars.keys).toHaveLength(2)
    takeBackTeam(other, added)
    expect(other.teams.keys).toEqual([])
    expect(other.teamChars.keys).toEqual([])
    expect(other.chars.keys).toEqual(['Sucrose'])
    expect(other.exportGOOD().weapons).toEqual(before.weapons)

    // (one who is in another team by then stays)
    const again = addOwnTeam(other, own!)
    other.teamChars.new('Bennett')
    takeBackTeam(other, again)
    expect([...other.chars.keys].sort()).toEqual(['Bennett', 'Sucrose'])
  })
})

describe('a link opened', () => {
  const open = async (own: ArtCharDatabase, id: string) => {
    const hook = renderHook(() => useGuest(own, id, settings))
    await waitFor(() =>
      expect(hook.result.current.state.status).not.toBe('loading')
    )
    return hook
  }
  const guestOf = (state: GuestState) => {
    if (state.status !== 'ready') throw new Error(state.status)
    return state
  }

  it('is a team of its own: the player’s database stays as it is', async () => {
    const { database, teamId } = playedTeam()
    const own = testTeam([{ key: 'HuTao', weapon: 'DragonsBane' }]).database
    const before = JSON.stringify(own.exportGOOD())
    const id = keep(await teamToShare(database, teamId, inventory))
    const { result } = await open(own, id)
    const guest = guestOf(result.current.state)
    expect(shareIdOfTeam(guest.teamId)).toBe(id)
    // (with what the player has, and none of their teams)
    expect([...guest.database.chars.keys].sort()).toEqual([
      'Bennett',
      'HuTao',
      'Sucrose',
    ])
    expect(guest.database.teams.keys).toEqual([guest.teamId])
    guest.database.teams.set(guest.teamId, { name: 'Changed' })
    guest.database.chars.set('HuTao', { level: 20 })
    expect(shareIdOfTeam(guest.database.teams.duplicate(guest.teamId))).toBe(id)
    expect(JSON.stringify(own.exportGOOD())).toBe(before)
  })

  it('keeps the changes until it is started over, which can be undone', async () => {
    const { database, teamId } = playedTeam()
    const own = nobodys()
    const id = keep(await teamToShare(database, teamId, inventory))
    const first = await open(own, id)
    const nameNow = ({ result }: typeof first) => {
      const guest = guestOf(result.current.state)
      return guest.database.teams.get(guest.teamId)!.name
    }
    const guest = guestOf(first.result.current.state)
    guest.database.teams.set(guest.teamId, { name: 'Changed' })
    first.unmount()
    // (another page, and back)
    const second = await open(own, id)
    expect(nameNow(second)).toBe('Changed')
    let undo = () => {}
    act(() => {
      undo = second.result.current.startOver()
    })
    await waitFor(() => expect(nameNow(second)).toBe('Two of them'))
    act(() => undo())
    await waitFor(() => expect(nameNow(second)).toBe('Changed'))
    // (a reload: nothing is held any more, the tab's own storage has it)
    keepGuest(id, guest)
    second.unmount()
    for (let i = 0; i < 3; i++) (await open(own, keep(kept.get(id)!))).unmount()
    const third = await open(own, id)
    expect(nameNow(third)).toBe('Changed')
    expect(guestOf(third.result.current.state).database).not.toBe(
      guest.database
    )
  })

  it('of a guide opens on the KQM tab, also after a reload', async () => {
    keepGuide()
    const own = nobodys()
    const first = await open(own, GUIDE)
    const guest = guestOf(first.result.current.state)
    expect(guest).toMatchObject({
      tab: 'kqm',
      teamId: `team_shared-${GUIDE}`,
    })
    const copy = guest.database.teams.duplicate(guest.teamId)
    expect(shareIdOfTeam(copy)).toBe(GUIDE)
    guest.database.teams.set(guest.teamId, { name: 'Changed' })
    keepGuest(GUIDE, guest)
    first.unmount()
    const { database, teamId } = playedTeam()
    const data = await teamToShare(database, teamId, inventory)
    for (let i = 0; i < 3; i++) (await open(own, keep(data))).unmount()
    const again = guestOf((await open(own, GUIDE)).result.current.state)
    expect(again.database).not.toBe(guest.database)
    expect(again.tab).toBe('kqm')
    expect(again.database.teams.get(again.teamId)!.name).toBe('Changed')
  })

  it('with the team in it needs nobody, and opens on the KQM tab', async () => {
    isOffline = true
    const own = nobodys()
    const id = shareIdIn(guideData())
    const first = await open(own, id)
    const guest = guestOf(first.result.current.state)
    expect(guest).toMatchObject({ tab: 'kqm', teamId: `team_shared-${id}` })
    expect(shareIdOfTeam(guest.database.teams.duplicate(guest.teamId))).toBe(id)
    guest.database.teams.set(guest.teamId, { name: 'Changed' })
    act(() => void first.result.current.startOver())
    await waitFor(() => {
      const { state } = first.result.current
      const { database, teamId } = guestOf(state)
      expect(database.teams.get(teamId)!.name).toBe('Two of a guide')
    })
    // (in another browser its address alone has nothing)
    expect((await open(own, '0abc')).result.current.state.status).toBe('gone')
  })

  it('says when there is none, and tries again after a failure', async () => {
    const own = nobodys()
    expect((await open(own, 'Nothere')).result.current.state.status).toBe(
      'gone'
    )
    const { database, teamId } = playedTeam()
    const id = keep(await teamToShare(database, teamId, inventory))
    isOffline = true
    const { result } = await open(own, id)
    expect(result.current.state.status).toBe('failed')
    isOffline = false
    act(() => void result.current.startOver())
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
  })

  it('opens another site’s team, and sends several to the import page', async () => {
    const team = { name: 'Theirs', members: [{ character: 'Bennett' }] }
    const link = { format: TEAM_LINK_FORMAT, version: 1 }
    const one = keep(encodeTeamLink({ ...link, teams: [team] } as never))
    const guest = guestOf((await open(nobodys(), one)).result.current.state)
    expect(guest.database.teams.get(guest.teamId)?.name).toBe('Theirs')
    const two = keep(encodeTeamLink({ ...link, teams: [team, team] } as never))
    expect((await open(nobodys(), two)).result.current.state).toMatchObject({
      status: 'import',
    })
  })
})

describe('its page', () => {
  let address = ''
  const Address = () => {
    address = useLocation().pathname
    return null
  }
  const openPage = (own: ArtCharDatabase, id: string) =>
    render(
      <InApp database={own}>
        <MemoryRouter initialEntries={[`/t/${id}`]}>
          <Address />
          <Routes>
            <Route path="/t/:shareId" element={<PageTeam />} />
            <Route path="/teams/:teamId/*" element={<PageTeam />} />
            <Route path="/teams" element={<p>All teams</p>} />
          </Routes>
        </MemoryRouter>
      </InApp>
    )

  it('is the team’s own, and adds it to the player’s teams only when asked', async () => {
    const { database, teamId } = playedTeam()
    const own = nobodys()
    const id = keep(await teamToShare(database, teamId, inventory))
    openPage(own, id)
    await waitFor(() => expect(control('Write rotation')).toBeTruthy(), {
      timeout: 30_000,
    })
    expect(address).toBe(`/teams/team_shared-${id}/optimize`)
    expect(text()).toContain('Shared team')
    expect(text()).toContain('Two of them')
    // juanlab: il pulsante dei link brevi c'è solo con TEAM_SHARE (TeamActions.tsx)
    expect(!!control('Share link')).toBe(TEAM_SHARE)
    // (it is no team of theirs to delete)
    expect(control('Delete')).toBeUndefined()
    expect(own.teams.keys).toEqual([])
    // (with its result, worked out by itself)
    const hasResult = () =>
      waitFor(() => expect(text()).toContain('Run as it is'), {
        timeout: 30_000,
      })
    await hasResult()

    act(() => click('Add to my teams'))
    await waitFor(() => expect(own.teams.keys).toHaveLength(1))
    const [added] = own.teams.keys
    await waitFor(() => expect(address).toBe(`/teams/${added}/optimize`))
    expect(text()).not.toContain('Shared team')
    await hasResult()
    expect(own.teamOptResults.getRun(added)).toBeTruthy()
    act(() => click('Undo'))
    await waitFor(() => expect(own.teams.keys).toEqual([]))
    expect(address).toBe(`/teams/team_shared-${id}/optimize`)
    expect(own.chars.keys).toEqual([])
  })

  it('finds the builds of a guide’s team by itself', async () => {
    keepGuide()
    sessionStorage.clear()
    const own = nobodys()
    openPage(own, GUIDE)
    await waitFor(() => expect(text()).toContain('Team builds'), {
      timeout: 50_000,
    })
    expect(address).toBe(`/teams/team_shared-${GUIDE}/kqm`)
    expect(text()).not.toContain('Setup changed')
    expect(own.teams.keys).toEqual([])
  })

  it('has a short address where the link had the whole team', async () => {
    const data = guideData()
    openPage(nobodys(), data)
    await waitFor(() => expect(text()).toContain('Shared team'), {
      timeout: 30_000,
    })
    expect(address).toBe(`/teams/team_shared-${shareIdIn(data)}/kqm`)
    expect(address.length).toBeLessThan(50)
  })

  it('says so when nothing is there', async () => {
    openPage(nobodys(), 'Nothere')
    await waitFor(() => expect(text()).toContain('no team at this link'))
    act(() => click('Go to Teams'))
    await waitFor(() => expect(address).toBe('/teams'))
  })
})
