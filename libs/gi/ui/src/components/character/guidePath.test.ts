import { guidePath } from './guidePath'

describe("a character's guide", () => {
  it.each([
    ['Furina', 'furina/'],
    ['HuTao', 'hu-tao/'],
    ['SangonomiyaKokomi', 'sangonomiya-kokomi/'],
    ['TravelerAnemo', 'anemo-traveler/'],
    ['Anastasya', 'tsaritsa/'],
  ] as const)('%s', (key, path) => {
    expect(guidePath(key)).toBe(path)
  })
})
