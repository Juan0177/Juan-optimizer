import { SuspenseTooltip } from '@genshin-optimizer/common/ui'
import { objPathValue } from '@genshin-optimizer/common/util'
import type { SimHit } from '@genshin-optimizer/engine/sim'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { getDisplayHeader, resolveInfo } from '@genshin-optimizer/gi/ui'
import type { CalcResult, UIData } from '@genshin-optimizer/gi/uidata'
import type { Theme } from '@mui/material'
import { Box, Typography } from '@mui/material'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

/** The attack at `path` of a member's display, and what it is called */
export function useAttackInfo(
  data: UIData | undefined,
  path: string[],
  /** The element the rotation played it with: its color when the display has none (a hit
   * only a state turns on, as the Cryo Traveler's Freezing Ice) */
  playedElement?: string
) {
  const database = useDatabase()
  return useMemo(() => {
    if (!data) return undefined
    const node = objPathValue(data.getDisplay(), path) as CalcResult | undefined
    if (!node?.info) return undefined
    const { name, textSuffix, variant, subVariant } = resolveInfo(node.info)
    const header = getDisplayHeader(data, path[0], database)
    return {
      node,
      name,
      textSuffix,
      variant,
      // (for the color only: a Stellar hit takes no amp or additive reaction; a plain element is
      // the one the rotation played, whose own states can infuse it otherwise than the display's)
      element: hitColorKey(
        playedElement && PLAIN_ELEMENTS.has(variant ?? '')
          ? playedElement
          : (variant ?? playedElement),
        subVariant
      ),
      header,
    }
  }, [data, path, database, playedElement])
}

const PLAIN_ELEMENTS: ReadonlySet<string> = new Set([
  'anemo',
  'geo',
  'electro',
  'hydro',
  'pyro',
  'cryo',
  'dendro',
  'physical',
])

/**
 * The palette color a hit is shown in: its element, or for a Stellar or Lunar hit that reaction's
 * own hue (the game's damage numbers: a pale tint of the element, so they stand apart from plain
 * Electro or Cryo hits). A Stellar hit marked Cryo by its sheet takes the Cryo Stellar hue.
 */
function hitColorKey(variant: string | undefined, subVariant?: string) {
  switch (variant) {
    case 'stellarconduct':
    case 'stellarswirl':
      return subVariant === 'cryo' ? 'stellarcryo' : variant
    default:
      return variant
  }
}

const hitColors = [
  'anemo',
  'geo',
  'electro',
  'hydro',
  'pyro',
  'cryo',
  'dendro',
  'physical',
  'stellarconduct',
  'stellarcryo',
  'stellarswirl',
  'lunarcharged',
  'lunarbloom',
  'lunarcrystallize',
] as const
/** The palette color of a hit (see `hitColorKey`), if it has one */
export function variantColor(variant: string | undefined) {
  return variant && (hitColors as readonly string[]).includes(variant)
    ? `${variant}.main`
    : 'text.primary'
}

/**
 * A played hit's Stellar or Lunar reaction, as the simulation marks it: its sheet says so only
 * while the state that turns it on is (Sandrone's Stellar Radiance), which the shown data may not
 */
function playedVariant(hit: Pick<SimHit, 'path' | 'tag'>) {
  const node = hit.path[0] === 'reaction' ? (hit.path[1] ?? '') : ''
  if (hit.tag === 'directStellarConduct' || node.startsWith('stellarconduct'))
    return 'stellarconduct'
  if (hit.tag === 'directStellarSwirl' || node.startsWith('stellarswirl'))
    return 'stellarswirl'
  if (
    hit.tag === 'directLunarCrystallize' ||
    hit.tag === 'reactionLunarCrystallize'
  )
    return 'lunarcrystallize'
  return ['lunarcharged', 'lunarbloom', 'lunarcrystallize'].find((r) =>
    node.startsWith(r)
  )
}

/** A played hit's color as its name has it (`useAttackInfo`), from its member's sheet */
export function hitColor(
  theme: Theme,
  data: UIData | undefined,
  hit: Pick<SimHit, 'path' | 'tag' | 'element'>
) {
  const played = playedVariant(hit)
  const node =
    played || !data
      ? undefined
      : (objPathValue(data.getDisplay(), hit.path) as CalcResult | undefined)
  const { variant, subVariant } = node?.info ? resolveInfo(node.info) : {}
  // (a plain element is the one the rotation played, as `useAttackInfo` has it: Paramita's
  // infused Normal Attacks are Pyro where the display says Physical)
  const key = played
    ? hitColorKey(played, hit.element)
    : hitColorKey(
        PLAIN_ELEMENTS.has(variant ?? '')
          ? hit.element
          : (variant ?? hit.element),
        subVariant
      )
  const palette = theme.palette as unknown as Record<string, { main: string }>
  return (
    (key && (hitColors as readonly string[]).includes(key)
      ? palette[key]?.main
      : undefined) ?? palette[hit.element]?.main
  )
}

