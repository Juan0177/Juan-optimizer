/**
 * What a play asked of the gear worn (`WornGear.answers`) is all it took from it: with other gear
 * that answers the same, the rotation plays the same, hit by hit and buff by buff. One play then
 * serves every weapon and set of that kind; the others get a play of their own.
 */
import type {
  SimGear,
  SimHit,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import {
  parseRotation,
  playsAs,
  simulateRotation,
  WornGear,
} from '@genshin-optimizer/engine/sim'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kqmWeapons } from '../kqmWeapons'
import type { PlayedTeam } from './playedTeams'
import { CANDIDATES } from './playedTeams'

type Gear = Partial<Record<CharacterKey, SimGear>>

/** Those that change the play itself for some members: cooldowns, speed, heals, counted hits */
const CHANGING: ArtifactSetKey[] = [
  'ThunderingFury',
  'ArchaicPetra',
  'OceanHuedClam',
  'FragmentOfHarmonicWhimsy',
  'SongOfDaysPast',
  'EchoesOfAnOffering',
]
const SETS = [...CANDIDATES, ...CHANGING]

/** A play as anyone sees it, whoever wears what: an extra hit is real for its wearer only */
function played({ buffWindows, frames, hits, swaps, tried }: SimulationResult) {
  const hit = (h: SimHit) =>
    [h.t, h.characterKey, h.path.join('.'), h.tag, h.element, h.weight].join()
  return {
    frames,
    swaps: swaps?.map((s) => s.start),
    hits: [...hits, ...(tried ?? [])].map(hit).sort(),
    buffs: buffWindows
      .filter((w) => w.end > w.start)
      .map((w) =>
        [w.owner, w.recipient, w.path.join('.'), w.value, w.start, w.end].join()
      )
      .sort(),
  }
}

export function gearAnswersSuite(list: PlayedTeam[]) {
  describe('what a play asks of the gear worn', () => {
    const changing = new Set<string>()
    it.each(list)('$name: other gear with the same answers plays the same', ({
      members,
      text,
      cons,
    }) => {
      const weapons = Object.fromEntries(
        members.map((ck) => [
          ck,
          kqmWeapons(ck, undefined, { all: true }).filter(
            ({ key }, i) => i % 6 === 0 || key.startsWith('Sacrificial')
          ),
        ])
      )
      const rotation = parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      )
      const play = (gear: Gear) => {
        const worn = WornGear.of(gear)
        const sim = simulateRotation({
          rotation,
          members,
          constellations: cons ?? {},
          elements: Object.fromEntries(
            members.map((m) => [m, getCharEle(m)])
          ) as never,
          gear: worn,
          keep: 'all',
        })
        return { answers: worn.answers, played: played(sim) }
      }
      const base = Object.fromEntries(
        members.map((ck, i): [CharacterKey, SimGear] => [
          ck,
          {
            weapon: weapons[ck][0].key,
            refinement: weapons[ck][0].refinement,
            sets: { [CANDIDATES[i]]: 4 },
            candidates: {
              sets: SETS,
              weapons: weapons[ck].map((w) => w.key),
              refinements: Object.fromEntries(
                weapons[ck].map((w) => [w.key, w.refinement])
              ),
              hits: true,
            },
          },
        ])
      )
      const now = play(base)
      let same = 0
      let others = 0
      for (const ck of members)
        for (const other of [
          ...SETS.map((set) => ({ sets: { [set]: 4 } })),
          ...weapons[ck].map(({ key, refinement }) => ({
            weapon: key,
            refinement,
          })),
        ]) {
          const gear = { ...base, [ck]: { ...base[ck], ...other } }
          if (!playsAs(now.answers, gear)) {
            others++
            for (const item of Object.keys({ ...gear[ck]!.sets }))
              changing.add(item)
            changing.add(gear[ck]!.weapon!)
            continue
          }
          same++
          expect(play(gear).played, `${ck} ${JSON.stringify(other)}`).toEqual(
            now.played
          )
        }
      expect(same).toBeGreaterThan(others)
    })

    it('asks about a Sacrificial weapon where its resets change the play', () => {
      expect(
        [...changing].filter((item) => item.startsWith('Sacrificial'))
      ).not.toEqual([])
    })
  })
}
