import { SandboxStorage } from '@genshin-optimizer/common/database'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { attackHitData } from '../../teamRotationHits'

/**
 * Accord (7.4 beta): an Enlightened character's Accord needs a Radiant Yang and a Profound Yin
 * character in the party, each Enlightened by their own quest switch. A player report ("Ganyu
 * Accord doesnt work"): Shenhe was in the party without her switch on, so Ganyu had no Accord and
 * her checked Grand Accord switch did nothing, with no word on why.
 */
describe('Accord', () => {
  const members = ['Ganyu', 'Shenhe', 'Bennett'] as const
  const { en, grandAccord_critDMG_ } = characterFormulas.Ganyu
  const team = () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of members) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 10, skill: 10, burst: 10 },
        constellation: 0,
      })
      database.weapons.new({
        key:
          key === 'Ganyu'
            ? 'FavoniusWarbow'
            : key === 'Shenhe'
              ? 'FavoniusLance'
              : 'FavoniusSword',
        level: 90,
        ascension: 6,
        refinement: 5,
        location: key,
        lock: false,
      })
    }
    const teamId = database.teams.new({
      loadoutData: members.map(
        (m) => ({ teamCharId: database.teamChars.new(m) }) as LoadoutDatum
      ),
    })
    return { database, teamId }
  }
  const st = (owner: CharacterKey, condition: string) => ({
    owner,
    path: [owner, condition],
    value: 'on',
  })
  const ganyu = (
    states: ReturnType<typeof st>[],
    ...nodes: NumNode[]
  ): number[] => {
    const { database, teamId } = team()
    const data = attackHitData(database, teamId, 'F', {
      characterKey: 'Ganyu',
      attack: {
        path: ['charged', 'frostflakeBloom'],
        hits: 1,
        hitMode: 'hit',
        states,
      },
    })!.target
    return nodes.map((n) => data.get(n).value as number)
  }

  it('Ganyu Enlightened with Shenhe not Enlightened: no Accord, its hint shows, Grand Accord gives nothing, its switch on or not', () => {
    for (const states of [
      [st('Ganyu', 'lockEnlightened'), st('Ganyu', 'grandAccord')],
      [st('Ganyu', 'lockEnlightened')],
    ])
      expect(
        ganyu(states, en.accord, en.noAccord, grandAccord_critDMG_)
      ).toEqual([0, 1, 0])
  })

  it('with Shenhe Enlightened too: Accord, no hint, and Grand Accord adds 40% CRIT DMG', () => {
    expect(
      ganyu(
        [
          st('Ganyu', 'lockEnlightened'),
          st('Shenhe', 'lockEnlightened'),
          st('Ganyu', 'grandAccord'),
        ],
        en.accord,
        en.noAccord,
        grandAccord_critDMG_
      )
    ).toEqual([1, 0, 0.4])
  })

  it('Ganyu not Enlightened: neither Accord nor its hint', () => {
    expect(
      ganyu([st('Shenhe', 'lockEnlightened')], en.accord, en.noAccord)
    ).toEqual([0, 0])
  })
})
