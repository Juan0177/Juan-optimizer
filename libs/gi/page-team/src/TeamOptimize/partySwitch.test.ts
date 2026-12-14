import { SandboxStorage } from '@genshin-optimizer/common/database'
import { attackHitData } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptAttack } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { buffCopies, withBuffLimit, withBuffOff } from './AttackEditor'
import type { TeamBuff } from './buffs'

describe('a party switch in the attack editor', () => {
  const members = ['Xiao', 'Xianyun', 'Pingmo'] as const
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of members)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 10, skill: 10, burst: 10 },
      constellation: 0,
    })
  const teamId = database.teams.new({
    loadoutData: members.map(
      (m) => ({ teamCharId: database.teamChars.new(m) }) as LoadoutDatum
    ),
  })
  const st = (owner: CharacterKey, condition: string) => ({
    owner,
    path: [owner, condition],
    value: 'on',
  })
  const switchOf = (owner: CharacterKey) =>
    ({
      ref: { owner, path: [owner, 'grandAccord'] },
      key: `${owner}.grandAccord`,
      value: 'on',
      name: 'Grand Accord',
      teamBuff: true,
    }) as TeamBuff
  const pingmo = switchOf('Pingmo')
  const xianyun = switchOf('Xianyun')
  const other = {
    ...switchOf('Xiao'),
    ref: { owner: 'Xiao', path: ['Xiao', 'a1HitStack'] },
    key: 'Xiao.a1HitStack',
  } as TeamBuff
  const buffs = [pingmo, xianyun, other]
  // (the KQM tab: Grand Accord on for both who can trigger it)
  const attack: TeamOptAttack = {
    path: ['plunging', 'high'],
    hits: 1,
    hitMode: 'avgHit',
    onField: 'Xiao',
    states: [
      ...members.map((m) => st(m, 'lockEnlightened')),
      st('Pingmo', 'grandAccord'),
      st('Xianyun', 'grandAccord'),
    ],
  }
  const atk_ = (a: TeamOptAttack) =>
    attackHitData(database, teamId, 'F', {
      characterKey: 'Xiao',
      attack: a,
    })!.target.get({ operation: 'read', path: ['total', 'atk_'] } as never)
      .value as number

  it("is every member's copy: any one gives the party Grand Accord", () => {
    expect(buffCopies(pingmo, buffs)).toEqual([pingmo, xianyun])
    expect(buffCopies(xianyun, buffs)).toEqual([xianyun, pingmo])
    expect(buffCopies(other, buffs)).toEqual([other])
  })

  it("is off only with every member's copy off: Xiao loses Pingmo's +30% ATK", () => {
    const on = atk_(attack)
    // (one copy off alone changes nothing)
    expect(atk_(withBuffLimit(attack, pingmo.ref, 0))).toBeCloseTo(on, 9)
    expect(atk_(withBuffOff(attack, pingmo, buffs))).toBeCloseTo(on - 0.3, 9)
    expect(atk_(withBuffOff(attack, xianyun, buffs))).toBeCloseTo(on - 0.3, 9)
  })
})
