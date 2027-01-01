import type {
  CharacterFacts,
  FactsIndex,
  Gear,
  KnownCharacter,
  MemberFacts,
  RankedCharacter,
  Ranking,
  TeamFacts,
  TeamReply,
} from '../../../apps/frontend/seo/facts'
import { TEAM_REPLY } from '../../../apps/frontend/seo/facts'
import worker from './index'

const SITE = 'https://site.test'

const known = (
  name: string,
  element: string,
  constellation: number,
  more: Partial<KnownCharacter> = {}
): KnownCharacter => ({
  key: name.replace(/ /g, ''),
  name,
  element,
  rarity: constellation === 6 ? 4 : 5,
  weapon: 'polearm',
  constellation,
  icon: `assets/${name}.png`,
  page: `${name.toLowerCase().replace(/ /g, '-')}-optimizer/`,
  ...more,
})
const member = (
  character: string,
  constellation: number,
  weapon: string,
  needs = 100
): MemberFacts => ({
  character,
  constellation,
  dps: 20_000,
  sharePercent: 25,
  energyRecharge: { has: needs + 2.5, needs },
  weapon: { name: weapon, refinement: 5 },
  sets: { 'Emblem of Severed Fate': 4 },
  sands: 'enerRech_',
  goblet: 'electro_dmg_',
  circlet: 'critRate_',
  stats: {},
})

const national: TeamFacts = {
  name: 'Raiden National',
  game: '7.3',
  dps: 75_379,
  page: 'teams/raiden-shogun-bennett-xingqiu-xiangling/',
  members: [
    member('Raiden Shogun', 0, 'The Catch', 250),
    member('Bennett', 6, 'Alley Flash'),
    member('Xingqiu', 6, 'Sacrificial Sword', 180),
    member('Xiangling', 6, 'The Catch', 200),
  ],
  rotationSeconds: 20,
  damagePerRotation: 1_507_580,
  rotation: 'Raiden E > Xingqiu Q E',
  source: { name: 'KQM' },
  notes: [],
  link: `${SITE}/#/teams/import?data=z.abc`,
}
const index: FactsIndex = {
  game: '7.3',
  calculatedOn: '2026-12-30',
  engine: 'assets/agent.worker-1.js',
  texts: 'assets/locales/en/:ns.json',
  characters: [
    known('Raiden Shogun', 'electro', 0, { also: ['Ei'], isCalculated: true }),
    known('Bennett', 'pyro', 6),
    known('Xingqiu', 'hydro', 6),
    known('Xiangling', 'pyro', 6),
    known('Hu Tao', 'pyro', 1),
    known('Pyro Traveler', 'pyro', 6),
    known('Cryo Traveler', 'cryo', 6),
  ],
  teams: [
    { ...national, members: national.members.map((m) => m.character) },
    {
      name: 'Hu Tao Vaporize',
      members: ['Hu Tao', 'Xingqiu', 'Bennett', 'Xiangling'],
      dps: 60_000,
      page: 'teams/hu-tao-xingqiu-bennett-xiangling/',
    },
  ],
}
const raiden: RankedCharacter = {
  name: 'Raiden Shogun',
  element: 'electro',
  rarity: 5,
  page: 'raiden-shogun-optimizer/',
  teamPage: national.page,
  members: national.members.map((m) => m.character),
  free: [75_379, 77_000, 90_000, 91_000, 92_000, 93_000, 99_000],
  weapon: { name: 'Engulfing Lightning', refinement: 1, isSignature: true },
  withWeapon: [80_000, 82_000, 96_000, 97_000, 98_000, 99_000, 105_000],
  searched: [0, 2, 6],
  rotations: [
    {
      rotation: 'Raiden Q > Xingqiu E Q',
      free: [2, 3, 4, 5, 6],
      withWeapon: [6],
    },
  ],
}
const ranking: Ranking = { game: '7.3', characters: [raiden] }
const build: CharacterFacts = {
  name: 'Raiden Shogun',
  game: '7.3',
  page: 'raiden-shogun-optimizer/',
  teams: [{ ...index.teams[0]!, sharePercent: 21, energyNeed: 250 }],
  energyRecharge: '180% to 250%',
  weapons: [
    {
      rank: 1,
      weapon: 'Engulfing Lightning',
      refinement: 1,
      rarity: 5,
      from: 'limited banner',
      sets: '4 Emblem of Severed Fate',
      percentOfBest: 100,
    },
    {
      rank: 9,
      weapon: 'The Catch',
      refinement: 5,
      rarity: 4,
      from: 'fishing',
      sets: '4 Emblem of Severed Fate',
      percentOfBest: 94.2,
      missesEnergyNeeds: true,
    },
  ],
  sets: [
    {
      sets: '4 Emblem of Severed Fate',
      mainStats: 'Energy Recharge / Electro DMG Bonus / CRIT Rate',
      percentOfBest: 100,
    },
  ],
  setsWith: 'The Catch R5',
  upgrades: raiden,
  rotation: national.rotation,
}
const gear: Gear = {
  game: '7.3',
  weapons: [
    {
      name: 'Staff of Homa',
      about: '5★ R1, limited banner',
      bestFor: ['Hu Tao'],
      goodFor: [{ character: 'Raiden Shogun', percentOfBest: 98.4 }],
    },
    {
      name: 'Favonius Lance',
      about: '4★ R5, standard wishes',
      bestFor: [],
      goodFor: [{ character: 'Xiangling', percentOfBest: 99.1 }],
    },
  ],
  sets: [
    {
      name: 'Emblem of Severed Fate',
      bestFor: ['Raiden Shogun', 'Xiangling'],
      goodFor: [],
    },
  ],
}