/** An attack's name (colored by its element) over where it comes from (the talent) */
export function AttackName({
  data,
  path,
  dense = false,
  oneLine = false,
  wrap = false,
  playedElement,
}: {
  data: UIData | undefined
  path: string[]
  /** See `useAttackInfo` */
  playedElement?: string
  /** No talent icon */
  dense?: boolean
  /** Only the attack's name (the talent it comes from is in a tooltip) */
  oneLine?: boolean
  /** A one-line name too long for its room goes on to a second line */
  wrap?: boolean
}) {
  const { t } = useTranslation('page_team')
  const info = useAttackInfo(data, path, playedElement)
  if (!info)
    return (
      <Typography variant="body2" color="text.secondary" noWrap>
        {path.join(' · ')}
      </Typography>
    )
  const { name, textSuffix, element, header } = info
  if (oneLine)
    return (
      <SuspenseTooltip title={header?.title ?? ''} placement="top-start">
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}
        >
          {header?.icon && (
            <Box
              aria-hidden
              sx={{
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                width: 20,
                height: 20,
                opacity: 0.9,
                '& img': { width: 20, height: 'auto' },
                '& .MuiSvgIcon-root': { fontSize: 17 },
              }}
            >
              {header.icon}
            </Box>
          )}
          <Typography
            noWrap={!wrap}
            sx={{
              fontSize: 13.5,
              fontWeight: 600,
              lineHeight: 1.45,
              color: variantColor(element),
              minWidth: 0,
              ...(wrap && {
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }),
            }}
          >
            {/* (the game names many Burst rows "Skill DMG": one line has no talent under it) */}
            {path[0] === 'burst' && (
              <Box component="span" sx={{ color: 'text.secondary' }}>
                {t('teamOpt.attack.burstPrefix', 'Burst')} ·{' '}
              </Box>
            )}
            {name}
            {textSuffix && <span> {textSuffix}</span>}
          </Typography>
        </Box>
      </SuspenseTooltip>
    )
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
      {!dense && header?.icon && (
        <Box
          aria-hidden
          sx={{
            display: 'grid',
            placeItems: 'center',
            flexShrink: 0,
            width: 28,
            height: 28,
            '& img': { width: 28, height: 'auto' },
            '& .MuiSvgIcon-root': { fontSize: 22 },
          }}
        >
          {header.icon}
        </Box>
      )}
      <Box sx={{ minWidth: 0 }}>
        <Typography
          variant="body2"
          noWrap
          sx={{ fontWeight: 600, color: variantColor(element) }}
        >
          {name}
          {textSuffix && <span> {textSuffix}</span>}
        </Typography>
        {header?.title && (
          <Typography
            variant="caption"
            component="div"
            color="text.secondary"
            noWrap
            sx={{ lineHeight: 1.3 }}
          >
            {header.title}
          </Typography>
        )}
      </Box>
    </Box>
  )
}

/** The simulation's reaction words in a hit's label ("Mizuki E (Vaporize)") and their keys */
const reactionWords: Record<string, string> = {
  Vaporize: 'vaporize',
  Melt: 'melt',
  Aggravate: 'aggravate',
  Spread: 'spread',
}

/**
 * A simulated hit's name. The simulation labels hits in English ("Musecatcher (stage 1)"); in
 * another language the hit shows its attack's name from the character's sheet (the game's own
 * term, as in the attack list), keeping a constellation or reaction tag. English: the label.
 */
export function HitLabel({
  label,
  data,
  path,
}: {
  label: string
  data: UIData | undefined
  path: string[]
}) {
  const { t, i18n } = useTranslation('page_team')
  const info = useAttackInfo(data, path)
  if ((i18n?.language ?? 'en').startsWith('en') || !info?.name) return label
  const tags = [...label.matchAll(/\(([^()]*)\)/g)].map((m) => m[1])
  const kept = tags.flatMap((tag) =>
    /^C\d$/.test(tag)
      ? [tag]
      : reactionWords[tag]
        ? [
            t(`teamOpt.sim.reaction.${reactionWords[tag]}`, {
              defaultValue: tag,
            }) as string,
          ]
        : []
  )
  return (
    <>
      {info.name}
      {info.textSuffix && <> {info.textSuffix}</>}
      {kept.map((tag) => ` (${tag})`).join('')}
    </>
  )
}
