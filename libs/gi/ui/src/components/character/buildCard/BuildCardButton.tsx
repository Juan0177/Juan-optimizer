import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import { fileTime } from '@genshin-optimizer/common/util'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { onLateShareFont } from '@genshin-optimizer/gi/share-picture'
import type { UseName } from '@genshin-optimizer/gi/usage'
import { countUse, useCounted } from '@genshin-optimizer/gi/usage'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import CloseIcon from '@mui/icons-material/Close'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DownloadIcon from '@mui/icons-material/Download'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import IosShareRoundedIcon from '@mui/icons-material/IosShareRounded'
import ZoomInRoundedIcon from '@mui/icons-material/ZoomInRounded'
import ZoomOutRoundedIcon from '@mui/icons-material/ZoomOutRounded'
import type { ButtonProps } from '@mui/material'
import {
  Alert,
  Box,
  Button,
  CardContent,
  Divider,
  IconButton,
  LinearProgress,
  Skeleton,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material'
import type { MouseEvent, ReactNode } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SubstatToggle } from '../../artifact/SubstatToggle'
import { useBuildCardData } from './buildCardData'
import { CARD_HEIGHT, CARD_WIDTH, renderBuildCard } from './renderBuildCard'
import { embedWatermark, pngWithRecord } from './shareWatermark'

const canCopyImage = () =>
  typeof window !== 'undefined' &&
  'ClipboardItem' in window &&
  !!navigator.clipboard?.write

/**
 * "Build card": a shareable PNG of the character's build, from the page's DataContext (the
 * equipped build on the character page; on a team page, the loadout's build), with the
 * character's own stats
 */
