// juanlab: find the best teams, Energy Recharge reached against needed
import { localizeDecimal } from '../format'

/**
 * In whole percents; a shortfall with one decimal, rounded so that it always reads as one: the
 * value down, the need up
 */
export function energyFigures(
  { value, minimum }: { value: number; minimum: number },
  locale?: string
): { value: string; needed: string } {
  if (value >= minimum)
    return { value: value.toFixed(0), needed: minimum.toFixed(0) }
  // (the sums' own noise, 180.30000000000001, must not count as more)
  const tenths = (n: number) => Number((n * 10).toFixed(6))
  const show = (n: number) => localizeDecimal((n / 10).toFixed(1), locale)
  return {
    value: show(Math.floor(tenths(value))),
    needed: show(Math.ceil(tenths(minimum))),
  }
}
