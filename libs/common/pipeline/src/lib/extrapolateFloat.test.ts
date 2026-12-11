import { extrapolateFloat, roundMantissa } from './extrapolateFloat'

describe('extrapolateFloat: game-file single floats read back as the numbers they were typed as', () => {
  it.each([
    0.1, 0.466, 1.5, 0.0675, 1446.8535, 2.75, 0.008, 2198.814,
  ])('%f', (typed) => {
    expect(extrapolateFloat(Math.fround(typed))).toBe(typed)
  })

  it('keeps the sign, zero and non-finite values', () => {
    expect(extrapolateFloat(Math.fround(-0.466))).toBe(-0.466)
    expect(extrapolateFloat(0)).toBe(0)
    expect(extrapolateFloat(Number.POSITIVE_INFINITY)).toBe(
      Number.POSITIVE_INFINITY
    )
    expect(extrapolateFloat(Number.NaN)).toBeNaN()
  })

  it('leaves a double that is no single float as it is', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(extrapolateFloat(0.1)).toBe(0.1)
    expect(errors).toHaveBeenCalledOnce()
    errors.mockRestore()
  })

  it('rounds a mantissa to the bits asked for', () => {
    expect(roundMantissa(1 + 2 ** -30, 23)).toBe(1)
    expect(roundMantissa(Math.fround(0.1), 23)).toBe(Math.fround(0.1))
  })
})
