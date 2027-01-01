import { arrowKey } from '@genshin-optimizer/common/ui'
import {
  readShareStyle,
  type SavedShareStyle,
  SHARE_COLOR_IDS,
  type ShareColorId,
  type ShareStyle,
  saveShareStyle,
  sharePalette,
  type TeamLayoutId,
  type VersionsLayoutId,
} from '@genshin-optimizer/gi/share-picture'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box, ButtonBase, Tooltip, Typography } from '@mui/material'
import type { TFunction } from 'i18next'
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

/** How a share picture looks, kept on this device: a layout a picture, the rest for both */
export function useShareStyle<P extends 'team' | 'versions'>(picture: P) {
  const [saved, setSaved] = useState(readShareStyle)
  const style = useMemo(
    () =>
      ({
        layout: saved[picture],
        colors: saved.colors,
        name: saved.name,
      }) as ShareStyle<SavedShareStyle[P]>,
    [saved, picture]
  )
  const setStyle = useCallback(
    ({ layout, colors, name = true }: ShareStyle<SavedShareStyle[P]>) => {
      const next = { ...readShareStyle(), [picture]: layout, colors, name }
      saveShareStyle(next)
      setSaved(next)
    },
    [picture]
  )
  return [style, setStyle] as const
}

/** Whether pictures have the team's name, for one without layouts and colors of its own */
export function useShareName() {
  const [name, setName] = useState(() => readShareStyle().name)
  const pick = useCallback((name: boolean) => {
    saveShareStyle({ ...readShareStyle(), name })
    setName(name)
  }, [])
  return [name, pick] as const
}

const layoutNames = (
  t: TFunction
): Record<TeamLayoutId | VersionsLayoutId, string> => ({
  sheet: t('sharePicture.layouts.sheet', 'Sheet'),
  rows: t('sharePicture.layouts.rows', 'Rows'),
  cards: t('sharePicture.layouts.cards', 'Cards'),
  board: t('sharePicture.layouts.board', 'Board'),
  spotlight: t('sharePicture.layouts.spotlight', 'Spotlight'),
  lineup: t('sharePicture.layouts.lineup', 'Lineup'),
  compact: t('sharePicture.layouts.compact', 'Compact'),
  ranking: t('sharePicture.layouts.ranking', 'Ranking'),
  simple: t('sharePicture.layouts.simple', 'Simple'),
})

const colorNames = (t: TFunction): Record<ShareColorId, string> => ({
  paper: t('shareTheme.paper', 'Paper'),
  snow: t('shareTheme.snow', 'Snow'),
  parchment: t('shareTheme.parchment', 'Parchment'),
  sakura: t('shareTheme.sakura', 'Sakura'),
  breeze: t('shareTheme.breeze', 'Breeze'),
  lavender: t('shareTheme.lavender', 'Lavender'),
  elementLight: t('shareTheme.elementLight', 'Element, light'),
  graphite: t('shareTheme.graphite', 'Graphite'),
  midnight: t('shareTheme.midnight', 'Midnight'),
  abyss: t('shareTheme.abyss', 'Abyss'),
  forest: t('shareTheme.forest', 'Forest'),
  ember: t('shareTheme.ember', 'Ember'),
  lantern: t('shareTheme.lantern', 'Lantern'),
  elementDark: t('shareTheme.elementDark', 'Element, dark'),
})

/**
 * The picture in each layout, small: drawn one after another once the browser is idle, so that the
 * picture itself comes first; the ones before stay up until theirs is ready
 */
function useThumbs<L extends string>(
  layouts: readonly L[],
  draw: ((layout: L) => Promise<HTMLCanvasElement>) | undefined
) {
  const [thumbs, setThumbs] = useState<Partial<Record<L, HTMLCanvasElement>>>(
    {}
  )
  useEffect(() => {
    if (!draw) return undefined
    let on = true
    const idle = () =>
      new Promise<void>((resolve) => {
        if (typeof requestIdleCallback === 'function')
          requestIdleCallback(() => resolve(), { timeout: 400 })
        else setTimeout(resolve, 30)
      })
    ;(async () => {
      for (const id of layouts) {
        await idle()
        if (!on) return
        const canvas = await draw(id).catch(() => undefined)
        if (!on) return
        if (canvas) setThumbs((all) => ({ ...all, [id]: canvas }))
      }
    })()
    return () => {
      on = false
    }
  }, [layouts, draw])
  return thumbs
}

