import { createContext, useEffect, useMemo, useState } from 'react'

export type SnowIntensity = 'light' | 'medium' | 'heavy'
export const snowIntensities: readonly SnowIntensity[] = [
  'light',
  'medium',
  'heavy',
]

export type SnowContextObj = {
  snow: boolean
  setSnow: (s: boolean) => void
  intensity: SnowIntensity
  setIntensity: (intensity: SnowIntensity) => void
}

export const SnowContext = createContext({
  snow: false,
  setSnow: () => {},
  intensity: 'medium',
  setIntensity: () => {},
} as SnowContextObj)

const lsKey = 'snow_effect_enabled'
const intensityKey = 'snow_intensity'

const storedIntensity = (): SnowIntensity => {
  const stored = localStorage.getItem(intensityKey)
  return snowIntensities.includes(stored as SnowIntensity)
    ? (stored as SnowIntensity)
    : 'medium'
}

export function useSnow(): SnowContextObj {
  const [snow, setSnow] = useState(localStorage.getItem(lsKey) === 'on')
  const [intensity, setIntensity] = useState(storedIntensity)
  useEffect(() => {
    if (snow) localStorage.setItem(lsKey, 'on')
    else localStorage.removeItem(lsKey)
  }, [snow])
  useEffect(() => {
    if (intensity === 'medium') localStorage.removeItem(intensityKey)
    else localStorage.setItem(intensityKey, intensity)
  }, [intensity])
  return useMemo(
    () => ({ snow, setSnow, intensity, setIntensity }),
    [snow, intensity]
  )
}
