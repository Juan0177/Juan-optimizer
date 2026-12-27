import { useBoolState } from '@genshin-optimizer/common/react-util'
import { setBuffsByHand } from '@genshin-optimizer/engine/team'
import {
  TeamCharacterContext,
  useDatabase,
  useDBMeta,
} from '@genshin-optimizer/gi/db-ui'
import { buffStateName, CharacterName } from '@genshin-optimizer/gi/ui'
import { Box, ButtonBase } from '@mui/material'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { BuffIcon, BuffSource } from '../../../../Buffs/BuffRow'
import { TeamBuffsDialog } from '../../../../Buffs/TeamBuffsDialog'
import type { PageBuff } from '../../../../Buffs/usePageBuffs'
import { usePageBuffsByHand } from '../../../../Buffs/usePageBuffs'
import { focusSx } from '../../../../TeamOptimize/ui'
import { SettingsCard, SettingsCardButton } from './SettingsCard'

/** The team's buffs for this character: those changed by hand, and the way to set them */
export default function TeamBuffsCard({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation(['page_team', 'common'])
  const [show, onShow, onHide] = useBoolState()
  const byHand = usePageBuffsByHand()
  return (
    <>
      <TeamBuffsDialog open={show} onClose={onHide} />
      <SettingsCard
        title={t('teamBuffs.title', 'Team buffs')}
        info={t(
          'teamBuffs.cardInfo',
          'The buffs this character’s target counts, to set yourself. They count on this character’s own pages only.'
        )}
        summary={
          byHand.length
            ? t('teamBuffs.changed', {
                defaultValue: '{{count}} changed',
                count: byHand.length,
              })
            : undefined
        }
        action={
          <SettingsCardButton onClick={onShow} disabled={disabled}>
            {t('common:edit')}
          </SettingsCardButton>
        }
      >
        {!!byHand.length && (
          <Box sx={{ display: 'grid', gap: 0.75 }}>
            {byHand.map((buff) => (
              <ByHand key={buff.entry.key} {...buff} disabled={disabled} />
            ))}
          </Box>
        )}
      </SettingsCard>
    </>
  )
}

function ByHand({ entry, state, disabled }: PageBuff & { disabled: boolean }) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const {
    teamId,
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const { value } = state
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        minHeight: 24,
        fontSize: 13,
      }}
    >
      <BuffIcon entry={entry} on={!!value} small />
      <Box sx={{ flexGrow: 1, minWidth: 0, lineHeight: 1.35 }}>
        {entry.owner !== 'team' && (
          <Box component="span" sx={{ color: 'text.secondary', mr: 0.625 }}>
            <CharacterName characterKey={entry.owner} gender={gender} />
          </Box>
        )}
        <BuffSource entry={entry} />
      </Box>
      <Box component="span" sx={{ flexShrink: 0, fontWeight: 600 }}>
        {!value
          ? t('buffState.off', 'Off')
          : entry.states.length > 1
            ? buffStateName(entry.states, value)
            : t('buffState.on', 'On')}
      </Box>
      <ButtonBase
        disabled={disabled}
        onClick={() =>
          setBuffsByHand(database, teamId, characterKey, [
            { ref: entry.ref, value: undefined },
          ])
        }
        sx={{
          flexShrink: 0,
          px: 0.5,
          minHeight: 24,
          borderRadius: 0.5,
          fontSize: 12,
          fontWeight: 550,
          color: 'primary.main',
          '&:hover': { textDecoration: 'underline' },
          ...focusSx,
        }}
      >
        {t('buffState.reset', 'Reset')}
      </ButtonBase>
    </Box>
  )
}
