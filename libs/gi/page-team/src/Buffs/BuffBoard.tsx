import type { MemberPageState } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { CharacterName, MemberArt } from '@genshin-optimizer/gi/ui'
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded'
import { alpha, Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { memo, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { TILE, tileSx } from '../TeamOptimize/bento'
import { hairline, numSx, type } from '../TeamOptimize/ui'
import type { BuffEntry } from './entries'

interface Listed {
  entry: BuffEntry
  state: MemberPageState
}

/** (as many cards in a row as have room, and never one left alone in the last) */
const columnsSx = (cards: number) => {
  const columns = (count: number) => ({
    gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
  })
  return {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    ...(cards % 2 === 0 && { '@container (min-width: 680px)': columns(2) }),
    ...(cards === 3 && { '@container (min-width: 980px)': columns(3) }),
    ...(cards % 4 === 0 && { '@container (min-width: 1300px)': columns(4) }),
  }
}
/** Between cards, inside them, and the widest one or two get: a state stays near its name (px) */
const [GAP, PAD, WIDEST] = [16, 18, 680]

/**
 * Buffs by whose they are: the team's own across the top, then a card for each member, with its
 * art.
 */
export function BuffBoard<Buff extends Listed>({
  buffs,
  children,
}: {
  buffs: readonly Buff[]
  /** A buff's row */
  children: (buff: Buff) => ReactNode
}) {
  const owners = [...new Set(buffs.map(({ entry }) => entry.owner))]
  const members = owners.filter(
    (owner): owner is CharacterKey => owner !== 'team'
  )
  const cardOf = (owner: BuffEntry['owner']) => {
    const own = buffs.filter(({ entry }) => entry.owner === owner)
    return {
      on: own.filter(({ state }) => state.value).length,
      rows: own.map(children),
    }
  }
  const few = members.length === 1 || members.length === 2
  return (
    <Box
      sx={{
        containerType: 'inline-size',
        ...(few && { maxWidth: members.length * WIDEST }),
      }}
    >
      <Box sx={{ ...columnsSx(members.length), gap: `${GAP}px` }}>
        {owners.includes('team') && (
          <TeamCard columns={columnsSx(members.length)} {...cardOf('team')} />
        )}
        {members.map((owner) => (
          <MemberCard key={owner} characterKey={owner} {...cardOf(owner)} />
        ))}
      </Box>
    </Box>
  )
}

interface CardProps {
  /** How many of its buffs are on */
  on: number
  rows: ReactNode[]
}

function MemberCard({
  characterKey,
  on,
  rows,
}: CardProps & { characterKey: CharacterKey }) {
  const { gender } = useDBMeta()
  const titleId = useId()
  return (
    <Box
      component="section"
      aria-labelledby={titleId}
      sx={{
        ...tileSx,
        overflow: 'hidden',
        containerType: 'inline-size',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Portrait characterKey={characterKey} />
      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 0.25,
          minHeight: PORTRAIT - 8,
          px: `${PAD}px`,
          textShadow: '0 2px 18px rgba(0, 0, 0, .55)',
        }}
      >
        <Typography noWrap id={titleId} component="h3" sx={nameSx}>
          <CharacterName characterKey={characterKey} gender={gender} />
        </Typography>
        <OnCount on={on} />
      </Box>
      <Box
        sx={{
          position: 'relative',
          px: `${PAD}px`,
          '& > *': { py: 2.25 },
          '& > * + *': { borderTop: hairline },
        }}
      >
        {rows}
      </Box>
    </Box>
  )
}

const PORTRAIT = 136

/** The member's face, large, fading into the card */
const Portrait = memo(function Portrait({
  characterKey,
}: {
  characterKey: CharacterKey
}) {
  return (
    <>
      <MemberArt
        characterKey={characterKey}
        zoom={7.6}
        byHeight
        anchorX={0.68}
        anchorY={0.48}
        sizes="880px"
        sx={{ bottom: 'auto', height: PORTRAIT }}
      />
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          bottom: 'auto',
          height: PORTRAIT,
          background: `linear-gradient(180deg, transparent 56%, ${TILE} 100%), linear-gradient(90deg, ${alpha(TILE, 0.94)} 0%, ${alpha(TILE, 0.62)} 30%, ${alpha(TILE, 0)} 56%, ${alpha(TILE, 0)} 82%, ${alpha(TILE, 0.7)} 100%)`,
        }}
      />
    </>
  )
})

/** The team's own, its resonance and reactions: in line with the cards under it */
function TeamCard({
  columns,
  on,
  rows,
}: CardProps & { columns: ReturnType<typeof columnsSx> }) {
  const { t } = useTranslation('page_team')
  const titleId = useId()
  return (
    <Box
      component="section"
      aria-labelledby={titleId}
      sx={{ ...tileSx, gridColumn: '1 / -1', px: `${PAD}px` }}
    >
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: 1.25, height: 56 }}
      >
        <GroupsRoundedIcon sx={{ fontSize: 22, color: 'text.secondary' }} />
        <Typography
          id={titleId}
          component="h3"
          sx={{ ...nameSx, fontSize: 17 }}
        >
          {t('buffs.team', 'Team')}
        </Typography>
        <OnCount on={on} />
      </Box>
      <Box
        sx={{
          ...columns,
          columnGap: `${GAP + 2 * PAD}px`,
          rowGap: 3,
          pt: 0.25,
          pb: 2.5,
        }}
      >
        {rows}
      </Box>
    </Box>
  )
}

const nameSx = {
  fontSize: 19,
  fontWeight: 750,
  letterSpacing: '-0.02em',
  lineHeight: 1.2,
} as const

function OnCount({ on }: { on: number }) {
  const { t } = useTranslation('page_team')
  return (
    <Typography sx={{ ...type.label, ...numSx }}>
      {t('buffs.on', { defaultValue: '{{count}} on', count: on })}
    </Typography>
  )
}
