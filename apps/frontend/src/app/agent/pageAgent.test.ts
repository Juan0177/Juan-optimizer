import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { createEngine } from '@genshin-optimizer/gi/agent'
import type { StartEngine } from '@genshin-optimizer/gi/agent/threads'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { currentDamage } from '@genshin-optimizer/gi/page-team/currentDps'
import { randomizeArtifact } from '@genshin-optimizer/gi/util'
import type { PageAgent } from './pageAgent'
import { createPageAgent } from './pageAgent'
import { agentWork } from './work'

const LOCALE = resolve(
  __dirname,
  '../../../../../libs/gi/dm-localization/assets/locales/en'
)
const text = async (namespace: string) =>
  JSON.parse(await readFile(resolve(LOCALE, `${namespace}.json`), 'utf8'))

vi.mock('@genshin-optimizer/gi/i18n', async (original) => ({
  ...(await original<object>()),
  i18n: (await import('i18next')).createInstance(),
}))
const toasts = vi.hoisted(
  () => [] as { message: string; undo: () => void; isClosed: boolean }[]
)
vi.mock('@genshin-optimizer/gi/ui', async (original) => ({
  ...(await original<object>()),
  showUndoToast: (shown: { message: string; undo: () => void }) => {
    const toast = { ...shown, isClosed: false }
    toasts.push(toast)
    return () => {
      toast.isClosed = true
    }
  },
}))

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    resources: { en: { charNames_gen: await text('charNames_gen') } },
  })
})

/** The engine beside the test, not in a worker: jsdom has none */
const startHere: StartEngine = ({ onReply }) => {
  const answer = createEngine(
    { siteUrl: 'https://stellaroptimizer.com', howToLoad: 'Import it.', text },
    // (as a worker's messages come: copied, and later)
    (reply) => setTimeout(() => onReply(structuredClone(reply)))
  )
  return { post: (call) => void answer(call), end: () => {} }
}

const NAMES = ['Raiden', 'Xingqiu', 'Bennett', 'Xiangling']
const members = NAMES.map((character) => ({ character }))
const rotation =
  'Raiden E -> Xingqiu E Q N1 -> Bennett Q E -> Xiangling Q E -> Raiden Q N4C N4C'
const KEYS = ['RaidenShogun', 'Xingqiu', 'Bennett', 'Xiangling'] as const
const WEAPONS = [
  'TheCatch',
  'SacrificialSword',
  'FavoniusSword',
  'TheCatch',
] as const

