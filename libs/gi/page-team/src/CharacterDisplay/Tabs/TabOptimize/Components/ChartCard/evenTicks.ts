/** Round values, about `count` of them, for an axis from `min` to `max` */
export function evenTicks(min: number, max: number, count: number): number[] {
  const rough = (max - min) / count
  if (!(rough > 0) || !Number.isFinite(rough)) return [min]
  const unit = 10 ** Math.floor(Math.log10(rough))
  const step =
    unit * ([1, 2, 2.5, 5].find((n) => n * unit >= rough * (1 - 1e-9)) ?? 10)
  const first = Math.ceil(min / step - 1e-9)
  const last = Math.floor(max / step + 1e-9)
  return Array.from({ length: last - first + 1 }, (_, i) =>
    Number(((first + i) * step).toPrecision(12))
  )
}
