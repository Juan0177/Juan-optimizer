import { artifactAsset } from '@genshin-optimizer/gi/assets'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { ArtifactSetName, ArtifactSetTooltip } from '@genshin-optimizer/gi/ui'
import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { numSx, type } from './TeamOptimize/ui'

/** The sets at least two of the pieces share, the most pieces first */
export function wornSets(
  pieces: Iterable<{ setKey: ArtifactSetKey } | undefined>
): [ArtifactSetKey, number][] {
  const count = new Map<ArtifactSetKey, number>()
  for (const piece of pieces)
    if (piece) count.set(piece.setKey, (count.get(piece.setKey) ?? 0) + 1)
  return [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])
}

/** The sets of a build, each with its effect; `none` when it has none */
export function BuildSets({
  sets,
  none,
}: {
  sets: readonly [ArtifactSetKey, number][]
  none?: ReactNode
}) {
  if (!sets.length)
    return none ? <Typography sx={type.label}>{none}</Typography> : null
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        columnGap: 2,
        rowGap: 0.25,
        minWidth: 0,
      }}
    >
      {sets.map(([setKey, n]) => (
        <SetLine key={setKey} setKey={setKey} n={n} />
      ))}
    </Box>
  )
}

/** A set a build wears: its flower, how much of it counts and its name; its effects on hover */
export function SetLine({ setKey, n }: { setKey: ArtifactSetKey; n: number }) {
  return (
    <ArtifactSetTooltip setKey={setKey} numInSet={n}>
      <Box
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.875,
          minWidth: 0,
          maxWidth: '100%',
        }}
      >
        <Box
          component="img"
          src={artifactAsset(setKey, 'flower')}
          alt=""
          sx={{ width: 18, height: 18, flexShrink: 0 }}
        />
        <Typography sx={{ ...type.label, ...numSx, lineHeight: 1.35 }}>
          <Box component="span" sx={{ fontWeight: 650, color: 'text.primary' }}>
            {n >= 4 ? 4 : 2}×
          </Box>{' '}
          <ArtifactSetName setKey={setKey} />
        </Typography>
      </Box>
    </ArtifactSetTooltip>
  )
}
