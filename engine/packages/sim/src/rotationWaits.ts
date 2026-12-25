import type { SimulationResult } from './simulationTypes'

export interface RotationWait {
  /** What waited: `<member> <action>`, or `swap <member>` */
  label: string
  seconds: number
  /** For Stamina, more than for its cooldown */
  stamina?: true
}

/** What each of the `rotations` a play counts waits for, the longest first */
export function rotationWaits(
  {
    stalls = {},
    stallSpans = [],
  }: Pick<SimulationResult, 'stalls' | 'stallSpans'>,
  rotations: number
): RotationWait[] {
  const forStamina = new Map<string, number>()
  for (const { label, frames, stamina } of stallSpans)
    forStamina.set(
      label,
      (forStamina.get(label) ?? 0) + (stamina ? frames : -frames)
    )
  return Object.entries(stalls)
    .map(([label, frames]) => ({
      label,
      seconds: frames / 60 / rotations,
      ...((forStamina.get(label) ?? 0) > 0 && { stamina: true as const }),
    }))
    .sort((a, b) => b.seconds - a.seconds)
}
