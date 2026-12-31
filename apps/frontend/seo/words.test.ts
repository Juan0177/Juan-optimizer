import { constellationsText, rotationUse } from './words'

describe('where another rotation does more', () => {
  it.each([
    [[6], 'C6'],
    [[2, 6], 'C2 and C6'],
    [[1, 2], 'C1 and C2'],
    [[0, 1, 2, 3, 6], 'C0 to C3 and C6'],
    [[0, 2, 3, 4, 6], 'C0, C2 to C4 and C6'],
  ])('is at %j: "%s"', (constellations, text) => {
    expect(constellationsText(constellations)).toBe(text)
  })

  it('says on which weapon', () => {
    const homa = { name: 'Staff of Homa' }
    expect(rotationUse({ rotation: '', free: [2, 3, 4] })).toBe('at C2 to C4')
    expect(rotationUse({ rotation: '', withWeapon: [0] }, homa)).toBe(
      'with Staff of Homa at C0'
    )
    expect(
      rotationUse({ rotation: '', free: [6], withWeapon: [6] }, homa)
    ).toBe('at C6, with or without Staff of Homa')
    expect(
      rotationUse({ rotation: '', free: [6], withWeapon: [0, 6] }, homa)
    ).toBe('at C6, with Staff of Homa at C0 and C6')
  })
})
