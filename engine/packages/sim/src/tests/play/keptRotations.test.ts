import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { keptRotations } from '../../keptRotations'
import { parseRotation } from '../../parse'
import { rotationSamples, simulateRotationSamples } from '../../rotationSamples'
import { rotationTemplates } from '../../templates'

const REPEATS = 4

/** A template's team played as a steady rotation search plays it, kept as asked */
const play = (
  members: CharacterKey[],
  text: string,
  keep: 'play' | 'last2',
  more: { opener?: string; auraTimeline?: boolean } = {}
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
