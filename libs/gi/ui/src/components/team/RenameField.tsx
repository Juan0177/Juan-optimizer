import { giTokens } from '@genshin-optimizer/gi/theme'
import type { SxProps, Theme } from '@mui/material'
import { InputBase } from '@mui/material'
import { useRef, useState } from 'react'

/** A name typed in its place: Enter and leaving the field keep it, Escape doesn't */
export function RenameField({
  name,
  label,
  placeholder,
  onDone,
  sx,
}: {
  name: string
  label: string
  placeholder?: string
  /** The name typed (undefined: as it was), and whether a key ended it: the focus is then nowhere */
  onDone: (name: string | undefined, byKey: boolean) => void
  sx?: SxProps<Theme>
}) {
  const [typed, setTyped] = useState(name)
  // (the browser takes the focus off a field that goes away)
  const ended = useRef(false)
  const end = (keep: boolean, byKey: boolean) => {
    if (ended.current) return
    ended.current = true
    const next = typed.trim()
    onDone(keep && next !== name ? next : undefined, byKey)
  }
  return (
    <InputBase
      autoFocus
      value={typed}
      placeholder={placeholder}
      inputProps={{ 'aria-label': label, enterKeyHint: 'done' }}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setTyped(e.target.value)}
      onBlur={() => end(true, false)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key !== 'Enter' && e.key !== 'Escape') return
        // (a dialog around it stays open)
        e.stopPropagation()
        e.preventDefault()
        end(e.key === 'Enter', true)
      }}
      sx={[
        {
          flexGrow: 1,
          minWidth: 0,
          height: 30,
          px: 1,
          borderRadius: 1,
          border: `1px solid ${giTokens.hairlineStrong}`,
          bgcolor: giTokens.panelDark,
          '&.Mui-focused': { borderColor: giTokens.gold },
          '& input': { p: 0, height: '100%' },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  )
}
