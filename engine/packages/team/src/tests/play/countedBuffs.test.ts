/** Buffs whose states are counts: read as numbers, they give what each state's own data gives */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import type { Data, NumNode } from '@genshin-optimizer/gi/wr'
import { constant, input } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { countedBuffs, countStates } from '../../countedBuffs'
import type { BuffContext } from '../../data'
import { buffContextKey } from '../../data'
import { contextSource, sharedSource } from '../../teamSources'

const members = ['Furina', 'Neuvillette', 'Bennett', 'Xiangling'] as const
const isSet = (key: string): key is ArtifactSetKey =>
  (allArtifactSetKeys as readonly string[]).includes(key)

function setup(constellation: number) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const ids = members.map((key) => {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation,
    })
    return database.teamChars.new(key)
  })
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  return { database, teamId }
}
/** What the counted buffs give, of everything a member's hits read */
const STATS: NumNode[] = [
  input.total.hp,
  input.total.critRate_,
  input.total.all_dmg_,
  input.total.hydro_dmg_,
  input.total.pyro_dmg_,
  input.total.bloom_dmg_,
  input.total.normal_dmgInc,
  input.total.skill_dmgInc,
  input.total.incHeal_,
]
const every = (path: readonly string[]) => {
  const countOf = countStates(path)!
  const counts = Array.from({ length: 15001 }, (_, i) => `${i}`)
  return counts.filter((state) => countOf(state) !== undefined)
}

describe('buffs with a count as their state', () => {
  const all = members.flatMap((owner) =>
    countedBuffs(owner).map((path) => ({ owner, path }))
  )
  for (const constellation of [0, 6])
    it.each(
      all
    )(`C${constellation} $owner $path: the stats of each count as its own data has them`, ({
      owner,
      path,
    }) => {
      const { database, teamId } = setup(constellation)
      const [sheet] = path
      const arts: Partial<Record<CharacterKey, Data>> = isSet(sheet)
        ? { [owner]: { artSet: { [sheet]: constant(4) } } as Data }
        : {}
      const states = every(path)
      const some = states.filter(
        (_, i) => i % Math.ceil(states.length / 12) === 1
      )
      const counts = new Set([states[0], ...some, states[states.length - 1]])
      const contexts: BuffContext[] = [
        { states: [], excluded: [] },
        ...[...counts].map((value) => ({
          states: [{ owner, path: [...path], value }],
          excluded: [],
        })),
      ]
      const given = [database, teamId, 'F', { arts }] as const
      const each = contextSource(...given)
      const shared = sharedSource(
        ...given,
        undefined,
        new Map(contexts.map((c) => [buffContextKey(c), c]))
      )!
      const seen = new Set<string>()
      for (const context of contexts)
        for (const member of members) {
          const read = (source: typeof each) => {
            const view = source.group(context, 'Furina')!
            const own = view.team[member]!.target.data[0]
            const nodes = view.fold(STATS, own)
            const done = source.finish?.(nodes as never) ?? nodes
            return done.map((node) => {
              expect(node.operation).toBe('const')
              return (node as { value: number }).value
            })
          }
          const [alone, together] = [read(each), read(shared)]
          alone.forEach((value, i) => {
            expect(together[i]).toBeCloseTo(value, 9)
          })
          if (member === owner) seen.add(alone.join())
        }
      // (each count does something: C2's need the constellation)
      const does = path[1] !== 'c2Overstack' || constellation >= 2
      expect(seen.size).toBe(does ? counts.size : 1)
    })
})
