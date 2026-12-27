import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { SimHit } from '@genshin-optimizer/engine/sim'
import {
  parseRotation,
  rotationTemplates,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import { getTeamDataWith } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { DocumentSection } from '@genshin-optimizer/gi/sheets'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { getTeamDataCalc } from '@genshin-optimizer/gi/ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import { constant, customStringRead, equal } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { buffEffects, describeTimed } from './buffs'
import { hitStateTracks } from './hitStateTracks'
import { linkedFields } from './sheetLinks'
import type { TimelineTrack } from './timelineModel'
import { timelineTracks } from './timelineModel'

const MEMBERS: CharacterKey[] = ['Sandrone', 'YaeMiko', 'Odette', 'Danica']

/** The team, Odette at `constellation`, and what a buff in a state gives at a moment, as the timeline reads it */
function teamWith(constellation: number) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of MEMBERS)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: key === 'Odette' ? constellation : 0,
    })
  const ids = MEMBERS.map((k) => database.teamChars.new(k))
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  const teamData = getTeamDataCalc(database, teamId, 'F', '') as TeamData
  const effectsOf = (
    owner: CharacterKey,
    path: string[],
    value: string,
    states = [{ owner, path, value }]
  ) => {
    const data = getTeamDataWith(database, teamId, { states })
    if (!data) throw new Error('no team data')
    const ui = uiDataForTeam(
      { Sandrone: data.Sandrone, ...data },
      'F',
      'Sandrone'
    )
    const sheets = Object.fromEntries(
      MEMBERS.map((ck) => [ck, { ...teamData[ck], target: ui[ck]!.target }])
    ) as TeamData
    const { fields } = describeTimed({ owner, path }, value, sheets)
    return buffEffects(fields?.[value], ui[owner]!.target)
  }
  return { database, teamId, teamData, effectsOf }
}

describe("a buff's effects include the sections its sheet shows only with it", () => {
  const splendor = ['Odette', 'a1TeamSplendor']

  it("lists Odette's C2 ATK% with her A1 Marvelous Splendor stacks", () => {
    const effects = teamWith(2).effectsOf('Odette', splendor, '6')
    const atk = effects.find((e) => e.stat === 'atk_')
    // (7% ATK for each of the 6 stacks her teammates hold)
    expect(atk?.value).toBe('42%')
    // (and still the A1's own Stellar DMG bonuses)
    expect(effects.some((e) => e.stat?.startsWith('stellar'))).toBe(true)
  })

  it('leaves the C2 ATK% out before C2', () => {
    const effects = teamWith(1).effectsOf('Odette', splendor, '6')
    expect(effects.some((e) => e.stat === 'atk_')).toBe(false)
    expect(effects.length).toBeGreaterThan(0)
  })
})

describe('a buff the whole team gets something by', () => {
  const teamBuffAt = (
    key: CharacterKey,
    constellation: number,
    path: string[],
    value: string
  ) => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation,
    })
    const teamId = database.teams.new({
      loadoutData: [
        { teamCharId: database.teamChars.new(key) },
      ] as LoadoutDatum[],
    })
    const teamData = getTeamDataCalc(database, teamId, 'F', '') as TeamData
    return describeTimed({ owner: key, path }, value, teamData).teamBuff
  }

  it('Frostglow is the Traveler’s own until C6 shares a bonus by it', () => {
    const at = (constellation: number) =>
      teamBuffAt(
        'TravelerCryo',
        constellation,
        ['TravelerCryo', 'burstFrostglow'],
        '8'
      )
    expect(at(0)).toBe(false)
    expect(at(5)).toBe(false)
    expect(at(6)).toBe(true)
  })

  it('Odette’s Burst from C4', () => {
    const at = (constellation: number) =>
      teamBuffAt('Odette', constellation, ['Odette', 'burst'], 'on')
    expect(at(3)).toBe(false)
    expect(at(4)).toBe(true)
  })
})

describe('linkedFields', () => {
  const read = (name: string) => customStringRead(['conditional', 'Test', name])
  const node = constant(1)
  const toggle = (name: string, talent = 'skill') => ({
    talent,
    section: {
      path: ['Test', name],
      value: read(name),
      name,
      states: { on: { fields: [{ node }] } },
    },
  })
  const shownWith = (talent: string, ...names: string[]) => ({
    talent,
    section: {
      canShow: names.reduce(
        (n, name) => equal(read(name), 'on', n),
        constant(1) as ReturnType<typeof constant>
      ),
      fields: [{ node }],
    },
  })
  const keys = (
    sections: { section: unknown; talent?: string }[],
    name: string
  ) =>
    linkedFields(sections as { section: DocumentSection }[], ['Test', name])
      .length
  const data = (shown: boolean) =>
    ({ get: () => ({ value: shown ? 1 : 0 }) }) as unknown as UIData

  it("takes only the non-conditional sections whose condition reads the buff's conditional", () => {
    const sections = [
      toggle('cond'),
      shownWith('skill', 'cond'),
      shownWith('skill', 'other'),
      { talent: 'skill', section: { fields: [{ node }] } },
      {
        talent: 'skill',
        section: { canShow: equal(read('cond'), 'on', 1), text: 'words' },
      },
    ]
    expect(keys(sections, 'cond')).toBe(1)
    expect(keys(sections, 'other')).toBe(1)
    expect(keys(sections, 'none')).toBe(0)
  })

  it('shows each field only when its section shows, and its own condition still holds', () => {
    const canShow = equal(read('cond'), 'on', 1)
    const [first, second] = linkedFields(
      [
        toggle('cond'),
        {
          talent: 'skill',
          section: {
            canShow,
            fields: [{ node }, { node, canShow: () => false }],
          },
        },
      ] as unknown as { section: DocumentSection }[],
      ['Test', 'cond']
    )
    expect(first.canShow?.(data(true))).toBe(true)
    expect(first.canShow?.(data(false))).toBe(false)
    expect(second.canShow?.(data(true))).toBe(false)
  })

  it('puts a section that reads an unlock switch and a buff under the buff only', () => {
    const sections = [
      toggle('lockHomework'),
      toggle('inBurst', 'burst'),
      shownWith('c4', 'lockHomework', 'inBurst'),
    ]
    expect(keys(sections, 'inBurst')).toBe(1)
    expect(keys(sections, 'lockHomework')).toBe(0)
  })

  it('puts a section that reads two buffs under the one just before it in its talent', () => {
    const sections = [
      toggle('absorb', 'burst'),
      toggle('c6', 'burst'),
      shownWith('burst', 'absorb', 'c6'),
    ]
    expect(keys(sections, 'c6')).toBe(1)
    expect(keys(sections, 'absorb')).toBe(0)
  })

  it('leaves out a section of two buffs when neither comes just before it in its talent', () => {
    const sections = [
      toggle('a1', 'passive1'),
      toggle('a4', 'passive2'),
      shownWith('skill', 'a1', 'a4'),
    ]
    expect(keys(sections, 'a1')).toBe(0)
    expect(keys(sections, 'a4')).toBe(0)
  })

  it("puts it under each of a preceding conditional's states it reads", () => {
    const states = Object.fromEntries(
      ['pyro', 'hydro'].map((el) => [
        el,
        { path: ['Test', el], value: read(el), name: el, fields: [{ node }] },
      ])
    )
    const sections = [
      { talent: 'c4', section: { states } },
      shownWith('c4', 'pyro', 'hydro'),
    ]
    expect(keys(sections, 'pyro')).toBe(1)
    expect(keys(sections, 'hydro')).toBe(1)
  })
})

