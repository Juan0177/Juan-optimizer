import type { UseName } from '@genshin-optimizer/gi/usage'
import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { useCallback, useMemo } from 'react'
import { CardImageDialog, safeName } from './BuildCardButton'
import { PictureWords, usePictureNotes } from './PictureWords'
import {
  KQM_CARD_RATIO,
  type KqmCardData,
  renderKqmCard,
  teamCardHue,
} from './renderKqmCard'
import {
  renderVersionsCard,
  type VersionsCardData,
  versionsCardHue,
} from './renderVersionsCard'
import { ShareStylePicker, useShareStyle } from './ShareStylePicker'
import {
  TEAM_LAYOUT_IDS,
  type TeamLayoutId,
  VERSIONS_LAYOUT_IDS,
  type VersionsLayoutId,
} from './share/style'

type PictureDialogProps = {
  /** which picture it is, for the site's usage counts */
  use: UseName
  title: string
  alt: string
  /** what it is, for its file's name: "kqm" saves as "Furina-kqm-2026-12-27.png" */
  kind: string
  /** the team it is of: its notes, once edited, are kept for it while the page is open */
  teamId: string
  /** a hidden record of how the picture was made (`CardImageDialog`), with the team's name or not */
  watermark?: (named: boolean) => unknown
  /** juanlab: sopra le parole dell'immagine (la scelta Normale/Dettagliata) */
  view?: ReactNode
  /** juanlab: in coda al nome del file ("-detailed" per la vista Dettagliata) */
  fileSuffix?: string
  onClose: () => void
}

/** A thumbnail's size: about 300 px across, for a tile of half that on a sharp screen */
const THUMB = 0.24

/** A team's result as a picture to share, in one of its layouts and any of the colors */
export function TeamPictureDialog({
  data,
  kind,
  teamId,
  watermark,
  view,
  fileSuffix = '',
  ...props
}: PictureDialogProps & {
  /** (kept between renders: a new one is drawn again) */
  data: KqmCardData
}) {
  const [style, setStyle] = useShareStyle('team')
  const { colors, name = true } = style
  const notes = usePictureNotes(`${kind} ${teamId}`, data.notes)
  const shown = useMemo(
    () => ({ ...data, notes: notes.drawn }),
    [data, notes.drawn]
  )
  const render = useMemo(
    () => () => renderKqmCard(shown, style),
    [shown, style]
  )
  const thumb = useCallback(
    (layout: TeamLayoutId) =>
      renderKqmCard(shown, { layout, colors, name }, THUMB, true),
    [shown, colors, name]
  )
  return (
    <CardImageDialog
      {...props}
      fileName={`${name ? safeName(data.name) : 'team'}-${kind}${fileSuffix}`}
      watermark={watermark && (() => watermark(name))}
      aspectRatio={KQM_CARD_RATIO}
      render={render}
      side={
        <ShareStylePicker
          layouts={TEAM_LAYOUT_IDS}
          value={style}
          hue={teamCardHue(data)}
          onChange={setStyle}
          thumb={thumb}
        />
      }
      words={
        <>
          {view}
          <PictureWords
            name={name}
            onName={(name) => setStyle({ ...style, name })}
            notes={notes}
          />
        </>
      }
    />
  )
}

/** Teams compared in a picture to share, in one of its layouts and any of the colors */
export function VersionsPictureDialog({
  data,
  kind,
  teamId,
  watermark,
  view,
  fileSuffix = '',
  children,
  ...props
}: PictureDialogProps & {
  /** (kept between renders: a new one is drawn again) */
  data: VersionsCardData
  /** what the picture shows: its teams and their order */
  children?: ReactNode
}) {
  const [style, setStyle] = useShareStyle('versions')
  const { colors, name = true } = style
  const notes = usePictureNotes(`${kind} ${teamId}`, data.notes)
  const shown = useMemo(
    () => ({ ...data, notes: notes.drawn }),
    [data, notes.drawn]
  )
  const render = useMemo(
    () => () => renderVersionsCard(shown, style),
    [shown, style]
  )
  const thumb = useCallback(
    (layout: VersionsLayoutId) =>
      renderVersionsCard(shown, { layout, colors, name }, THUMB, true),
    [shown, colors, name]
  )
  return (
    <CardImageDialog
      {...props}
      fileName={`${name ? safeName(data.title) : 'team'}-${kind}${fileSuffix}`}
      watermark={watermark && (() => watermark(name))}
      aspectRatio={KQM_CARD_RATIO}
      render={render}
      side={
        <>
          <ShareStylePicker
            layouts={VERSIONS_LAYOUT_IDS}
            value={style}
            hue={versionsCardHue(data)}
            dense={!!children}
            onChange={setStyle}
            thumb={thumb}
          />
          {children && (
            // (scrolls in what height is left, so that the picture and the buttons stay in view)
            <Box
              sx={{
                mt: 2,
                display: 'flex',
                flexDirection: 'column',
                flex: { md: '1 1 0px' },
                minHeight: { md: 190 },
              }}
            >
              {children}
            </Box>
          )}
        </>
      }
      words={
        <>
          {view}
          <PictureWords
            name={name}
            onName={(name) => setStyle({ ...style, name })}
            notes={notes}
          />
        </>
      }
    />
  )
}
