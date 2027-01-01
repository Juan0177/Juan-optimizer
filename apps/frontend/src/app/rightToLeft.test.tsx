import {
  LeftToRight,
  loadRightToLeft,
  PageDirection,
} from '@genshin-optimizer/common/ui'
import { i18n, layRightToLeft } from '@genshin-optimizer/gi/i18n'
import { theme } from '@genshin-optimizer/gi/theme'
import { Box } from '@mui/material'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

const MARK = '\u200f'

describe('a text of a right-to-left language', () => {
  it('begins on the right also with a Latin name', () => {
    expect(layRightToLeft('Xiangling: أضف سلاحًا')).toBe(
      `${MARK}Xiangling: أضف سلاحًا`
    )
    expect(layRightToLeft('أضف Xiangling')).toBe('أضف Xiangling')
  })
  it('has its arrows point to what comes next, but those between Latin words', () => {
    expect(layRightToLeft('الفريق → الاستيراد')).toBe('الفريق ← الاستيراد')
    expect(layRightToLeft('المدة 20 → 18')).toBe('المدة 20 ← 18')
    expect(layRightToLeft('التبديل N1 → C2')).toBe('التبديل N1 → C2')
  })
  it('keeps a number’s sign with it', () => {
    expect(layRightToLeft('الهجوم +20%')).toBe('الهجوم \u2066+20%\u2069')
  })
  it('keeps a number with the word it counts, not with the Latin name before it', () => {
    expect(layRightToLeft('مدة Sandrone 21 ثانية')).toBe(
      `مدة Sandrone ${MARK}21 ثانية`
    )
    expect(layRightToLeft('ضرر Sandrone C2')).toBe('ضرر Sandrone C2')
  })
  it('leaves English as it is', () => {
    expect(layRightToLeft('ATK +20% → DEF')).toBe('ATK +20% → DEF')
  })
  it('is laid out by `t`, in that language only', () => {
    const text = '{{name}}: ضرر'
    for (const lng of ['ar', 'de'])
      i18n.addResourceBundle(lng, 'laid', { text })
    const said = (lng: string) =>
      i18n.t('text', { lng, ns: 'laid', name: 'Odette' })
    expect(said('ar')).toBe(`${MARK}Odette: ضرر`)
    expect(said('de')).toBe('Odette: ضرر')
  })
})

describe('the styles of a right-to-left page', () => {
  beforeAll(loadRightToLeft)
  afterEach(cleanup)
  const styled = (isRightToLeft: boolean) => {
    const box = (id: string) => (
      <Box data-testid={id} sx={{ marginLeft: '3px', letterSpacing: '2px' }} />
    )
    render(
      <PageDirection theme={theme} isRightToLeft={isRightToLeft}>
        {box('page')}
        <LeftToRight>{box('time')}</LeftToRight>
      </PageDirection>
    )
    return ['page', 'time'].map((id) => {
      const element = screen.getByTestId(id)
      const { marginLeft, marginRight, letterSpacing } =
        getComputedStyle(element)
      const dir = element.closest('[dir]')?.getAttribute('dir')
      return { marginLeft, marginRight, letterSpacing, dir }
    })
  }
  it('are mirrored, but for what runs from left to right', () => {
    expect(styled(true)).toMatchObject([
      { marginLeft: '', marginRight: '3px', letterSpacing: 'normal' },
      { marginLeft: '3px', marginRight: '', letterSpacing: '2px', dir: 'ltr' },
    ])
  })
  it('are as written on every other page, with nothing around the parts', () => {
    const own = { marginLeft: '3px', marginRight: '', letterSpacing: '2px' }
    expect(styled(false)).toMatchObject([own, own])
    expect(document.querySelector('div[dir]')).toBe(null)
  })
})