const files: Record<string, unknown> = {
  'data/gear.json': gear,
  'data/index.json': index,
  'data/ranking.json': ranking,
  'data/teams/raiden-shogun-bennett-xingqiu-xiangling.json': national,
  'data/characters/raiden-shogun.json': build,
}

let calls = 0
beforeEach(() => {
  vi.stubGlobal('fetch', async (url: string) => {
    const content = files[url.replace(`${SITE}/`, '')]
    return content ? Response.json(content) : new Response('', { status: 404 })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const counted: string[][] = []
const USED = {
  writeDataPoint: ({ blobs }: { blobs: string[] }) => void counted.push(blobs),
}
const send = (init: RequestInit, path = '') =>
  worker.fetch(new Request(`${SITE}/api/mcp${path}`, init), { SITE, USED })

/** What the app that asks calls itself */
let agent = 'Claude-User'

async function ask(method: string, params: object = {}, path?: string) {
  calls += 1
  const response = await send(
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'Mcp-Protocol-Version': '2025-11-25',
        'User-Agent': agent,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: calls, method, params }),
    },
    path
  )
  expect(response.status).toBe(200)
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*')
  const text = await response.text()
  const json = text.startsWith('{')
    ? text
    : text
        .split('\n')
        .find((line) => line.startsWith('data: {'))!
        .slice('data: '.length)
  return JSON.parse(json).result
}
const call = async (name: string, args: object) => {
  const { content, _meta, structuredContent, isError } = await ask(
    'tools/call',
    { name, arguments: args }
  )
  // (some chats show a model only this part, where there is one)
  expect(structuredContent).toBeUndefined()
  return {
    isError,
    text: content[0].text as string,
    reply: _meta?.[TEAM_REPLY] as TeamReply,
  }
}
const team = (...members: (string | object)[]) =>
  call('get_team_dps', {
    members: members.map((m) => (typeof m === 'string' ? { character: m } : m)),
  })

interface Schema {
  description?: string
  properties?: Record<string, Schema>
  items?: Schema
}
interface Tool {
  name: string
  inputSchema: Schema
}

describe('the server', () => {
  it('says who it is, with an icon of its own', async () => {
    const { serverInfo, instructions } = await ask('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'chat', version: '1' },
    })
    expect(serverInfo).toMatchObject({
      name: 'stellar-optimizer',
      title: 'Stellar Optimizer',
    })
    expect(serverInfo.icons[0].src).toMatch(/^data:image\/png;base64,/)
    expect(serverInfo.icons[0].src.length).toBeLessThan(10_000)
    expect(instructions).toContain('Stellar Optimizer')
  })

  it('counts which tool answered in which app, and nothing else', async () => {
    counted.length = 0
    await ask('tools/list')
    await team('Raiden Shogun', 'Bennett', 'Xingqiu', 'Xiangling')
    for (const [name, answers] of [
      ['openai-mcp/1.0.0', 'ChatGPT'],
      ['openai-mcp/1.0.0 (Codex)', 'Codex'],
      ['Google', 'Gemini'],
      ['some-scanner/0.2 (mailto:me@example.com)', 'Other'],
    ]) {
      agent = name!
      await call('get_character_build', { character: 'Nobody' })
      expect(counted.at(-1)).toEqual([answers, 'get_character_build', 'asked'])
    }
    agent = 'Claude-User'
    expect(counted[0]).toEqual(['Claude', 'get_team_dps', 'done'])
    expect(counted).toHaveLength(5)
  })

  it('describes every argument of its tools', async () => {
    const { tools } = await ask('tools/list')
    const undescribed = (schema: Schema, path: string): string[] =>
      Object.entries(schema.properties ?? {}).flatMap(([name, argument]) => [
        ...(argument.description ? [] : [`${path}.${name}`]),
        ...undescribed(argument.items ?? argument, `${path}.${name}`),
      ])
    expect(
      tools.flatMap(({ name, inputSchema }: Tool) =>
        undescribed(inputSchema, name)
      )
    ).toEqual([])
  })

  it('can be read about before connecting to it', async () => {
    const response = await send({}, '/server-card')
    expect(response.headers.get('Content-Type')).toBe(
      'application/mcp-server-card+json'
    )
    const { name, description, version, remotes } = await response.json()
    expect(name).toMatch(/^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/)
    expect(description.length).toBeLessThanOrEqual(100)
    expect(remotes[0].url).toBe(`${SITE}/api/mcp`)
    const { protocolVersion, serverInfo } = await ask('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'chat', version: '1' },
    })
    expect(serverInfo.version).toBe(version)
    expect(remotes[0].supportedProtocolVersions).toContain(protocolVersion)
  })

  it('has tools as the directories of ChatGPT and Claude ask for them', async () => {
    const { tools } = await ask('tools/list')
    expect(tools).toHaveLength(4)
    for (const { name, title, description, annotations } of tools) {
      expect(name).toMatch(/^[a-z_]{1,64}$/)
      expect(title).toBeTruthy()
      expect(description.length).toBeLessThan(600)
      expect(annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      })
    }
  })

  it('gives the page of its card, which may only reach the site', async () => {
    const { tools } = await ask('tools/list')
    const address = tools.find((t: { _meta?: unknown }) => t._meta)._meta.ui
      .resourceUri
    const { contents } = await ask('resources/read', { uri: address })
    expect(contents[0]).toMatchObject({
      uri: address,
      mimeType: 'text/html;profile=mcp-app',
      _meta: {
        ui: { csp: { connectDomains: [SITE], resourceDomains: [SITE] } },
      },
    })
    expect(contents[0].text).toContain(`src="${SITE}/embed/team.js"`)
    // (a rule of the page's own would count for the card's texts too)
    expect(contents[0].text).toMatch(/<style>@keyframes late\{[^<]+\}<\/style>/)
  })

  it('has the same tools without the card at an address of their own', async () => {
    const { tools } = await ask('tools/list', {}, '/text')
    const names = (all: { name: string }[]) => all.map(({ name }) => name)
    expect(names(tools)).toEqual(names((await ask('tools/list')).tools))
    expect(JSON.stringify(tools)).not.toContain('ui://')
    const { content, _meta } = await ask(
      'tools/call',
      {
        name: 'get_team_dps',
        arguments: { members: [{ character: 'Hu Tao' }] },
      },
      '/text'
    )
    expect(_meta?.[TEAM_REPLY]).toBeUndefined()
    expect(content[0].text).not.toContain('card')
    expect(content[0].text).toContain(
      `${SITE}/genshin-dps-calculator/?team=Hu+Tao`
    )
  })

  it('sends a person who opens the address to the page about it', async () => {
    const response = await send({ headers: { Accept: 'text/html,*/*' } })
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe(`${SITE}/mcp/`)
    const stream = await send({ headers: { Accept: 'text/event-stream' } })
    expect(stream.status).toBe(405)
    expect((await send({ method: 'OPTIONS' })).status).toBe(204)
  })
})