export function BuildCardButton({
  disabledReason,
  compact = false,
  ...props
}: ButtonProps & {
  /** why there is no card to make (the button is then disabled, with this as its tooltip) */
  disabledReason?: string
  /** only the icon (its name as the tooltip), for narrow screens */
  compact?: boolean
}) {
  const { t } = useTranslation('ui')
  const [open, setOpen] = useState(false)
  const label = t('buildCard.button', 'Build card')
  const button = (
    <Button
      variant="outlined"
      color="inherit"
      size="small"
      startIcon={compact ? undefined : <ImageOutlinedIcon />}
      aria-label={compact ? label : undefined}
      onClick={() => setOpen(true)}
      disabled={!!disabledReason}
      {...props}
      sx={[
        compact ? { minWidth: 0, px: 1 } : {},
        ...(Array.isArray(props.sx) ? props.sx : [props.sx]),
      ]}
    >
      {compact ? <ImageOutlinedIcon /> : label}
    </Button>
  )
  const tooltip = disabledReason ?? (compact ? label : undefined)
  return (
    <>
      {tooltip ? (
        <Tooltip title={tooltip}>
          <span>{button}</span>
        </Tooltip>
      ) : (
        button
      )}
      {open && <BuildCardDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function BuildCardDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(['ui', 'artifact'])
  const database = useDatabase()
  const data = useBuildCardData()
  const render = useMemo(() => data && (() => renderBuildCard(data)), [data])
  return (
    <CardImageDialog
      use="picture-build"
      title={t('buildCard.title', 'Build card')}
      alt={t('buildCard.alt', {
        defaultValue: '{{name}}’s build',
        name: data?.name,
      })}
      fileName={data ? `${safeName(data.characterKey)}-build` : 'build'}
      aspectRatio={`${CARD_WIDTH} / ${CARD_HEIGHT}`}
      render={render}
      onClose={onClose}
    >
      {data && (
        <>
          <Typography sx={{ fontSize: '0.75rem', color: 'text.secondary' }}>
            {t('artifact:efficiencyFilter.title')}
          </Typography>
          <SubstatToggle
            selectedKeys={data.rvKeys}
            onChange={(rvFilter) =>
              database.charMeta.set(data.characterKey, { rvFilter })
            }
          />
        </>
      )}
    </CardImageDialog>
  )
}

/**
 * A picture to share: its preview (how it looks picked beside it, `side`), then any controls
 * (`children`), then Copy image and Download PNG. `render` draws it, again whenever it changes: the
 * last picture stays up meanwhile, and a quick series of changes is drawn once.
 */
export function CardImageDialog({
  use,
  title,
  alt,
  fileName,
  aspectRatio,
  render,
  format = 'png',
  watermark,
  header,
  side,
  words,
  placeholder,
  onClose,
  children,
}: {
  /** which picture it is, for the site's usage counts */
  use: UseName
  title: string
  alt: string
  /** without its date and extension: "Furina-build" saves as "Furina-build-2026-11-09.png" */
  fileName: string
  /** the picture's usual proportions, for its placeholder: "1600 / 958" */
  aspectRatio: string
  /** undefined while its data is not ready */
  render: (() => Promise<HTMLCanvasElement>) | undefined
  /**
   * the file to download: a PNG, or a JPEG for a large picture (a fraction of the size, to stay
   * shareable). Copying always copies a PNG (the clipboard takes no other images).
   */
  format?: 'png' | 'jpeg'
  /**
   * a hidden record of how the picture was made (any JSON), for debugging a shared picture: in
   * its pixels and its PNG file (`shareWatermark.ts`; a JPEG keeps neither). Read when drawn.
   */
  watermark?: () => unknown
  /** controls above the picture (what it shows: a member's tabs) */
  header?: ReactNode
  /**
   * how the picture looks (its layout and colors): beside it on a wide screen, under it on a
   * phone. The picture then has a place of a fixed height, so that nothing moves from one pick to
   * the next.
   */
  side?: ReactNode
  /** what the picture says, to change before it is copied or saved: beside those buttons */
  words?: ReactNode
  /**
   * shown in the picture's place while there is nothing to draw (`render` undefined): what to set
   * before it is made; absent: a placeholder of the picture's shape
   */
  placeholder?: ReactNode
  onClose: () => void
  children?: ReactNode
}) {
  const { t } = useTranslation('ui')
  useCounted(use)
  const [canvas, setCanvas] = useState<HTMLCanvasElement | undefined>()
  const [blobState, setBlobState] = useState<{
    canvas: HTMLCanvasElement
    blob: Blob
  }>()
  const [busy, setBusy] = useState(true)
  const [exporting, setExporting] = useState(false)
  /** What failed, and what the browser said of it */
  const [error, setError] = useState<
    { step: 'draw' | 'save' | 'share' | 'copy'; detail: string } | undefined
  >()
  const failed = (step: 'draw' | 'save' | 'share' | 'copy', e: unknown) => {
    console.error(e)
    setError({ step, detail: String((e as Error)?.message ?? e) })
  }
  const [copied, setCopied] = useState(false)
  const touch = useMediaQuery('(pointer: coarse)')
  const [zoomed, setZoomed] = useState(false)
  const zoom = touch || side ? () => setZoomed((z) => !z) : undefined

  const watermarkRef = useRef(watermark)
  watermarkRef.current = watermark
  const hasRenderedRef = useRef(false)
  /** The drawing under way or the last one: nothing if it failed or another took its place */
  const drawingRef = useRef<Promise<HTMLCanvasElement | undefined>>()
  /** What it drew: nothing while it is under way */
  const drawnRef = useRef<HTMLCanvasElement>()
  // Cache the encoded (and watermarked) blob per rendered canvas so preview shows immediately
  // without blocking on slow PNG compression.
  const blobTaskRef = useRef<
    { canvas: HTMLCanvasElement; promise: Promise<Blob> } | undefined
  >()

  const encodeCanvas = useCallback(
    (target: HTMLCanvasElement, fmt: 'png' | 'jpeg'): Promise<Blob> => {
      if (blobTaskRef.current?.canvas === target)
        return blobTaskRef.current.promise
      const promise = (async () => {
        let record: unknown
        try {
          if (fmt === 'png') record = watermarkRef.current?.()
        } catch {
          record = undefined
        }
        if (record) await embedWatermark(target, record).catch(() => {})
        let blob = await new Promise<Blob | null>((resolve) =>
          target.toBlob(resolve, `image/${fmt}`, 0.92)
        )
        if (!blob) throw new Error('The image could not be made')
        if (record) blob = await pngWithRecord(blob, record).catch(() => blob!)
        return blob
      })()
      blobTaskRef.current = { canvas: target, promise }
      // (the next try makes it anew)
      promise.catch(() => {
        if (blobTaskRef.current?.promise === promise)
          blobTaskRef.current = undefined
      })
      return promise
    },
    []
  )

  // (drawn before its font came: once more in it)
  const [fontIn, setFontIn] = useState(false)
  useEffect(() => onLateShareFont(() => setFontIn(true)), [])

  useEffect(() => {
    if (!render) return
    let cancelled = false
    let bgTimer: ReturnType<typeof setTimeout> | undefined
    let settle: (drawn?: HTMLCanvasElement) => void = () => {}
    drawnRef.current = undefined
    drawingRef.current = new Promise((resolve) => {
      settle = resolve
    })
    setBusy(true)
    setError(undefined)
    const timer = setTimeout(
      () =>
        render()
          .then((drawn) => {
            if (cancelled) return
            hasRenderedRef.current = true
            drawnRef.current = drawn
            blobTaskRef.current = undefined
            setBlobState(undefined)
            setCanvas(drawn)
            setBusy(false)
            settle(drawn)
            // Pre-encode lazily after the canvas paints so Download/Copy/Share stay instant
            // without stalling interactive checkbox/order edits.
            bgTimer = setTimeout(() => {
              if (cancelled) return
              encodeCanvas(drawn, format)
                .then((blob) => {
                  if (!cancelled) setBlobState({ canvas: drawn, blob })
                })
                .catch(() => {})
            }, 180)
          })
          .catch((e) => {
            if (cancelled) return
            console.error(e)
            setError({ step: 'draw', detail: String(e?.message ?? e) })
            setBusy(false)
            settle()
          }),
      hasRenderedRef.current ? 80 : 0
    )
    return () => {
      cancelled = true
      settle()
      clearTimeout(timer)
      if (bgTimer) clearTimeout(bgTimer)
    }
  }, [render, format, encodeCanvas, fontIn])

  /** The picture as it is now set: once drawn, if that is still under way */
  const latestCanvas = async () => {
    let drawing: typeof drawingRef.current
    let drawn: HTMLCanvasElement | undefined
    do {
      drawing = drawingRef.current
      drawn = await drawing
    } while (drawing !== drawingRef.current)
    return drawn
  }

  const readyBlob =
    blobState && blobState.canvas === canvas ? blobState.blob : undefined
  /** (right after a change this render's own is still the picture before it) */
  const upToDate = () => !!canvas && drawnRef.current === canvas
  const fullName = `${fileName}-${fileTime().slice(0, 10)}.${format === 'jpeg' ? 'jpg' : 'png'}`

  const ensureBlob = async () => {
    if (readyBlob && upToDate()) return readyBlob
    setExporting(true)
    try {
      const drawn = await latestCanvas()
      if (!drawn) return undefined
      const blob = await encodeCanvas(drawn, format)
      setBlobState({ canvas: drawn, blob })
      return blob
    } finally {
      setExporting(false)
    }
  }

  const download = async () => {
    if (!canvas) return
    setError(undefined)
    try {
      const blob = await ensureBlob()
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fullName
      a.click()
      countUse('picture-taken')
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      failed('save', e)
    }
  }
  const shareFile = useMemo(
    () =>
      readyBlob && touch && !busy
        ? new File([readyBlob], fullName, { type: readyBlob.type })
        : undefined,
    [readyBlob, touch, busy, fullName]
  )
  const canShare =
    touch &&
    !!navigator.canShare &&
    (shareFile
      ? navigator.canShare({ files: [shareFile] })
      : !!canvas &&
        navigator.canShare({
          files: [new File([''], fullName, { type: `image/${format}` })],
        }))
  const share = async () => {
    if (!canvas) return
    setError(undefined)
    try {
      const file =
        (upToDate() && shareFile) ||
        (await ensureBlob().then(
          (b) => b && new File([b], fullName, { type: b.type })
        ))
      if (!file) return
      // (drawn and encoded for longer than a tap counts: it is ready for the next one)
      if (navigator.userActivation && !navigator.userActivation.isActive) return
      await navigator.share({ files: [file], title })
      countUse('picture-taken')
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') failed('share', e)
    }
  }
  const copies = useRef(0)
  const copy = async () => {
    if (!canvas) return
    setError(undefined)
    const turn = ++copies.current
    let notMade: unknown
    try {
      const png = async () => {
        if (format === 'png' && readyBlob && upToDate()) return readyBlob
        const drawn = await latestCanvas()
        if (!drawn) throw new Error('No image')
        if (format === 'png') return encodeCanvas(drawn, 'png')
        return new Promise<Blob>((resolve, reject) =>
          drawn.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('No image'))),
            'image/png'
          )
        )
      }
      // Passing the Promise directly keeps the browser user-gesture active even if encoding is
      // still finishing.
      const made = png()
      made.catch((e) => {
        notMade = e
      })
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': made }),
      ])
      countUse('picture-taken')
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (e) {
      // (Safari says "not allowed" of a copy that the next tap took the place of, and of a picture
      // that could not be made)
      if (turn === copies.current) failed('copy', notMade ?? e)
    }
  }

  const problem =
    error &&
    {
      draw: t(
        'buildCard.drawFailed',
        'The picture couldn’t be drawn. Close this and open it again. If it keeps failing, send feedback.'
      ),
      save: t(
        'buildCard.saveFailed',
        'The picture couldn’t be saved. Try again, or copy it instead.'
      ),
      share: t(
        'buildCard.shareFailed',
        'The picture couldn’t be shared from this browser. Download it instead.'
      ),
      copy: t(
        'buildCard.copyFailed',
        'This browser didn’t let the site copy the picture. Download it instead.'
      ),
    }[error.step]

  /** (one being drawn again is waited for) */
  const blocked =
    !canvas || exporting || error?.step === 'draw' || (!!placeholder && !render)

  const zoomLabel = zoomed
    ? t('buildCard.zoomOut', 'Fit to screen')
    : t('buildCard.zoomIn', 'Zoom in')

  return (
    <ModalWrapper
      open
      onClose={onClose}
      containerProps={{ maxWidth: side ? 'xl' : 'lg' }}
      aria-labelledby="card-image-title"
    >
      <CardThemed>
        <CardContent
          sx={{ display: 'flex', alignItems: 'center', gap: 1, pb: 1 }}
        >
          <Typography
            variant="h6"
            component="h2"
            id="card-image-title"
            sx={{ flexGrow: 1 }}
          >
            {title}
          </Typography>
          {zoom && (
            <Tooltip title={zoomLabel}>
              <span>
                <IconButton
                  onClick={zoom}
                  size="small"
                  aria-label={zoomLabel}
                  disabled={!canvas || (!!placeholder && !render)}
                >
                  {zoomed ? (
                    <ZoomOutRoundedIcon fontSize="small" />
                  ) : (
                    <ZoomInRoundedIcon fontSize="small" />
                  )}
                </IconButton>
              </span>
            </Tooltip>
          )}
          <IconButton
            onClick={onClose}
            size="small"
            aria-label={t('buildCard.close', 'Close')}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </CardContent>
        <Divider />
        {header && <Box sx={{ px: 2, pt: 1 }}>{header}</Box>}
        <Box
          sx={
            side
              ? {
                  display: { md: 'grid' },
                  gridTemplateColumns: 'minmax(0, 1fr) 316px',
                }
              : undefined
          }
        >
          <CardContent sx={{ minWidth: 0 }}>
            {placeholder && !render ? (
              placeholder
            ) : error?.step === 'draw' ? (
              <Alert severity="error" title={error.detail}>
                {problem}
              </Alert>
            ) : canvas ? (
              <Box sx={{ position: 'relative', ...(side ? frameSx : {}) }}>
                <CanvasPreview
                  canvas={canvas}
                  alt={alt}
                  zoomed={zoomed}
                  busy={busy}
                  framed={!!side}
                  onZoom={zoom}
                />
                {busy && (
                  <LinearProgress
                    sx={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: 0,
                      borderRadius: 1,
                      // (a quick one is over before it would show)
                      animation: 'pictureBusy 0s .3s both',
                      '@keyframes pictureBusy': {
                        from: { opacity: 0 },
                        to: { opacity: 1 },
                      },
                    }}
                  />
                )}
              </Box>
            ) : (
              <Box
                sx={
                  side
                    ? { ...frameSx, display: 'grid', placeItems: 'center' }
                    : undefined
                }
              >
                <Skeleton
                  variant="rounded"
                  sx={{
                    width: '100%',
                    height: 'auto',
                    maxHeight: '100%',
                    aspectRatio,
                  }}
                />
              </Box>
            )}
          </CardContent>
          {side && (
            <Box
              sx={{
                p: { xs: 1, md: 2 },
                pt: { xs: 0.5, md: 2 },
                pb: { xs: 2 },
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                borderLeft: { md: '1px solid' },
                borderColor: { md: 'divider' },
              }}
            >
              {side}
            </Box>
          )}
        </Box>
        {children && (
          <>
            <Divider />
            <CardContent
              sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}
            >
              {children}
            </CardContent>
          </>
        )}
        <Divider />
        {error && error.step !== 'draw' && (
          <Alert
            severity="error"
            title={error.detail}
            onClose={() => setError(undefined)}
            sx={{ mx: 2, mt: 1.5 }}
          >
            {problem}
          </Alert>
        )}
        <CardContent
          sx={{
            display: 'flex',
            gap: 1,
            justifyContent: 'flex-end',
            alignItems: 'center',
            flexWrap: 'wrap',
            py: 1.5,
            '&:last-child': { pb: 1.5 },
          }}
        >
          {words && (
            <Box
              sx={{
                flex: { xs: '1 1 100%', md: '1 1 0' },
                minWidth: 0,
                mr: { md: 2 },
                mb: { xs: 0.5, md: 0 },
              }}
            >
              {words}
            </Box>
          )}
          {canCopyImage() && (
            <Button
              variant="outlined"
              color="inherit"
              startIcon={canShare ? undefined : <ContentCopyIcon />}
              onClick={copy}
              disabled={blocked}
              aria-label={
                canShare
                  ? copied
                    ? t('buildCard.copied', 'Copied')
                    : t('buildCard.copy', 'Copy image')
                  : undefined
              }
              sx={canShare ? { minWidth: 0, px: 1.25 } : undefined}
            >
              {canShare ? (
                copied ? (
                  <CheckRoundedIcon />
                ) : (
                  <ContentCopyIcon />
                )
              ) : copied ? (
                t('buildCard.copied', 'Copied')
              ) : (
                t('buildCard.copy', 'Copy image')
              )}
            </Button>
          )}
          <Button
            variant={canShare ? 'outlined' : 'contained'}
            color={canShare ? 'inherit' : undefined}
            startIcon={<DownloadIcon />}
            onClick={download}
            disabled={blocked}
          >
            {format === 'jpeg'
              ? t('buildCard.downloadJpg', 'Download JPG')
              : t('buildCard.download', 'Download PNG')}
          </Button>
          {canShare && (
            <Button
              variant="contained"
              startIcon={<IosShareRoundedIcon />}
              onClick={share}
              disabled={blocked}
            >
              {t('buildCard.share', 'Share')}
            </Button>
          )}
        </CardContent>
      </CardThemed>
    </ModalWrapper>
  )
}