/** Four characters with a weapon and artifacts, and a hundred more in the bag: always the same */
function wearSomething(database: ArtCharDatabase) {
  let seed = 7
  const random = vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  })
  for (const [i, key] of KEYS.entries()) {
    database.chars.getWithInitWeapon(key)
    database.chars.set(key, {
      level: 90,
      ascension: 6,
      constellation: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    database.weapons.new({
      key: WEAPONS[i]!,
      level: 90,
      ascension: 6,
      refinement: 5,
      location: key,
      lock: false,
    })
  }
  for (let i = 0; i < 120; i++)
    database.arts.new(
      randomizeArtifact({
        rarity: 5,
        level: 20,
        setKey: i % 3 ? 'EmblemOfSeveredFate' : 'NoblesseOblige',
        slotKey: allArtifactSlotKeys[i % 5]!,
        location: i < 20 ? KEYS[Math.floor(i / 5)]! : '',
      })
    )
  random.mockRestore()
}

function openPage({ hasGear = false } = {}) {
  toasts.length = 0
  const database = new ArtCharDatabase(1, new SandboxStorage())
  if (hasGear) wearSomething(database)
  const agent = createPageAgent(() => ({ database, gender: 'F' }), startHere)
  return { database, agent }
}

/** A page whose database is built again, as after a save in another tab, or switched */
function openChangingPage({ hasGear = false } = {}) {
  toasts.length = 0
  const storage = new SandboxStorage()
  let database = new ArtCharDatabase(1, storage)
  if (hasGear) wearSomething(database)
  const agent = createPageAgent(() => ({ database, gender: 'F' }), startHere)
  return {
    agent,
    rebuild: () => (database = new ArtCharDatabase(1, storage)),
    show: (shown: ArtCharDatabase) => (database = shown),
  }
}

/** All that is saved, aside from when */
const savedIn = (database: ArtCharDatabase) =>
  Object.fromEntries(
    database.storage.entries.filter(([key]) => !/^(dbMeta|display)/.test(key))
  )

const simulate = (agent: PageAgent) =>
  agent.call('simulate_team', { members, rotation })

describe("the site's tools for agents", () => {
  it('are the shared ones and its own, with the player’s data there', () => {
    const { tools } = openPage().agent
    const names = tools.map(({ name }) => name)
    expect(names).not.toContain('load_inventory')
    expect(names).toEqual(
      expect.arrayContaining(['simulate_team', 'list_teams', 'save_team'])
    )
    expect(JSON.stringify(tools)).not.toContain('load_inventory')
    for (const { description, title, isReading, name } of tools) {
      expect(description).toMatch(/^Use this /)
      expect(description.length).toBeLessThanOrEqual(500)
      expect(title.length).toBeLessThanOrEqual(60)
      expect(isReading).toBe(!/save|equip|undo/.test(name))
    }
  })

  it('say what is wrong', async () => {
    const { agent } = openPage()
    await expect(agent.call('fly')).rejects.toThrow('There is no tool "fly"')
    await expect(agent.call('constructor')).rejects.toThrow('no tool')
    await expect(agent.call('save_team', {})).rejects.toThrow('answer')
    await expect(agent.call('save_team', { answer: 'team-1' })).rejects.toThrow(
      'Simulate a team first'
    )
    await expect(agent.call('undo_change')).rejects.toThrow('nothing to undo')
    await expect(agent.call('list_inventory')).rejects.toThrow('Import it.')
    await expect(
      agent.call('load_inventory', { uid: '100000001' })
    ).rejects.toThrow('no tool')
  })
})

describe('a team', () => {
  it('is saved with the DPS told, and gone again once undone', async () => {
    const { agent, database } = openPage()
    const before = savedIn(database)
    const { name, data } = await simulate(agent)
    expect(name).toBe('team-1')
    const saved = await agent.call('save_team', {
      answer: 'team-1',
      name: 'National',
    })
    expect(saved.data).toMatchObject({ name: 'National' })
    const [id = ''] = database.teams.keys
    expect(saved.text).toContain(`#/teams/${id}/optimize`)
    const page = await currentDamage(database, id, { i18n, gender: 'F' })
    expect(Math.round(page!.total / page!.rotationTime!)).toBe(data['dps'])
    expect(toasts).toHaveLength(1)
    expect(toasts[0]!.message).toBe('An AI agent saved the team “National”.')

    // the agent sees what is saved by now
    const listed = await agent.call('list_teams')
    expect(listed.data).toMatchObject({ teams: [{ name: 'National' }] })

    await agent.call('undo_change')
    expect(toasts[0]!.isClosed).toBe(true)
    expect(savedIn(database)).toEqual(before)
    await expect(agent.call('undo_change')).rejects.toThrow('nothing to undo')
    await expect(agent.call('list_teams')).rejects.toThrow('No teams are saved')
  })

  it('saved among others is undone alone, by the player too', async () => {
    const { agent, database } = openPage({ hasGear: true })
    await simulate(agent)
    await agent.call('save_team', { answer: 'team-1', name: 'First' })
    const before = savedIn(database)
    await agent.call('save_team', { answer: 'team-1', name: 'Second' })
    toasts[1]!.undo()
    expect(savedIn(database)).toEqual(before)
    // (pressed twice, or undone here already: nothing more)
    toasts[1]!.undo()
    expect(savedIn(database)).toEqual(before)
    const { text } = await agent.call('undo_change')
    expect(text).toContain('First')
    expect(database.teams.keys).toEqual([])
  })
})

describe('undoing once the database was built again', () => {
  const own = { level: 80, ascension: 6, constellation: 3 } as const

  it.each([
    ['set to their own levels', false],
    ['given an artifact', true],
  ])('leaves a character the player has %s', async (_, isWearing) => {
    const { agent, rebuild } = openChangingPage()
    const { name } = await simulate(agent)
    await agent.call('save_team', { answer: name })
    const database = rebuild()
    if (isWearing)
      database.arts.new(
        randomizeArtifact({
          rarity: 5,
          level: 20,
          setKey: 'NoblesseOblige',
          slotKey: 'flower',
          location: 'Bennett',
        })
      )
    else database.chars.set('Bennett', own)
    const kept = database.chars.get('Bennett')!
    await agent.call('undo_change')
    const after = rebuild()
    expect(after.teams.keys).toEqual([])
    expect(after.chars.keys).toEqual(['Bennett'])
    expect(after.chars.get('Bennett')).toMatchObject({
      level: kept.level,
      constellation: kept.constellation,
    })
  })

  it('leaves nothing of a team nobody touched', async () => {
    const { agent, rebuild } = openChangingPage()
    const { name } = await simulate(agent)
    await agent.call('save_team', { answer: name })
    rebuild()
    toasts[0]!.undo()
    const after = rebuild()
    for (const manager of ['teams', 'teamChars', 'chars', 'weapons'] as const)
      expect(after[manager].keys).toEqual([])
  })

  it('leaves a piece the player has moved since', async () => {
    const { agent, rebuild } = openChangingPage({ hasGear: true })
    const found = await agent.call('optimize_artifacts', { members, rotation })
    const before = rebuild()
    const at = new Map(
      before.arts.values.map(({ id, location }) => [id, location])
    )
    await agent.call('equip_artifacts', { answer: found.name })
    const database = rebuild()
    const moved = database.arts.values.find(
      ({ id, location }) => location && !at.get(id)
    )!
    database.arts.set(moved.id, { location: 'Diluc' })
    await agent.call('undo_change')
    const after = rebuild()
    expect(after.arts.get(moved.id)!.location).toBe('Diluc')
    const others = after.arts.values.filter(({ id }) => id !== moved.id)
    expect(
      others.filter(({ id, location }) => at.get(id) !== location)
    ).toEqual([])
  })

  it('waits while the page shows another database', async () => {
    const { agent, rebuild, show } = openChangingPage()
    const { name } = await simulate(agent)
    await agent.call('save_team', { answer: name })
    const other = show(new ArtCharDatabase(2, new SandboxStorage()))
    other.chars.getWithInitWeapon('Bennett')
    await expect(agent.call('undo_change')).rejects.toThrow('switch back')
    toasts[0]!.undo()
    expect(other.chars.keys).toEqual(['Bennett'])
    rebuild()
    await agent.call('undo_change')
    expect(rebuild().teams.keys).toEqual([])
  })
})

describe('the artifacts found', () => {
  const locations = ({ arts, weapons }: ArtCharDatabase) =>
    [...arts.values, ...weapons.values].map(({ id, location }) => [
      id,
      location,
    ])

  it('are put on, and back once undone', async () => {
    const { agent, database } = openPage({ hasGear: true })
    const before = locations(database)
    const found = await agent.call('optimize_artifacts', { members, rotation })
    const { dpsBefore, dpsAfter } = found.data as Record<string, number>
    expect(dpsAfter).toBeGreaterThan(dpsBefore!)
    expect(locations(database)).toEqual(before)

    await agent.call('equip_artifacts', { answer: found.name })
    expect(locations(database)).not.toEqual(before)
    const worn = await agent.call('simulate_team', {
      members: NAMES.map((character) => ({ character, equipped: true })),
      rotation,
    })
    expect(worn.data['dps']).toBe(dpsAfter)
    expect(toasts.at(-1)!.message).toBe(
      'Gear changed by an AI agent: Raiden Shogun · Xingqiu · Bennett · Xiangling'
    )
    const again = await agent.call('equip_artifacts', { answer: found.name })
    expect(again.text).toContain('nothing was moved')

    await agent.call('undo_change')
    expect(new Map(locations(database) as [string, string][])).toEqual(
      new Map(before as [string, string][])
    )
  })

  it('go on only who is named, and only while they are all there', async () => {
    const { agent, database } = openPage({ hasGear: true })
    const found = await agent.call('optimize_artifacts', { members, rotation })
    const wornBy = (key: (typeof KEYS)[number]) =>
      database.chars.get(key)!.equippedArtifacts
    const before = wornBy('Bennett')
    await expect(
      agent.call('equip_artifacts', {
        answer: found.name,
        characters: ['Nahida'],
      })
    ).rejects.toThrow('It has: Raiden Shogun, Xingqiu, Bennett, Xiangling')
    await agent.call('equip_artifacts', {
      answer: found.name,
      characters: ['Xiangling'],
    })
    // (a swap may give Bennett another piece, never one that was found for them)
    expect(toasts.at(-1)!.message).toMatch(/agent: Xiangling$/)
    await agent.call('undo_change')
    expect(wornBy('Bennett')).toEqual(before)

    for (const id of database.arts.keys) database.arts.remove(id)
    await expect(
      agent.call('equip_artifacts', { answer: found.name })
    ).rejects.toThrow('Call optimize_artifacts again')
    const played = await simulate(agent)
    await expect(
      agent.call('equip_artifacts', { answer: played.name })
    ).rejects.toThrow('nothing to equip')
  })
})

describe('a calculation', () => {
  it('is shown while it takes long, and stopped by the player or the agent', async () => {
    const { database } = openPage()
    let ended = 0
    const agent = createPageAgent(
      () => ({ database, gender: 'F' }),
      ({ onReply }) => ({
        post: () =>
          onReply({
            type: 'progress',
            progress: { progress: 0.4, message: 'Finding builds' },
          }),
        end: () => ended++,
      })
    )
    const byPlayer = agent.call('simulate_team', { members })
    expect(agentWork.now()).toBeUndefined()
    await vi.waitFor(() =>
      expect(agentWork.now()).toEqual({ count: 1, progress: 40 })
    )
    agentWork.stopAll()
    await expect(byPlayer).rejects.toThrow('The player stopped')
    expect(agentWork.now()).toBeUndefined()

    const abort = new AbortController()
    const byAgent = agent.call(
      'simulate_team',
      { members },
      { signal: abort.signal }
    )
    await vi.waitFor(() => expect(agentWork.now()).toBeDefined())
    abort.abort(new Error('not wanted any more'))
    await expect(byAgent).rejects.toThrow('not wanted any more')
    expect(ended).toBe(2)
  })
})
