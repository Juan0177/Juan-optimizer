import { SnowContext, type SnowIntensity } from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'
import { useContext, useMemo } from 'react'

/**
 * The snowfall (Settings → Let it snow): three layers of flakes (far, middle, near), each one
 * repeating tile of flakes that slides down by exactly one tile and loops, swaying a little. Three
 * layers moved by CSS transforms, so the compositor runs them: no work on the page's thread, no
 * matter how many flakes. It never takes a click, and dialogs and menus stay above it.
 */
export default function Snow() {
  const { snow, intensity } = useContext(SnowContext)
  const layers = useMemo(
    () =>
      snow
        ? LAYERS.slice(0, intensity === 'light' ? 2 : 3).map((layer) =>
            tileOf(layer, DENSITY[intensity])
          )
        : [],
    [snow, intensity]
  )
  if (!snow) return null
  return (
    <Box
      aria-hidden
      sx={{
        position: 'fixed',
        inset: 0,
        // (above the page and its bar, under drawers, dialogs and menus)
        zIndex: 1150,
        overflow: 'hidden',
        pointerEvents: 'none',
        '@media (prefers-reduced-motion: reduce)': { display: 'none' },
      }}
    >
      {layers.map(({ tile, url, fall, sway, swayTime, opacity }) => (
        <Box
          key={tile}
          sx={{
            position: 'absolute',
            inset: 0,
            // (plain values in the keyframes, one set per layer: the compositor can run them)
            [`@keyframes snowSway${tile}`]: {
              from: { transform: `translate3d(${-sway}px, 0, 0)` },
              to: { transform: `translate3d(${sway}px, 0, 0)` },
            },
            animation: `snowSway${tile} ${swayTime}s ease-in-out infinite alternate`,
            willChange: 'transform',
          }}
        >
          <Box
            sx={{
              position: 'absolute',
              left: -40,
              right: -40,
              top: -tile,
              bottom: 0,
              opacity,
              backgroundImage: url,
              backgroundSize: `${tile}px ${tile}px`,
              [`@keyframes snowFall${tile}`]: {
                from: { transform: 'translate3d(0, 0, 0)' },
                to: { transform: `translate3d(0, ${tile}px, 0)` },
              },
              animation: `snowFall${tile} ${fall}s linear infinite`,
              willChange: 'transform',
            }}
          />
        </Box>
      ))}
    </Box>
  )
}

/** Far to near: smaller, dimmer and slower far away */
const LAYERS = [
  {
    tile: 260,
    count: 26,
    size: [0.8, 1.4],
    fall: 34,
    sway: 6,
    swayTime: 7,
    opacity: 0.45,
    seed: 11,
  },
  {
    tile: 340,
    count: 18,
    size: [1.4, 2.2],
    fall: 22,
    sway: 10,
    swayTime: 5.5,
    opacity: 0.65,
    seed: 23,
  },
  {
    tile: 460,
    count: 10,
    size: [2.2, 3.4],
    fall: 14,
    sway: 16,
    swayTime: 4.2,
    opacity: 0.85,
    seed: 37,
  },
] as const

/**
 * Flakes per tile, against the layers' counts (light: also without the near layer). More flakes
 * cost nothing per frame: each layer's tile is drawn once.
 */
const DENSITY: Record<SnowIntensity, number> = {
  light: 0.6,
  medium: 1,
  heavy: 2,
}

/** One layer's tile: flakes at seeded places (the same every time), soft-edged, as an SVG */
function tileOf(layer: (typeof LAYERS)[number], density: number) {
  let seed = layer.seed
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const [min, max] = layer.size
  // (clear of the tile's edges: a flake cut there would show as a half where tiles meet)
  const place = () => (max + random() * (layer.tile - 2 * max)).toFixed(1)
  const flakes = Array.from(
    { length: Math.round(layer.count * density) },
    () => {
      const r = min + random() * (max - min)
      return `<circle cx="${place()}" cy="${place()}" r="${r.toFixed(2)}" fill="url(%23f)" opacity="${(0.55 + random() * 0.45).toFixed(2)}"/>`
    }
  ).join('')
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${layer.tile}' height='${layer.tile}'><defs><radialGradient id='f'><stop offset='0' stop-color='%23fff'/><stop offset='.55' stop-color='%23fff' stop-opacity='.85'/><stop offset='1' stop-color='%23fff' stop-opacity='0'/></radialGradient></defs>${flakes.replace(/"/g, "'")}</svg>`
  return {
    ...layer,
    url: `url("data:image/svg+xml,${svg.replace(/</g, '%3C').replace(/>/g, '%3E')}")`,
  }
}
