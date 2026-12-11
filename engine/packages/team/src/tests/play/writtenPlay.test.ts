import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { writtenKqmReplay } from '../../kqmReplay'
import { simulateWritten, simulateWrittenWithPlay } from '../../writtenRotation'
import {
  data,
  expectOnePlayMatchesTwo,
  FAST_PLAY_CASES,
  needsOwnSamples,
  playArgs,
  playedOnce,
} from './writtenPlayCompare'

describe('a written rotation played once for its damage and its energy', () => {
  it('is checked here on kits that need their own samples and kits that do not', () => {
    const kinds = new Set(FAST_PLAY_CASES.map(([, , t]) => needsOwnSamples(t)))
    expect([...kinds].sort()).toEqual([false, true])
  })

  it.each(
    FAST_PLAY_CASES
  )('plays and counts as two plays did: %s (%s)', (_, how, template) =>
    expectOnePlayMatchesTwo(how, template))

  it('plays twice when a Sacrificial weapon resets Skills the energy’s play leaves out', () => {
    const members: CharacterKey[] = ['Xingqiu', 'Bennett', 'Xiangling']
    const text = 'Xingqiu E Q -> Bennett E Q -> Xiangling Q E N3'
    const gear = { Xingqiu: { weapon: 'SacrificialSword', refinement: 5 } }
    const args = playArgs(members, text, 'kqm', gear)
    expect(simulateWrittenWithPlay(args).play).toBeUndefined()
    // (played without the resets, as the energy is: once)
    const unreset = { ...args, sacrificial: false, timelineOnly: true }
    const once = playedOnce(unreset)
    expect(once.play).toBeDefined()
    expect(data(once.played)).toEqual(data(simulateWritten(unreset)))
  })

  it('drops stale ex-member attack keys carried in teamOpt.attacks', () => {
    const members: CharacterKey[] = ['Xingqiu', 'Bennett', 'Xiangling']
    const text = 'Xingqiu E Q -> Bennett E Q -> Xiangling Q E N3'
    const args = playArgs(members, text, 'kqm')
    const teamOpt = {
      ...initTeamOpt(),
      attacks: {
        Faruzan: [
          { path: ['normal', '0'], hits: 1, hitMode: 'avgHit' as const },
        ],
      },
    }
    const replay = writtenKqmReplay({
      database: args.database,
      teamId: args.teamId,
      members: args.members,
      gender: args.gender,
      names: args.names,
      teamOpt,
      text: args.text,
      opener: args.opener,
      timing: args.timing,
      frameData: args.frameData,
    })!
    const played = replay({
      constellations: {},
      gear: {},
      overrides: { ownBuild: false },
    })
    expect(played.attacks.Faruzan).toBeUndefined()
    expect(Object.keys(played.attacks).sort()).toEqual([...members].sort())
  })
})
