import { useBoolState } from '@genshin-optimizer/common/react-util'
import { TeamCharacterContext } from '@genshin-optimizer/gi/db-ui'
import type { SxProps, Theme } from '@mui/material'
import { Box, Link } from '@mui/material'
import type { ReactNode } from 'react'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import type { RotationTargetInfo } from '../CharacterDisplay/RotationTarget'
import {
  useMemberName,
  useRotationTarget,
} from '../CharacterDisplay/RotationTarget'
import { focusSx, type } from '../TeamOptimize/ui'
import { TeamBuffsDialog } from './TeamBuffsDialog'
import { usePageBuffsByHand, useResetBuffs } from './usePageBuffs'

/** Which buffs a character's figures have, and the way to set them by hand */
export function BuffsFrom({ sx }: { sx?: SxProps<Theme> }) {
  const { t } = useTranslation('page_team')
  const { teamId } = useContext(TeamCharacterContext)
  const [open, onOpen, onClose] = useBoolState()
  const byHand = usePageBuffsByHand().length
  const reset = useResetBuffs()
  const { text, link, page } = useSource(useRotationTarget()?.buffsFrom)
  return (
    <>
      <TeamBuffsDialog open={open} onClose={onClose} />
      <Box
        sx={[
          { ...type.label, lineHeight: '20px' },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
      >
        {text}{' '}
        {!!byHand &&
          `${t('stats.setByHand', {
            defaultValue: '{{count}} set by hand.',
            count: byHand,
          })} `}
        {page && (
          <>
            <Link component={RouterLink} to={`/teams/${teamId}/${page}`}>
              {link}
            </Link>
            {' · '}
          </>
        )}
        <TextButton onClick={onOpen}>
          {t('stats.changeBuffs', 'Change buffs')}
        </TextButton>
        {!!byHand && (
          <>
            {' · '}
            <TextButton onClick={reset}>
              {t('buffState.reset', 'Reset')}
            </TextButton>
          </>
        )}
      </Box>
    </>
  )
}

/** What the figures have their buffs from, and the way there where it is another page */
function useSource(from: RotationTargetInfo['buffsFrom']): {
  text: ReactNode
  link?: ReactNode
  page?: 'kqm' | 'optimize'
} {
  const { t } = useTranslation('page_team')
  const name = useMemberName()
  switch (from) {
    case 'rotation':
      return {
        text: t('stats.fromRotation', {
          defaultValue:
            'With the buffs most of {{name}}’s hits have in your rotation.',
          name,
        }),
      }
    case 'kqm':
      return {
        text: t('stats.fromKqm', 'With the buffs of the team’s KQM rotation.'),
        link: t('stats.openKqm', 'Open it'),
        page: 'kqm',
      }
    case 'standard':
      return {
        text: t(
          'stats.fromStandard',
          'With the buffs of a standard rotation for this team.'
        ),
        link: t('stats.writeOwn', 'Write its own'),
        page: 'optimize',
      }
    case 'switches':
      return {
        text: t(
          'stats.fromSwitches',
          'With the buffs set for the attacks on Team optimize.'
        ),
        link: t('stats.openTeamOpt', 'Open it'),
        page: 'optimize',
      }
    default:
      return {
        text: t('stats.fromNone', 'With only the buffs that are always on.'),
        link: t('stats.write', 'Write a rotation'),
        page: 'optimize',
      }
  }
}

function TextButton({
  onClick,
  children,
}: {
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Link
      component="button"
      type="button"
      onClick={onClick}
      sx={{
        font: 'inherit',
        verticalAlign: 'baseline',
        borderRadius: 0.5,
        ...focusSx,
      }}
    >
      {children}
    </Link>
  )
}
