import { figureText, thousandsApart, valueString } from './numDisplay'

describe('figureText', () => {
  it('sets the thousands apart and leaves the decimals', () => {
    expect(figureText(21424)).toBe('21,424')
    expect(figureText(-1234567)).toBe('-1,234,567')
    expect(figureText(4038.72)).toBe('4,038.7')
    expect(figureText(1234.5678, '', 3)).toBe('1,234.568')
    expect(figureText(0.1234)).toBe('0.123')
    expect(figureText(999.99)).toBe('999.99')
    expect(figureText(0.466, '%')).toBe('46.6%')
    expect(figureText(12.5, '%')).toBe('1,250%')
    expect(figureText(Number.POSITIVE_INFINITY)).toBe('∞')
  })

  it('is for figures only: a formula keeps its plain numbers', () => {
    expect(valueString(21424)).toBe('21424')
    expect(thousandsApart('4780')).toBe('4,780')
  })
})
