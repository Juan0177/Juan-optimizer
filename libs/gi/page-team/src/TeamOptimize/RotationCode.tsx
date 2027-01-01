import { LeftToRight } from '@genshin-optimizer/common/ui'
import {
  type RotationMember,
  rotationSpans,
} from '@genshin-optimizer/engine/sim'
import { alpha, Box, useTheme } from '@mui/material'
import {
  type ChangeEvent,
  type ClipboardEvent,
  type ReactNode,
  type Ref,
  useMemo,
} from 'react'
import { laneColor } from './RotationTimeline'
import { tokens } from './ui'

/**
 * The rotation's type: one monospace face, roomy lines (the text and its colours must match).
 * Every font setting is set here, not inherited: one inherited by the painted copy only (the
 * page's tabular numbers) shapes its glyphs a little wider on Windows, which wraps its lines
 * earlier than the text area's and puts the caret a few letters off on the second line.
 */
const CODE = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: 14.5,
  fontWeight: 400,
  fontStyle: 'normal',
  fontVariant: 'normal',
  fontFeatureSettings: 'normal',
  fontKerning: 'none',
  textRendering: 'auto',
  textTransform: 'none',
  wordSpacing: 'normal',
  lineHeight: 1.8,
  letterSpacing: 0,
  padding: '10px 14px',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'break-word',
  wordBreak: 'normal',
  tabSize: 2,
} as const

/** Above this length, render plain text instead of thousands of coloured spans */
const MAX_HIGHLIGHT_CHARS = 15_000

const SPAN_CLASS: Record<string, string | undefined> = {
  separator: 'rc-sep',
  wait: 'rc-wait',
  note: 'rc-note',
  condition: 'rc-cond',
  unknown: 'rc-unk',
}

/**
 * The rotation as code: a plain text area over a copy of its text in colour (the area's own text
 * is transparent, so the caret, selection, undo and typing are the browser's). Both share one
 * box model, so the colours sit exactly under the letters.
 */
export function RotationCode({
  value,
  onChange,
  names,
  placeholder,
  label,
  minRows = 2,
  autoFocus,
  active,
  inputRef,
  onFocus,
  onPaste,
  readOnly,
}: {
  value: string
  onChange: (value: string) => void
  names: readonly RotationMember[]
  placeholder?: string
  label: string
  minRows?: number
  autoFocus?: boolean
  /** Where the quick row inserts: marked even when the focus is on a chip */
  active?: boolean
  inputRef?: Ref<HTMLTextAreaElement>
  onFocus?: () => void
  onPaste?: (e: ClipboardEvent<HTMLTextAreaElement>) => void
  /** Shown to read and copy, not to type in (a preview) */
  readOnly?: boolean
}) {
  const theme = useTheme()
  const memberColors = useMemo(
    () =>
      new Map(
        names.map((n) => [n.characterKey, laneColor(theme, n.characterKey)])
      ),
    [theme, names]
  )
  const spans = useMemo(
    () =>
      value.length > MAX_HIGHLIGHT_CHARS
        ? undefined
        : rotationSpans(value, names),
    [value, names]
  )
  const painted = useMemo(() => {
    if (!spans) return `${value}\u200B`
    const out: ReactNode[] = []
    let at = 0
    for (const span of spans) {
      if (span.from > at) out.push(value.slice(at, span.from))
      const slice = value.slice(span.from, span.to)
      if (span.kind === 'member') {
        const color = span.characterKey
          ? (memberColors.get(span.characterKey) ??
            laneColor(theme, span.characterKey))
          : undefined
        out.push(
          <span key={span.from} style={color ? { color } : undefined}>
            {slice}
          </span>
        )
      } else {
        const className = SPAN_CLASS[span.kind]
        out.push(
          className ? (
            <span key={span.from} className={className}>
              {slice}
            </span>
          ) : (
            slice
          )
        )
      }
      at = span.to
    }
    if (at < value.length) out.push(value.slice(at))
    // (a last empty line still takes its height)
    out.push('\u200B')
    return out
  }, [spans, value, memberColors, theme])
  return (
    <LeftToRight>
      {' '}
      <Box
        sx={(theme) => ({
          position: 'relative',
          borderRadius: tokens.radius.inset,
          bgcolor: alpha(theme.palette.common.black, 0.22),
          boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.text.primary, active ? 0.16 : 0.08)}`,
          transition: 'box-shadow .15s',
          '&:hover': {
            boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.text.primary, 0.2)}`,
          },
          '&:focus-within': {
            boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.primary.main, 0.7)}, 0 0 0 3px ${alpha(theme.palette.primary.main, 0.16)}`,
          },
          '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
        })}
      >
        <Box
          aria-hidden
          sx={(t) => ({
            ...CODE,
            minHeight: `calc(${minRows} * ${CODE.lineHeight}em + 20px)`,
            color: 'text.primary',
            pointerEvents: 'none',
            userSelect: 'none',
            // (its letters stay under the text area's, also on a right-to-left page)
            '& span': { unicodeBidi: 'normal' },
            '& .rc-sep': { color: alpha(t.palette.text.primary, 0.32) },
            '& .rc-wait': { color: alpha(t.palette.text.primary, 0.55) },
            // (no italic: the text area under it is upright, and italic glyphs can be wider)
            '& .rc-note': { color: alpha(t.palette.text.primary, 0.4) },
            '& .rc-cond': { color: t.palette.info.main },
            '& .rc-unk': {
              color: t.palette.warning.main,
              textDecoration: 'underline wavy',
              textDecorationColor: alpha(t.palette.warning.main, 0.7),
              textUnderlineOffset: '4px',
            },
          })}
        >
          {painted}
        </Box>
        <Box
          component="textarea"
          ref={inputRef}
          value={value}
          placeholder={placeholder}
          autoFocus={autoFocus}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label={label}
          readOnly={readOnly}
          onFocus={onFocus}
          onPaste={onPaste}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
            onChange(e.target.value)
          }
          sx={(theme) => ({
            ...CODE,
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            m: 0,
            border: 0,
            outline: 0,
            resize: 'none',
            overflow: 'hidden',
            background: 'transparent',
            color: 'transparent',
            caretColor: theme.palette.text.primary,
            '&::placeholder': {
              color: theme.palette.text.secondary,
              opacity: 0.5,
            },
            '&::selection': {
              background: alpha(theme.palette.primary.main, 0.28),
            },
          })}
        />
      </Box>
    </LeftToRight>
  )
}
