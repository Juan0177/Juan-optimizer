export type Unit = '' | '%' | 's' | '/s'
/**
 * Print out a number in percent with fixed decimal places
 */
export function valueString(
  value: number,
  unit: Unit = '',
  fixed = -1
): string {
  if (!Number.isFinite(value)) {
    if (value > 0) return '\u221E'
    if (value < 0) return '-\u221E'
    return 'NaN'
  }
  if (unit === '%') value *= 100
  if (Number.isInteger(value)) fixed = 0
  else if (fixed === -1) {
    if (unit === '%') fixed = 1
    else
      fixed =
        Math.abs(value) < 10
          ? 3
          : Math.abs(value) < 1000
            ? 2
            : Math.abs(value) < 10000
              ? 1
              : 0
  }
  return `${value.toFixed(fixed)}${unit}`
}
/** A number's text with its thousands apart, as the game has them: 21424.5 is 21,424.5 */
export function thousandsApart(text: string): string {
  return text.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}
/** `valueString` with its thousands apart, for a figure on its own (not in a formula) */
export function figureText(...figure: Parameters<typeof valueString>): string {
  return thousandsApart(valueString(...figure))
}
export function isPercentStat<Key extends string>(key: Key): boolean {
  return key.endsWith('_')
}
export function getUnitStr<Key extends string>(key: Key): Unit {
  if (isPercentStat(key)) return '%'
  return ''
}
