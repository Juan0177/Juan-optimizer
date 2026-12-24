/** A target's or stat's value as the found builds and their graph show it */
export const targetText = (value: number, unit: string | undefined) =>
  unit === '%'
    ? `${(value * 100).toFixed(1)}%`
    : value.toLocaleString('en-US', {
        maximumFractionDigits: Math.abs(value) < 1000 ? 1 : 0,
      })