/**
 * The place of a picture with its look picked beside it: as high whatever the picture's shape, and
 * no less than what is beside it
 */
const frameSx = {
  height: { md: '100%' },
  minHeight: { md: 'min(70vh, 700px)' },
} as const

/** Displays the rendered canvas directly without blocking preview on PNG encoding. */
function CanvasPreview({
  canvas,
  alt,
  zoomed,
  busy,
  framed,
  onZoom,
}: {
  canvas: HTMLCanvasElement
  alt: string
  zoomed: boolean
  busy: boolean
  /** whole in its place, in the middle (from tablets up) */
  framed: boolean
  /** a click zooms in on where it is, and out again */
  onZoom?: () => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  /** what to zoom in on, as fractions of the picture */
  const at = useRef<[number, number]>([0, 0])
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', alt)
    canvas.style.display = 'block'
    canvas.style.height = 'auto'
    canvas.style.borderRadius = '4px'
    host.replaceChildren(canvas)
    return () => {
      if (canvas.parentElement === host) host.removeChild(canvas)
    }
  }, [canvas, alt])
  useEffect(() => {
    const whole = framed && !zoomed
    canvas.style.width = zoomed
      ? `max(${framed ? 170 : 100}%, ${canvas.width / 2}px)`
      : whole
        ? 'auto'
        : '100%'
    canvas.style.maxWidth = whole ? '100%' : 'none'
    canvas.style.maxHeight = whole ? '100%' : 'none'
  }, [canvas, zoomed, framed])
  useEffect(() => {
    const host = hostRef.current
    if (!host || !zoomed) return
    const [x, y] = at.current
    host.scrollLeft = x * host.scrollWidth - host.clientWidth / 2
    host.scrollTop = y * host.scrollHeight - host.clientHeight / 2
  }, [zoomed])
  useEffect(() => {
    canvas.style.opacity = busy ? '0.7' : '1'
    // (a quick drawing does not dim the one before it)
    canvas.style.transition = busy ? 'opacity 150ms 300ms' : 'opacity 100ms'
  }, [canvas, busy])
  return (
    <Box
      ref={hostRef}
      dir="ltr"
      onClick={
        onZoom &&
        ((e: MouseEvent) => {
          const { left, top, width, height } = canvas.getBoundingClientRect()
          at.current = [(e.clientX - left) / width, (e.clientY - top) / height]
          onZoom()
        })
      }
      sx={{
        overflow: zoomed ? 'auto' : 'visible',
        maxHeight: zoomed ? '65vh' : undefined,
        borderRadius: 1,
        cursor: onZoom && (zoomed ? 'zoom-out' : 'zoom-in'),
        ...(framed && {
          position: { md: 'absolute' },
          inset: 0,
          maxHeight: zoomed ? { xs: '65vh', md: 'none' } : undefined,
          ...(!zoomed && {
            display: { md: 'grid' },
            gridTemplate: 'minmax(0, 1fr) / minmax(0, 1fr)',
            placeItems: 'center',
          }),
        }),
      }}
    />
  )
}

/** A name as a file name: letters and digits only ("Furina", "SandroneMityaDanica") */
export function safeName(name: string) {
  return name.replace(/[^A-Za-z0-9]+/g, '') || 'card'
}