function Thumb({ canvas }: { canvas: HTMLCanvasElement | undefined }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!canvas || !host.current) return
    canvas.style.cssText =
      'display:block;width:100%;height:100%;object-fit:contain'
    host.current.replaceChildren(canvas)
  }, [canvas])
  return <Box ref={host} aria-hidden sx={{ width: '100%', height: '100%' }} />
}

/** One of several, by click or arrow keys, under its label */
function Choices<T extends string>({
  label,
  ids,
  names,
  value,
  named = false,
  onChange,
  sx,
  optionSx,
  children,
}: {
  label: string
  ids: readonly T[]
  names: Record<T, string>
  value: T
  /** the chosen one's name beside the label (its choices show none) */
  named?: boolean
  onChange: (id: T) => void
  sx: object
  optionSx: (id: T, on: boolean) => object
  children: (id: T, on: boolean) => ReactNode
}) {
  const heading = useId()
  const group = useRef<HTMLDivElement>(null)
  // (on a phone's strip the chosen one may be off its edge)
  useEffect(() => {
    const strip = group.current
    const chosen = strip?.children[ids.indexOf(value)] as
      | HTMLElement
      | undefined
    if (strip && chosen && strip.scrollWidth > strip.clientWidth)
      strip.scrollLeft +=
        chosen.getBoundingClientRect().left -
        strip.getBoundingClientRect().left -
        (strip.clientWidth - chosen.offsetWidth) / 2
  }, [ids, value])
  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      arrowKey(e)
    ]
    if (!by) return
    e.preventDefault()
    const at = (ids.indexOf(value) + by + ids.length) % ids.length
    onChange(ids[at])
    group.current?.querySelectorAll<HTMLElement>('[role="radio"]')[at]?.focus()
  }
  return (
    <Box sx={{ minWidth: 0 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 1,
          mb: 0.75,
        }}
      >
        <Typography id={heading} sx={{ fontSize: 13, fontWeight: 650 }}>
          {label}
        </Typography>
        {named && (
          <Typography
            aria-hidden
            sx={{ fontSize: 13, color: 'text.secondary' }}
            noWrap
          >
            {names[value]}
          </Typography>
        )}
      </Box>
      <Box
        ref={group}
        role="radiogroup"
        aria-labelledby={heading}
        onKeyDown={onKeyDown}
        sx={sx}
      >
        {ids.map((id) => {
          const on = id === value
          return (
            <ButtonBase
              key={id}
              role="radio"
              aria-checked={on}
              aria-label={names[id]}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(id)}
              sx={{
                '&.Mui-focusVisible': {
                  outline: `2px solid ${giTokens.gold}`,
                  outlineOffset: 3,
                },
                '@media (prefers-reduced-motion: reduce)': {
                  transition: 'none',
                },
                ...optionSx(id, on),
              }}
            >
              {children(id, on)}
            </ButtonBase>
          )
        })}
      </Box>
    </Box>
  )
}