describe('hitStateTracks', () => {
  const timed: TimelineTrack = {
    key: 'YaeMiko|YaeMiko.c1',
    owner: 'YaeMiko',
    path: ['YaeMiko', 'c1'],
    kind: 'ribbon',
    group: 'kit',
    segments: [{ start: 0, end: 600, value: 'on' }],
    max: 1,
  }
  const hit = (states: SimHit['states']) => ({ t: 300, states })

  it('makes a track up on the hit frame for each state it alone has', () => {
    const tracks = hitStateTracks(
      hit([
        { owner: 'Odette', path: ['Odette', 'c2NearOpponent'], value: 'on' },
        { owner: 'team', path: ['reaction', 'something'], value: 'on' },
        { owner: 'Sandrone', path: ['Silverdawn', 'proc'], value: '2' },
      ]),
      [timed]
    )
    expect(tracks.map((x) => [x.key, x.group, x.segments, x.hitOnly])).toEqual([
      [
        'Odette|Odette.c2NearOpponent',
        'kit',
        [{ start: 300, end: 301, value: 'on' }],
        true,
      ],
      [
        'team|reaction.something',
        'team',
        [{ start: 300, end: 301, value: 'on' }],
        true,
      ],
      [
        'Sandrone|Silverdawn.proc',
        'gear',
        [{ start: 300, end: 301, value: '2' }],
        true,
      ],
    ])
  })

  it('leaves out timed conditionals, internal ones, empty states and repeats', () => {
    const tracks = hitStateTracks(
      hit([
        { owner: 'YaeMiko', path: ['YaeMiko', 'c1'], value: 'on' },
        { owner: 'Odette', path: ['Odette', '_internal'], value: 'on' },
        { owner: 'Odette', path: ['Odette', 'off'], value: '' },
        { owner: 'Odette', path: ['Odette', 'twice'], value: 'a' },
        { owner: 'Odette', path: ['Odette', 'twice'], value: 'b' },
      ]),
      [timed]
    )
    expect(tracks.map((x) => [x.key, x.segments[0].value])).toEqual([
      ['Odette|Odette.twice', 'b'],
    ])
  })

  it('has nothing without a hit or states', () => {
    expect(hitStateTracks(undefined, [timed])).toEqual([])
    expect(hitStateTracks({ t: 0 }, [timed])).toEqual([])
  })
})

describe("a played hit's own buffs at its moment", () => {
  const template = rotationTemplates.find(
    (x) =>
      x.members.includes('Odette') &&
      x.members.includes('Sandrone') &&
      x.members.includes('YaeMiko')
  )!
  const sim = simulateRotation({
    rotation: parseRotation(
      template.text,
      template.members.map((characterKey) => ({
        characterKey,
        name: characterKey,
      }))
    ),
    members: template.members,
    elements: Object.fromEntries(
      template.members.map((k) => [k, getCharEle(k)])
    ),
    constellations: { Odette: 2 },
    repeats: 1,
    keep: 'all',
  })
  const tracks = timelineTracks(sim)

  it("shows Odette's C2 RES shred on a hit while her Dance Double is out", () => {
    const hit = sim.hits.find((h) =>
      h.states?.some((s) => s.path[1] === 'c2NearOpponent' && s.value)
    )
    expect(hit).toBeDefined()
    const own = hitStateTracks(hit, tracks)
    const c2 = own.find((x) => x.path[1] === 'c2NearOpponent')
    expect(c2?.hitOnly).toBe(true)
    expect(c2?.segments).toEqual([
      { start: hit!.t, end: hit!.t + 1, value: 'on' },
    ])
  })

  it('names it from the sheet, as the C2', () => {
    const { teamData } = teamWith(2)
    const info = describeTimed(
      { owner: 'Odette', path: ['Odette', 'c2NearOpponent'] },
      'on',
      teamData
    )
    expect(info.unnamed).toBeUndefined()
    expect(info.talent).toBe('constellation2')
  })
})
