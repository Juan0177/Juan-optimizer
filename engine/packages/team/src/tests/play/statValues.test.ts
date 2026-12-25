/** `StatValues` against `UIData`: every stat and hit of a team, as its builds and buffs change */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import { UIData, uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import type { Data, NumNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  data as dataNode,
  input,
  percent,
} from '@genshin-optimizer/gi/wr'
import { beforeAll, describe, expect, it } from 'vitest'
import { getTeamDataInStates } from '../../data'
import { StatValues } from '../../statValues'

const MEMBERS = ['HuTao', 'Sucrose', 'Bennett', 'Furina'] as const
type States = Parameters<
  NonNullable<ReturnType<typeof getTeamDataInStates>>['conditionals']
>[0]
const on = (owner: string, sheet: string, name: string, value: string) =>
  ({ owner, path: [sheet, name], value }) as States[number]
const STATES: States[] = [
  [],
  [on('Bennett', 'NoblesseOblige', 'set4', 'on')],
  [
    on('Furina', 'Furina', 'burstFanfare', '217'),
    on('Sucrose', 'Sucrose', 'skillHit', 'hit'),
    on('HuTao', 'HuTao', 'skill', 'on'),
  ],
  [on('HuTao', 'CrimsonWitchOfFlames', 'stack', '3')],
]
const BUILDS = [
  { art: { hp: 4780, atk: 311, critRate_: 0.311 }, artSet: {} },
  {
    art: { hp: 5377, atk_: 0.466, eleMas: 187, enerRech_: 0.518 },
    artSet: { NoblesseOblige: 4, CrimsonWitchOfFlames: 4 },
  },
  { art: { hp_: 0.466 }, artSet: { CrimsonWitchOfFlames: 2 } },
].map(({ art, artSet }) => {
  const nodes = (of: object) =>
    Object.fromEntries(Object.entries(of).map(([k, x]) => [k, constant(x)]))
  return { art: nodes(art), artSet: nodes(artSet) } as Data
})
const formulasIn = (nodes: object): NumNode[] => {
  const found: NumNode[] = []
  const visit = (x: unknown) => {
    if (!x || typeof x !== 'object') return
    if ('operation' in x) found.push(x as NumNode)
    else Object.values(x).forEach(visit)
  }
  visit(nodes)
  return found
}

describe('the numbers of a team’s stats', () => {
  let layers: Map<string, Data[]>
  let conditionals: (states: States) => Partial<Record<string, object>>
  let database: ArtCharDatabase
  beforeAll(() => {
    database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of MEMBERS) {
      database.chars.getWithInitWeapon(key)
      database.chars.set(key, { level: 90, ascension: 6, constellation: 6 })
    }
    const teamId = database.teams.new({
      loadoutData: MEMBERS.map((key) => ({
        teamCharId: database.teamChars.new(key),
      })) as LoadoutDatum[],
    })
    const team = getTeamDataInStates(database, teamId, {})!
    conditionals = team.conditionals
    const targets = uiDataForTeam(team.teamData, 'F', 'HuTao', {}, true)
    layers = new Map(
      Object.entries(targets).map(([key, { target }]) => [key, target.data])
    )
  })
  /** The builds and the buffs' states that a reading has */
  const put = (reading: number) => {
    const now = conditionals(STATES[reading % STATES.length])
    let i = reading
    for (const [member, [own]] of layers)
      Object.assign(
        own,
        { conditional: now[member] },
        BUILDS[i++ % BUILDS.length]
      )
  }
  const over = <T extends { child: (data: Data) => T }>(
    origin: T,
    own: Data[]
  ): T => own.reduceRight((under: T, data) => under.child(data), origin)

  it('are those of the pages that explain them, whatever was read before', () => {
    const read = new Set<string>()
    const origin = StatValues.origin((path) => read.add(path.join('.')))
    let compared = 0
    for (let reading = 0; reading < 12; reading++) {
      put(reading)
      origin.next()
      const pages = new UIData(undefined, undefined)
      for (const own of layers.values()) {
        const [values, page] = [over(origin, own), over(pages, own)]
        const stats = [
          ...formulasIn(input.total),
          ...formulasIn(own[0].display ?? {}),
        ]
        for (const stat of stats) {
          const value = values.get(stat)
          expect(value).toEqual(page.get(stat).value)
          if (Number.isFinite(value)) compared++
        }
      }
    }
    expect(compared).toBeGreaterThan(5000)
    expect(read).toContain('conditional.Furina.burstFanfare')
    expect(read).toContain('artSet.NoblesseOblige')
    expect(read).toContain('art.critRate_')
  })

  it('are those of an attack in each hit mode, whatever each attack sets', () => {
    const origin = StatValues.origin(() => {})
    const sets = [
      { premod: {}, talentMulti: 1 },
      { premod: { all_dmg_: percent(0.2) }, talentMulti: 1.5 },
      { premod: { all_dmg_: percent(0.7) }, talentMulti: 1 },
      {
        premod: { atk: constant(500), critRate_: percent(0.3) },
        talentMulti: 1,
      },
    ]
    const own = layers.get('HuTao')!
    const layerOf = (mode: string, set: (typeof sets)[number]) =>
      ({
        premod: set.premod,
        hit: {
          hitMode: constant(mode),
          talentMulti: constant(set.talentMulti),
        },
      }) as unknown as Data
    const onPage = (hit: NumNode, layer: Data) =>
      over(new UIData(undefined, undefined), own).get(dataNode(hit, layer))
        .value
    put(1)
    const hits = formulasIn(own[0].display ?? {}).filter(
      (hit) =>
        onPage(hit, layerOf('critHit', sets[0])) >
        onPage(hit, layerOf('hit', sets[0]))
    )
    expect(hits.length).toBeGreaterThan(10)
    const seen = new Set<number>()
    for (let reading = 0; reading < 40; reading++) {
      put(reading)
      const set = sets[(reading >> 1) % sets.length]
      const hit = hits[(reading * 7) % hits.length]
      origin.next()
      const values = over(origin, own)
      for (const mode of ['hit', 'critHit', 'avgHit']) {
        const layer = layerOf(mode, set)
        const value = values.attack(layer).get(hit)
        expect(value).toEqual(onPage(hit, layer))
        seen.add(value)
      }
    }
    expect(seen.size).toBeGreaterThan(60)
  })
})
