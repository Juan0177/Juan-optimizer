import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { keptRotations } from '../../keptRotations'
import { lastRotation } from '../../lastRotation'
import { parseRotation } from '../../parse'
import type { PlayerSkill } from '../../playerSkill'
import { rotationSamples, simulateRotationSamples } from '../../rotationSamples'
import { rotationTemplates } from '../../templates'

const REPEATS = 4

/** A template's team played as a steady rotation search plays it, kept as asked */
const play = (
  members: CharacterKey[],
  text: string,
  keep: 'play' | 'last2',
  more: {
    opener?: string
    auraTimeline?: boolean
    playerSkill?: PlayerSkill
  } = {}
) => {
  const names = members.map((characterKey) => ({
    characterKey,
    name: characterKey,
  }))
  const rotation = parseRotation(text, names)
  if (more.opener) rotation.opener = parseRotation(more.opener, names).steps
  return simulateRotationSamples(
    {
      rotation,
      members,
      elements: Object.fromEntries(
        members.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations: {},
      repeats: REPEATS,
      keep,
      auraTimeline: more.auraTimeline,
      playerSkill: more.playerSkill,
    },
    // (a few samples are enough to cut each one as a sampled play is cut)
    rotationSamples(members, undefined, 3)
  )
}

describe('a whole play cut to its last two rotations', () => {
  it.each(
    rotationTemplates.map((t) => [t.id, t] as const)
  )('is the play that kept only those: %s', (_, template) => {
    const whole = play(template.members, template.text, 'play')
    expect(keptRotations(whole, REPEATS - 2)).toEqual(
      play(template.members, template.text, 'last2')
    )
  })

  it.each(
    rotationTemplates.filter((t) => t.opener).map((t) => [t.id, t] as const)
  )('with its opener before the loops: %s', (_, template) => {
    const more = { opener: template.opener }
    expect(
      keptRotations(
        play(template.members, template.text, 'play', more),
        REPEATS - 2
      )
    ).toEqual(play(template.members, template.text, 'last2', more))
  })

  it('with the enemy’s auras over time', () => {
    const [template] = rotationTemplates
    const more = { auraTimeline: true }
    const whole = play(template.members, template.text, 'play', more)
    expect(whole.auras?.length).toBeGreaterThan(1)
    expect(keptRotations(whole, REPEATS - 2)).toEqual(
      play(template.members, template.text, 'last2', more)
    )
  })

  it('with what a hit of the rotation before set off', () => {
    // (Mizuki's Revelation attack, which that one's last hit sets off: it lands in the next)
    const members: CharacterKey[] = [
      'YumemizukiMizuki',
      'Anastasya',
      'Odette',
      'Vodyanitsa',
    ]
    const text =
      'Vodyanitsa E -> Anastasya E -> Odette E E -> YumemizukiMizuki N1 E W6.1 N1 D'
    const whole = play(members, text, 'play')
    const start = whole.rotationStarts![REPEATS - 2]
    expect(
      whole.hits.filter((h) => h.t >= start && (h.follows ?? h.t) < start)
    ).not.toEqual([])
    expect(keptRotations(whole, REPEATS - 2)).toEqual(
      play(members, text, 'last2')
    )
  })

  it('with what a player left out in them', () => {
    const { members, text } = rotationTemplates.find((t) =>
      t.id.startsWith('HuTao')
    )!
    const more = { playerSkill: 'casual' } as const
    const whole = play(members, text, 'play', more)
    const rotations = (sim: typeof whole) => sim.leftOut?.map((o) => o.rotation)
    expect(rotations(whole)).toEqual([0, 0, 1, 1, 2, 2, 3, 3])
    const cut = keptRotations(whole, REPEATS - 2)
    expect(cut).toEqual(play(members, text, 'last2', more))
    expect(rotations(cut)).toEqual([2, 2, 3, 3])
    expect(rotations(lastRotation(cut))).toEqual([3, 3])
    // (one that begins by waiting for a cooldown is shown from its first action to the next one's)
    const alone = play(['HuTao'], 'HuTao E 8[N2 CA J] N1 Q', 'play', more)
    expect(rotations(alone)).toEqual([0, 1, 2])
    expect(rotations(lastRotation(alone))).toEqual([2])
  })

  it('leaves out the warnings of actions that failed in the rotations before', () => {
    // (Mavuika's Burst before her Fighting Spirit is full: it fails in the 2nd and the 4th)
    const members: CharacterKey[] = ['Mavuika', 'Bennett']
    const text = 'Mavuika Q E N4 CA -> Bennett E Q'
    const whole = play(members, text, 'play')
    expect(whole.failedAt?.map((f) => f.rotation)).toEqual([1, 3])
    const cut = keptRotations(whole, REPEATS - 2)
    expect(cut).toEqual(play(members, text, 'last2'))
    expect(cut.warnings).toEqual([whole.warnings[1]])
  })

  it('is refused for a play that was not kept whole', () => {
    const [template] = rotationTemplates
    expect(() =>
      keptRotations(play(template.members, template.text, 'last2'), 1)
    ).toThrow()
  })
})