describe("a team's DPS", () => {
  it('is the one of the site for a team it has, in any order and by any name', async () => {
    const { text, reply, isError } = await team(
      'xiangling',
      'Ei',
      'Bennett',
      'Xingqiu'
    )
    expect(isError).toBeFalsy()
    expect(text).toContain('Raiden National does 75,379 DPS')
    expect(text).toContain('Raiden Shogun C0: 20,000 DPS (25%). The Catch R5')
    expect(text).toContain('Energy Recharge 252.5%, needs 250%')
    expect(text).toContain(`Rotation, from KQM: ${national.rotation}`)
    expect(text).toContain(`${SITE}/${national.page}`)
    expect(reply).toEqual({
      members: ['Xiangling', 'Raiden Shogun', 'Bennett', 'Xingqiu'].map(
        (character) => ({ character })
      ),
      page: national.page,
    })
  })

  it('is found by what players call the team', async () => {
    const byName = (name: string) => call('get_team_dps', { team: name })
    const { text, reply } = await byName('National team')
    expect(text).toContain('Raiden National does 75,379 DPS')
    expect(reply.members.map((m) => m.character)).toEqual(
      index.teams[0]!.members
    )
    expect(reply.page).toBe(national.page)
    for (const [question, answer] of [
      ['International', 'None of the calculated teams is called'],
      ['team', 'Ask with its members'],
      ['', "Ask with the team's members, or with its name"],
    ]) {
      const { isError, text } = await byName(question!)
      expect(isError).toBe(true)
      expect(text).toContain(answer)
    }
  })

  it('is the same when the usual constellation and weapon are named', async () => {
    const { reply } = await team(
      { character: 'Raiden', constellation: 0, weapon: 'catch' },
      'Bennett',
      { character: 'Xingqiu', weapon: 'Sacrificial Sword', refinement: 5 },
      'Xiangling'
    )
    expect(reply.page).toBe(national.page)
  })

  it('is known for the main DPS with other constellations or their best weapon', async () => {
    const others = ['Bennett', 'Xingqiu', 'Xiangling']
    const c2 = await team({ character: 'Raiden', constellation: 2 }, ...others)
    expect(c2.text).toContain(
      'Raiden Shogun at C2 this team does 90,000 DPS, in another rotation: Raiden Q'
    )
    expect(c2.reply.page).toBeUndefined()
    const signature = { character: 'Raiden', weapon: 'Engulfing Lightning' }
    const c0 = await team(signature, ...others)
    expect(c0.text).toContain('at C0 on Engulfing Lightning R1')
    expect(c0.text).toContain('80,000 DPS.')
  })

  it('is left to the card for any other team, with the close ones', async () => {
    const { text, reply } = await team(
      { character: 'Hu Tao', constellation: 1, weapon: 'Staff of Homa' },
      'Xingqiu',
      'Bennett'
    )
    expect(text).toContain('no ready-made number')
    expect(text).toContain(
      `${SITE}/genshin-dps-calculator/?team=Hu+Tao+C1+/+Staff+of+Homa,Xingqiu,Bennett`
    )
    expect(text).toContain('Hu Tao Vaporize')
    expect(reply).toEqual({
      members: [
        { character: 'Hu Tao', constellation: 1, weapon: 'Staff of Homa' },
        { character: 'Xingqiu' },
        { character: 'Bennett' },
      ],
    })
  })

  it("is the card's too with a rotation of the player's", async () => {
    const { reply } = await call('get_team_dps', {
      members: national.members.map(({ character }) => ({ character })),
      rotation: 'Raiden E Q N3',
    })
    expect(reply.page).toBeUndefined()
    expect(reply.rotation).toBe('Raiden E Q N3')
    expect(reply.opener).toBeUndefined()
  })

  it('plays the first rotation as the player does, where it differs', async () => {
    const { text, reply } = await call('get_team_dps', {
      members: national.members.map(({ character }) => ({ character })),
      rotation: 'Raiden Q N3 > Bennett E',
      opener: 'Raiden E',
    })
    expect(reply).toMatchObject({
      rotation: 'Raiden Q N3 > Bennett E',
      opener: 'Raiden E',
    })
    expect(text).toContain(
      '&rotation=Raiden+Q+N3+%3E+Bennett+E&opener=Raiden+E'
    )
  })

  it('asks for the loop when only the first rotation is given', async () => {
    const { isError, text } = await call('get_team_dps', {
      members: [{ character: 'Raiden' }],
      opener: 'Raiden E',
    })
    expect(isError).toBe(true)
    expect(text).toContain('"rotation"')
  })

  it('tells chats that the first rotation can differ', async () => {
    const { tools } = await ask('tools/list')
    const { inputSchema } = tools.find(
      ({ name }: { name: string }) => name === 'get_team_dps'
    )
    expect(inputSchema.properties.rotation.description).toContain('loop')
    expect(inputSchema.properties.opener.description).toContain('once')
    // (the directories keep a copy of the tools: only what is optional may be added)
    expect(inputSchema.required ?? []).toEqual([])
  })

  it.each([
    ['Traveler', '"Traveler" can be Pyro Traveler and Cryo Traveler'],
    ['Gandalf', 'is called "Gandalf"'],
  ])('asks back for %s', async (name, question) => {
    const { isError, text } = await team(name, 'Bennett')
    expect(isError).toBe(true)
    expect(text).toContain(question)
  })

  it('has each character once', async () => {
    expect((await team('Raiden', 'Ei')).isError).toBe(true)
  })
})

