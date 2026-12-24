import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import { alpha, Box, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { chartColor } from './DamageShare'
import { formatShare } from './format'
import { MemberAvatar } from './MemberAvatar'
import { numSx, smallLabelSx } from './ui'

/** Each member's colour, as Damage share's rings have it: its element's, the other shade for a
 * second member of one element */
export function memberAccents(members: readonly CharacterKey[]) {
  const seen = new Map<string, number>()
  const accents: Partial<Record<CharacterKey, string>> = {}
  for (const ck of members) {
    const element = getCharEle(ck)
    const n = seen.get(element) ?? 0
    seen.set(element, n + 1)
    accents[ck] = chartColor(element, n)
  }
  return accents
}

/** Who deals the team's damage: one bar split by member, largest first, and its legend */
export function TeamShare({
  members,
  damage,
  total,
  accents,
  rotationTime,
}: {
  members: readonly CharacterKey[]
  damage: Partial<Record<CharacterKey, number>>
  total: number
  accents: Partial<Record<CharacterKey, string>>
  rotationTime?: number
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  if (!(total > 0)) return null
  const order = [...members].sort((a, b) => (damage[b] ?? 0) - (damage[a] ?? 0))
  return (
    <Box>
      <Typography component="p" sx={smallLabelSx}>
        {rotationTime
          ? t('teamOpt.result.dpsByMember', 'DPS by member')
          : t('teamOpt.result.damageByMember', 'Damage by member')}
      </Typography>
      <Box
        aria-hidden
        sx={{ display: 'flex', gap: '3px', height: 8, mt: 1.25 }}
      >
        {order.map((ck) => {
          const share = (damage[ck] ?? 0) / total
          return (
            share > 0 && (
              <Box
                key={ck}
                sx={{
                  flex: `${share} 1 0`,
                  minWidth: 3,
                  borderRadius: '3px',
                  bgcolor: accents[ck],
                }}
              />
            )
          )
        })}
      </Box>
      <Box
        component="ul"
        sx={{
          listStyle: 'none',
          m: 0,
          p: 0,
          mt: 1.5,
          display: 'flex',
          flexWrap: 'wrap',
          columnGap: 2.75,
          rowGap: 0.75,
        }}
      >
        {order.map((ck) => (
          <Box
            component="li"
            key={ck}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 1,
              fontSize: 13,
              color: 'text.secondary',
            }}
          >
            <Box
              component="span"
              aria-hidden
              sx={{
                width: 8,
                height: 8,
                borderRadius: '2px',
                bgcolor: accents[ck],
                flexShrink: 0,
              }}
            />
            <CharacterName characterKey={ck} gender={gender} />
            <Box
              component="span"
              sx={{ ...numSx, color: 'text.primary', fontWeight: 650 }}
            >
              {formatShare((damage[ck] ?? 0) / total)}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

/** Who deals the team's damage, as a list: each member's face, name, share and a bar, largest first */
export function TeamShareRows({
  members,
  damage,
  total,
  accents,
}: {
  members: readonly CharacterKey[]
  damage: Partial<Record<CharacterKey, number>>
  total: number
  accents: Partial<Record<CharacterKey, string>>
}) {
  const { gender } = useDBMeta()
  if (!(total > 0)) return null
  const order = [...members].sort((a, b) => (damage[b] ?? 0) - (damage[a] ?? 0))
  return (
    <Box
      component="ul"
      sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', rowGap: 1.25 }}
    >
      {order.map((ck, i) => {
        const share = (damage[ck] ?? 0) / total
        return (
          <Box
            component="li"
            key={ck}
            data-share={ck}
            sx={{
              display: 'grid',
              gridTemplateColumns: '22px minmax(0, 1fr) auto',
              alignItems: 'center',
              columnGap: 1.25,
              rowGap: 0.5,
              fontSize: 13,
              color: 'text.secondary',
              transition: 'color .15s',
              '&:hover': { color: 'text.primary' },
              '&:hover .share-bar': {
                filter: 'brightness(1.35) saturate(1.2)',
              },
            }}
          >
            <MemberAvatar characterKey={ck} size={22} />
            <Box
              component="span"
              sx={{
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              <CharacterName characterKey={ck} gender={gender} />
            </Box>
            <Box
              component="span"
              sx={{ ...numSx, color: 'text.primary', fontWeight: 650 }}
            >
              {formatShare(share)}
            </Box>
            <Box
              aria-hidden
              sx={{
                gridColumn: '2 / -1',
                height: 4,
                borderRadius: 1,
                overflow: 'hidden',
                bgcolor: alpha(giTokens.parchment, 0.08),
              }}
            >
              <Box
                className="share-bar"
                sx={{
                  height: '100%',
                  width: `${Math.min(1, Math.max(0, share)) * 100}%`,
                  borderRadius: 1,
                  bgcolor: accents[ck],
                  transformOrigin: 'left',
                  transition:
                    'width .45s cubic-bezier(.2, .7, .2, 1), filter .15s',
                  '@keyframes teamShareGrow': {
                    from: { transform: 'scaleX(0)' },
                    to: { transform: 'scaleX(1)' },
                  },
                  animation: `teamShareGrow .8s cubic-bezier(.2, .7, .2, 1) ${180 + i * 90}ms both`,
                  '@media (prefers-reduced-motion: reduce)': {
                    animation: 'none',
                    transition: 'none',
                  },
                }}
              />
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}
