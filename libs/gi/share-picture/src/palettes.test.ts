import { GAME_ELEMENT } from './elements'
import { mix, SHARE_COLOR_IDS, sharePalette } from './palettes'

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}
const HUES = Object.values(GAME_ELEMENT)

describe.each(SHARE_COLOR_IDS)('the %s colors', (id) => {
  it('can be read on every ground a picture has', () => {
    for (const hue of HUES) {
      const p = sharePalette(id, hue)
      const cells = HUES.map((member) => mix(member, p.panel, p.tints[1]))
      for (const ground of [p.page, p.panel, p.head, ...cells]) {
        expect(contrast(p.text, ground)).toBeGreaterThan(7)
        expect(contrast(p.muted, ground)).toBeGreaterThan(3.6)
      }
    }
  })

  it('tells a card from the ground, and a bar from its card', () => {
    for (const hue of HUES) {
      const p = sharePalette(id, hue)
      expect(contrast(p.panel, p.page)).toBeGreaterThan(1.07)
      expect(contrast(p.line, p.panel)).toBeGreaterThan(1.3)
      expect(contrast(p.accent, p.panel)).toBeGreaterThan(3)
    }
  })
})
