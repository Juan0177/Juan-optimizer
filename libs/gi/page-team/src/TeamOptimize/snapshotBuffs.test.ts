import { SandboxStorage } from '@genshin-optimizer/common/database'
import { attackHitData } from '@genshin-optimizer/engine/team'
import type { LoadoutDatum, TeamOptAttack } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { withBuffLimit, withBuffOff, withSnapshotsBuff } from './AttackEditor'
import type { TeamBuff } from './buffs'

describe("a buff in the stats an attack took earlier (Oz's at his summon)", () => {
  const members = ['Fischl', 'HuTao'] as const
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
  const flutterBy = {
    ref: { owner: 'HuTao', path: ['HuTao', 'FlutterBy'] },
    key: 'HuTao.FlutterBy',
    value: 'on',
    name: 'Flutter By',
    teamBuff: true,
  } as TeamBuff
  const ozHit = (value: string): TeamOptAttack => ({
    path: ['skill', 'ozDmg'],
    hits: 1,
    hitMode: 'avgHit',
    onField: 'HuTao',
    // (gone when the hit lands, up at his summon)
    limits: [{ owner: 'HuTao', path: ['HuTao', 'FlutterBy'], hits: 0 }],
    statSnapshots: [
      {
        stat: 'critRate_',
        path: ['total', 'critRate_'],
        onField: 'Fischl',
        states: [{ owner: 'HuTao', path: ['HuTao', 'FlutterBy'], value }],
      },
    ],
  })
  const critRate_ = (a: TeamOptAttack) =>
    attackHitData(database, teamId, 'F', {
      characterKey: 'Fischl',
      attack: a,
    })!.target.get({ operation: 'read', path: ['total', 'critRate_'] } as never)
      .value as number

  it('counts through the snapshot: off when the hit lands changes nothing', () => {
    const held = critRate_(ozHit('on'))
    expect(held - critRate_(ozHit(''))).toBeCloseTo(0.12, 9)
    expect(critRate_(withBuffLimit(ozHit('on'), flutterBy.ref, 0))).toBeCloseTo(
      held,
      9
    )
  })

  it('is turned off and on in the snapshot too', () => {
    const held = critRate_(ozHit('on'))
    const without = critRate_(ozHit(''))
    expect(critRate_(withBuffOff(ozHit('on'), flutterBy, []))).toBeCloseTo(
      without,
      9
    )
    expect(
      critRate_(withSnapshotsBuff(ozHit(''), flutterBy, true))
    ).toBeCloseTo(held, 9)
    expect(
      withSnapshotsBuff(ozHit('on'), flutterBy, 'on').statSnapshots?.[0].states
    ).toEqual([{ owner: 'HuTao', path: ['HuTao', 'FlutterBy'], value: 'on' }])
  })
})
