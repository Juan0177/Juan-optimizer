import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { rotationSpans } from '../../rotationSpans'

const team = (entries: [CharacterKey, string][]) =>
  entries.map(([characterKey, name]) => ({ characterKey, name }))

describe('rotation text warnings', () => {
  it('names the member as written, not its first word', () => {
    const parsed = parseRotation('Hu Tao E FOO', team([['HuTao', 'Hu Tao']]))
    expect(parsed.warnings).toEqual([
      'Hu Tao: "FOO" is not an action (skipped)',
    ])
  })

  it('says once which names are not in the team', () => {
    const parsed = parseRotation(
      'Columbina E Q -> Ineffa E Q -> Bennett E -> Columbina',
      team([['Bennett', 'Bennett']])
    )
    expect(parsed.steps.map((s) => s.characterKey)).toEqual(['Bennett'])
    expect(parsed.warnings).toEqual([
      '"Columbina", "Ineffa": no team member with that name (3 steps skipped)',
    ])
  })

  it('tells what is left out of play from what is only read otherwise', () => {
    const members = team([
      ['Bennett', 'Bennett'],
      ['Xiangling', 'Xiangling'],
    ])
    const { warnings, skipped } = parseRotation(
      'Bennett E Z W999 -> Furina E -> {Xiangling Q? E | Columbina E}',
      members
    )
    expect(skipped).toEqual([
      '"Furina": no team member with that name (step skipped)',
      '"Columbina": no team member with that name (step skipped)',
      'Bennett: "Z" is not an action (skipped)',
    ])
    expect(warnings.filter((w) => !skipped!.includes(w))).toEqual([
      expect.stringContaining('at most 60 s'),
    ])
    expect(parseRotation('Bennett E W999', members)).not.toHaveProperty(
      'skipped'
    )
  })

  it('reads full-width commas and semicolons as step breaks', () => {
    const members = team([
      ['Bennett', 'Bennett'],
      ['Xiangling', 'Xiangling'],
    ])
    const parsed = parseRotation('Bennett E Q，Xiangling Q；Bennett E', members)
    expect(parsed.warnings).toEqual([])
    expect(parsed.steps.map((s) => s.characterKey)).toEqual([
      'Bennett',
      'Xiangling',
      'Bennett',
    ])
    expect(
      rotationSpans('Bennett E，Xiangling Q', members).filter(
        (s) => s.kind === 'separator'
      )
    ).toHaveLength(1)
  })
})