/** How a share picture looks: its layout, shown on the picture itself, and its colors */
export function ShareStylePicker<L extends TeamLayoutId | VersionsLayoutId>({
  layouts,
  value,
  hue,
  dense = false,
  onChange,
  thumb,
}: {
  layouts: readonly L[]
  value: ShareStyle<L>
  /** the main damage dealer's element color */
  hue: string
  /** smaller layouts, three across: there is more under them */
  dense?: boolean
  onChange: (style: ShareStyle<L>) => void
  /** draws the picture in a layout, small */
  thumb: ((layout: L) => Promise<HTMLCanvasElement>) | undefined
}) {
  const { t } = useTranslation('ui')
  const thumbs = useThumbs(layouts, thumb)
  const layoutName = layoutNames(t as TFunction)
  const colorName = colorNames(t as TFunction)
  return (
    <Box sx={{ display: 'grid', gap: 2, minWidth: 0 }}>
      <Choices
        label={t('sharePicture.layout', 'Layout')}
        ids={layouts}
        names={layoutName}
        value={value.layout}
        onChange={(layout) => onChange({ ...value, layout })}
        sx={{
          display: { xs: 'flex', md: 'grid' },
          gridTemplateColumns: `repeat(${dense ? 3 : 2}, minmax(0, 1fr))`,
          '@media (max-height: 880px)': {
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          },
          gap: 1,
          // (a strip to swipe on a phone; room for the rings on its edges)
          position: 'relative',
          overflowX: { xs: 'auto', md: 'visible' },
          mx: { xs: -1, md: 0 },
          px: { xs: 1, md: 0 },
          py: { xs: 0.25, md: 0 },
          scrollbarWidth: 'none',
        }}
        optionSx={(_, on) => ({
          flex: '0 0 124px',
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          gap: 0.5,
          p: 0.75,
          pb: 0.5,
          borderRadius: 1.25,
          color: on ? 'text.primary' : 'text.secondary',
          bgcolor: on ? alpha(giTokens.gold, 0.1) : 'transparent',
          boxShadow: on
            ? `inset 0 0 0 1.5px ${giTokens.gold}`
            : `inset 0 0 0 1px ${giTokens.hairlineStrong}`,
          transition: 'background-color .15s, box-shadow .15s, color .15s',
          '&:hover': {
            color: 'text.primary',
            bgcolor: alpha(
              on ? giTokens.gold : giTokens.parchment,
              on ? 0.14 : 0.05
            ),
          },
        })}
      >
        {(id, on) => (
          <>
            <Box
              sx={{ aspectRatio: '16 / 10', minWidth: 0, overflow: 'hidden' }}
            >
              <Thumb canvas={thumbs[id]} />
            </Box>
            <Typography
              component="span"
              noWrap
              sx={{ fontSize: 12.5, fontWeight: on ? 650 : 500 }}
            >
              {layoutName[id]}
            </Typography>
          </>
        )}
      </Choices>
      <Choices
        label={t('sharePicture.colors', 'Colors')}
        ids={SHARE_COLOR_IDS}
        names={colorName}
        named
        value={value.colors}
        onChange={(colors) => onChange({ ...value, colors })}
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
          gap: 0.75,
          maxWidth: 360,
        }}
        optionSx={(id, on) => {
          const { page } = sharePalette(id, hue)
          return {
            height: 34,
            borderRadius: 1,
            bgcolor: page,
            boxShadow: on
              ? `0 0 0 2px ${giTokens.panel}, 0 0 0 3.5px ${giTokens.gold}`
              : `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.16)}`,
            transition: 'box-shadow .15s',
          }
        }}
      >
        {(id) => <Swatch id={id} hue={hue} name={colorName[id]} />}
      </Choices>
    </Box>
  )
}

/** Colors in miniature: a card on the page, a line of its text, the accent */
function Swatch({
  id,
  hue,
  name,
}: {
  id: ShareColorId
  hue: string
  name: string
}) {
  const p = sharePalette(id, hue)
  return (
    <Tooltip title={name} disableInteractive enterDelay={300}>
      <Box
        component="span"
        sx={{
          position: 'absolute',
          inset: 0,
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <Box
          component="span"
          sx={{
            width: '62%',
            height: 18,
            borderRadius: 0.5,
            bgcolor: p.panel,
            boxShadow: `inset 0 0 0 1px ${p.line}`,
            display: 'grid',
            alignContent: 'center',
            gap: '3px',
            px: '4px',
          }}
        >
          <Box
            component="span"
            sx={{
              height: 3,
              width: '100%',
              bgcolor: p.accent,
              borderRadius: 2,
            }}
          />
          <Box
            component="span"
            sx={{ height: 2, width: '60%', bgcolor: p.muted, borderRadius: 2 }}
          />
        </Box>
      </Box>
    </Tooltip>
  )
}
