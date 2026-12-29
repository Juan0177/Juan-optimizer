import { charSplash, charSplashFace } from '@genshin-optimizer/gi/char-cards'
import { allCharacterKeys } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { teamBuildsArt } from './renderTeamBuildsCard'

/** A row's window onto the art, and the splash arts' size */
const WINDOW = { w: 250, h: 300 }
const SPLASH = { naturalWidth: 2048, naturalHeight: 1024 }

describe('the Team builds picture', () => {
  it.each(
    allCharacterKeys.filter((key) => charSplash(key, 'F'))
  )('shows %s’s face in the upper half of the row', (key) => {
    const face = charSplashFace(key, 'F')
    const place = teamBuildsArt(SPLASH, face)
    const [fx, fy] = face ?? [0.5, 0.3]
    expect(place.x + fx * place.w).toBeCloseTo(WINDOW.w / 2)
    const y = (place.y + fy * place.h) / WINDOW.h
    expect(y).toBeGreaterThan(0.28)
    expect(y).toBeLessThan(0.4)
  })
  it('fills the window with the art', () => {
    for (const face of [[0.5, 0.05], [0.5, 0.95], [0.02, 0.3], undefined] as (
      | [number, number]
      | undefined
    )[]) {
      const { x, y, w, h } = teamBuildsArt(SPLASH, face)
      expect(x).toBeLessThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(0)
      expect(x + w).toBeGreaterThanOrEqual(WINDOW.w)
      expect(y + h).toBeGreaterThanOrEqual(WINDOW.h)
    }
  })
})
