import { theme } from '@genshin-optimizer/gi/theme'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { describe, expect, it } from 'vitest'
import { hitColor } from './AttackName'

/** A member's sheet with one Normal Attack node shown as `variant` */
const sheet = (variant: string) =>
  ({
    getDisplay: () => ({ normal: { '0': { info: { variant } } } }),
  }) as unknown as UIData

const palette = theme.palette as unknown as Record<string, { main: string }>

describe('a timeline hit’s colour', () => {
  it('a plain element is the one the rotation played (Paramita’s Normal Attacks: Pyro, not Physical)', () => {
    const hit = { path: ['normal', '0'], tag: 'normal' as const }
    expect(
      hitColor(theme, sheet('physical'), { ...hit, element: 'pyro' })
    ).toBe(palette['pyro'].main)
    expect(
      hitColor(theme, sheet('physical'), { ...hit, element: 'physical' })
    ).toBe(palette['physical'].main)
  })

  it('a reaction’s hue from the sheet stays', () => {
    expect(
      hitColor(theme, sheet('lunarcharged'), {
        path: ['normal', '0'],
        tag: 'normal',
        element: 'electro',
      })
    ).toBe(palette['lunarcharged'].main)
  })
})
