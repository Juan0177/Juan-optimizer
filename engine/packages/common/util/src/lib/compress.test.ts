import {
  compressToB64Gzip,
  compressToB64GzipAsync,
  unzipFromB64Gzip,
} from './compress'

describe('compress', () => {
  it('round-trips JSON with compressToB64GzipAsync and produces deterministic output', async () => {
    const payload = {
      ascii: 'hello world',
      unicode: 'Jayzê · 鍾離 · ⭐',
      items: Array.from({ length: 200 }, (_, i) => ({
        id: `item_${i}`,
        nested: { a: i, b: 'repeat'.repeat(20) },
      })),
    }

    const syncCompressed = compressToB64Gzip(payload)
    const asyncFirst = await compressToB64GzipAsync(payload)
    const asyncSecond = await compressToB64GzipAsync(payload)

    expect(JSON.parse(unzipFromB64Gzip(syncCompressed))).toEqual(payload)
    expect(JSON.parse(unzipFromB64Gzip(asyncFirst))).toEqual(payload)
    expect(asyncSecond).toBe(asyncFirst)
  })
})