describe('builds and rankings', () => {
  it('compares weapons and sets', async () => {
    const { text } = await call('get_character_build', { character: 'Raiden' })
    expect(text).toContain(
      '1. Engulfing Lightning R1 (5★, limited banner): 100%'
    )
    expect(text).toContain(
      'On Engulfing Lightning R1, their signature weapon: C0 80,000'
    )
    expect(text).toContain('9. The Catch R5 (4★, fishing): 94.2%, too little')
    expect(text).toContain('each in the best rotation found')
    expect(text).toContain('C6 99,000')
    expect(text).toContain(
      'Another one does more at C2 to C6, with Engulfing Lightning at C6: Raiden Q'
    )
    expect(text).toContain('- 250% in Raiden National')
    expect(text).toContain(`${SITE}/raiden-shogun-optimizer/`)
  })

  it('says so for someone without numbers', async () => {
    const { text, isError } = await call('get_character_build', {
      character: 'Hu Tao',
    })
    expect(isError).toBeFalsy()
    expect(text).toContain('Hu Tao is in none')
  })

  it('tells whom a weapon or set is for, by part of its name too', async () => {
    const homa = await call('get_gear_users', { name: 'homa' })
    expect(homa.text).toContain('Staff of Homa (5★ R1, limited banner)')
    expect(homa.text).toContain('The best weapon for Hu Tao.')
    expect(homa.text).toContain('Raiden Shogun 98.4%')
    expect(homa.text).toContain(`${SITE}/genshin-weapons/`)
    const lance = await call('get_gear_users', { name: 'Favonius Lance' })
    expect(lance.text).toContain('for none of the characters compared')
    const emblem = await call('get_gear_users', {
      name: 'Emblem of Severed Fate',
    })
    expect(emblem.text).toContain(
      'The best artifact set for Raiden Shogun and Xiangling.'
    )
    expect(emblem.text).toContain(`${SITE}/genshin-artifact-sets/`)
    const unknown = await call('get_gear_users', { name: 'Dull Blade' })
    expect(unknown.isError).toBeFalsy()
    expect(unknown.text).toContain('No weapon or artifact set called')
  })

  it('ranks teams and characters', async () => {
    const hers = await call('get_dps_ranking', {
      of: 'teams',
      with: ['Hu Tao'],
    })
    expect(hers.text).toContain('1. Hu Tao Vaporize')
    expect(hers.text).not.toContain('Raiden National')
    const all = await call('get_dps_ranking', { of: 'teams', element: 'pyro' })
    expect(all.text).toMatch(/1\. Raiden National.*\n2\. Hu Tao Vaporize/)
    const withFew = async (maxFiveStars: number) =>
      (await call('get_dps_ranking', { of: 'teams', maxFiveStars })).text
    expect(await withFew(1)).toContain('1. Raiden National')
    expect(await withFew(0)).toContain('No teams with ready-made numbers fit')
    const c6 = await call('get_dps_ranking', {
      of: 'characters',
      constellation: 6,
    })
    expect(c6.text).toContain('1. Raiden Shogun: 99,000 DPS (105,000 on')
  })

  it('says that nothing was loaded when the site does not answer', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }))
    vi.setSystemTime(Date.now() + 60 * 60_000)
    const { isError, text } = await team('Raiden')
    vi.useRealTimers()
    expect(isError).toBe(true)
    expect(text).toContain('could not be loaded')
  })
})
