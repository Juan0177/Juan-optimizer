/**
 * Every hit's export with a real team's data: the stats a hit takes (percentages as percentages, the
 * enemy's multipliers), and its timed buffs by their sheets' names
 */
import { rotationAttacks, type SimHit } from '@genshin-optimizer/engine/sim'
import { attackHitData, simulateWritten } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { hitRows } from '@genshin-optimizer/gi/team-play'
import { getTeamDataCalc } from '@genshin-optimizer/gi/ui'
import { describe, expect, it } from 'vitest'
import { readHitStats, sourceText, timedBuffName } from './HitsExport'
import { replayTeam, withMemoryLocalStorage } from './tests/replayTeam'

withMemoryLocalStorage()

const members: CharacterKey[] = ['Bennett', 'Xiangling']
const text = 'Bennett E Q -> Xiangling Q E N3 -> Bennett'

function play() {
  const { database, teamId, members: teamMembers } = replayTeam(members, text)
  database.weapons.new({
    key: 'TheCatch',
    level: 90,
    ascension: 6,
    refinement: 5,
    location: 'Xiangling',
    lock: false,
  })
  database.weapons.new({
    key: 'SapwoodBlade',
    level: 90,
    ascension: 6,
    refinement: 5,
    location: 'Bennett',
    lock: false,
  })
  const result = simulateWritten({
    text,
    opener: '',
    timing: { edits: {} },
    frameData: {},
    team: {
      members,
      constellations: {},
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      gear: {},
    },
    names: members.map((characterKey) => ({
      characterKey,
      name: characterKey,
    })),
    members: teamMembers,
    database: database as never,
    teamId,
    gender: 'F',
    openerWarning: (w) => w,
  })!
  const hitAttacks = new Map<
    SimHit,
    { characterKey: CharacterKey; index: number }
  >()
  const attacks = rotationAttacks(
    { ...result.sim, samples: undefined },
    result.own,
    [],
    hitAttacks
  )
  const attackOf = (hit: SimHit) => {
    const at = hitAttacks.get(hit)
    const attack = at && attacks[at.characterKey]?.[at.index]
    return at && attack ? { ...at, attack } : undefined
  }
  // (the page's own team data: what the timeline names buffs with)
  const teamData = getTeamDataCalc(database, teamId, 'F', '')
  return { database, teamId, sim: result.sim, attackOf, teamData }
}

describe('every hit’s export, with a real team', () => {
  it('gives a hit’s stats as the damage takes them: percentages in percent, the enemy’s multipliers', () => {
    const { database, teamId, sim, attackOf } = play()
    const guoba = sim.hits.find(
      (h) => h.characterKey === 'Xiangling' && h.tag === 'skill'
    )!
    const found = attackOf(guoba)!
    const data = attackHitData(database, teamId, 'F', {
      attack: found.attack,
      characterKey: 'Xiangling',
      onField: 'Bennett',
    })!
    const stats = readHitStats(data.target, guoba)
    // (Lv. 90 Xiangling, no weapon or artifacts: base CRIT, her ascension's Elemental Mastery)
    expect(stats.critRate).toBeCloseTo(5, 5)
    expect(stats.critDmg).toBeCloseTo(50, 5)
    // (The Catch's Energy Recharge at Lv. 90: 45.9%)
    expect(stats.er).toBeCloseTo(145.9, 1)
    expect(stats.em).toBeCloseTo(96, 0)
    // (10% RES; Lv. 90 against a Lv. 100 enemy's DEF: 190 / 390)
    expect(stats.resMulti).toBeCloseTo(0.9, 5)
    expect(stats.defMulti).toBeCloseTo(190 / 390, 3)
    expect(stats.dmgTaken).toBeCloseTo(1, 5)
    // (her base ATK and The Catch's, 225 + 510, and Bennett's field: his base ATK's share)
    expect(stats.atk).toBeGreaterThan(735)
    // (The Catch's Burst DMG Bonus is not for a Skill hit, nor its CRIT Rate)
    expect(stats.dmgBonus).toBeCloseTo(0, 5)
  })

  it('gives a hit without and with a CRIT, at its CRIT DMG, around the expected damage', () => {
    const { database, teamId, sim, attackOf } = play()
    const guoba = sim.hits.find(
      (h) => h.characterKey === 'Xiangling' && h.tag === 'skill'
    )!
    const found = attackOf(guoba)!
    const data = attackHitData(database, teamId, 'F', {
      attack: found.attack,
      characterKey: 'Xiangling',
      onField: 'Bennett',
      rolls: true,
    })!
    const { normal, crit } = data.rolls!
    // (her base CRIT: 5% Rate, 50% DMG)
    expect(normal).toBeGreaterThan(0)
    expect(crit / normal).toBeCloseTo(1.5, 5)
    expect(data.hit!.value).toBeCloseTo(normal * (1 + 0.05 * 0.5), 3)
  })

  it('names the timed buffs a hit takes by their sheets, with whose they are', () => {
    const { sim, attackOf, teamData } = play()
    const rows = hitRows({
      sim,
      name: (ck) => ck,
      buffsOf: (hit) =>
        (attackOf(hit)?.attack.states ?? []).flatMap(
          (s) =>
            timedBuffName(
              s,
              teamData,
              (ck) => ck,
              ((_: string, d: string) => d) as never,
              (key) => key
            ) ?? []
        ),
    })
    // (Xiangling's hits after Bennett's Burst are in its field)
    const inField = rows.filter(
      (r) =>
        r.member === 'Xiangling' &&
        r.buffs.some((b) => b.startsWith('Bennett: '))
    )
    expect(inField.length).toBeGreaterThan(0)
    // (the simulation's own switches are no buffs: never listed)
    for (const r of rows)
      for (const b of r.buffs)
        expect(b).not.toMatch(/\btimeline\b|fieldRecipient/)
  })
})

describe("where a teammate's term comes from, in the hit download", () => {
  const tr = (key: string) => `[${key}]`
  it('names a member, a weapon, a set, or the party', () => {
    expect(sourceText('Bennett', tr)).toBe(' ([charNames_gen:Bennett])')
    expect(sourceText('TheCatch', tr)).toBe(' ([weaponNames_gen:TheCatch])')
    expect(sourceText('NoblesseOblige', tr)).toBe(
      ' ([artifactNames_gen:NoblesseOblige])'
    )
    expect(sourceText('resonance', tr)).toBe(' (Elemental Resonance)')
    expect(sourceText('reaction', tr)).toBe(' (Reaction)')
    expect(sourceText(undefined, tr)).toBe('')
  })
})
