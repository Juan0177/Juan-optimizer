import { SuspenseTooltip } from '@genshin-optimizer/common/ui'
import { Box } from '@mui/material'
import { useMemo } from 'react'
import { BuffIcon, BuffSource, BuffTip } from '../Buffs/BuffRow'
import type { BuffEntry, BuffGroup } from '../Buffs/entries'

/** What the line-up itself gives: its resonances, Moonsign and Hexerei, each told on hover */
export function LineupEffects({ groups }: { groups: readonly BuffGroup[] }) {
  const effects = useMemo(() => {
    const team = groups.find(({ owner }) => owner === 'team')?.entries ?? []
    // (a resonance can have a part that is always on and one with a switch)
    const once = new Map<string, BuffEntry>()
    for (const entry of team)
      if (!entry.ref || entry.element) {
        const key = entry.element ?? entry.key
        if (!once.has(key)) once.set(key, entry)
      }
    return [...once.values()]
  }, [groups])
  if (!effects.length) return null
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1.75,
        rowGap: 0.25,
        minWidth: 0,
      }}
    >
      {effects.map((entry) => (
        <SuspenseTooltip
          key={entry.key}
          arrow
          enterTouchDelay={0}
          leaveTouchDelay={8000}
          title={<BuffTip entry={entry} />}
        >
          <Box
            component="span"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.75,
              fontSize: 13,
              fontWeight: 550,
              color: 'text.secondary',
              cursor: 'help',
              '&:hover': { color: 'text.primary' },
            }}
          >
            <BuffIcon entry={entry} on small />
            <span>
              {/* (a resonance as the Teams list names it) */}
              {entry.element ? entry.title : <BuffSource entry={entry} />}
            </span>
          </Box>
        </SuspenseTooltip>
      ))}
    </Box>
  )
}
