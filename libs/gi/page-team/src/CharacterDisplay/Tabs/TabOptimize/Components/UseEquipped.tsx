import { useBoolState } from '@genshin-optimizer/common/react-util'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import {
  CharacterContext,
  TeamCharacterContext,
  useDatabase,
  useOptConfig,
  useTeammateArtifactIds,
} from '@genshin-optimizer/gi/db-ui'
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArtifactOwnersDialog,
  useArtifactOwners,
} from '../../../../TeamOptimize/OtherCharsChooser'
import {
  countOf,
  SettingsCard,
  SettingsCardButton,
  SummaryList,
  SummaryRow,
} from './SettingsCard'

/** Which other characters' equipped artifacts the searches can use */
export default function UseEquipped({
  disabled = false,
  allowListTotal,
}: {
  disabled?: boolean
  allowListTotal: string
}) {
  const { t } = useTranslation('page_character_optimize')
  const database = useDatabase()
  const {
    teamId,
    teamChar: { optConfigId },
  } = useContext(TeamCharacterContext)
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const { excludedLocations, useTeammateBuild } = useOptConfig(optConfigId)!
  const [show, onOpen, onClose] = useBoolState(false)
  const teammateArts = useTeammateArtifactIds()
  const owners = useArtifactOwners(
    useMemo(() => new Set([charKeyToLocCharKey(characterKey)]), [characterKey]),
    // (left out by the artifact pool, whoever is ticked here)
    useMemo(
      () => (useTeammateBuild ? undefined : new Set(teammateArts)),
      [useTeammateBuild, teammateArts]
    )
  )
  const allowed = owners.filter(
    (o) => !excludedLocations.includes(o.location)
  ).length
  const allowedText = (str: string) =>
    countOf(
      str,
      (cur, tot) => t('settings.ofAllowed', { cur, tot }),
      (tot) => t('settings.allAllowed', { tot })
    )
  return (
    <>
      <SettingsCard
        title={t('excludeChar.title')}
        action={
          <SettingsCardButton onClick={onOpen} disabled={disabled}>
            {t('artSetConfig.edit')}
          </SettingsCardButton>
        }
      >
        <SummaryList>
          <SummaryRow
            label={t('excludeChar.chars')}
            value={
              owners.length
                ? allowedText(
                    allowed === owners.length
                      ? `${allowed}`
                      : `${allowed}/${owners.length}`
                  )
                : t('excludeChar.noOwners', 'No one else wears any')
            }
          />
          <SummaryRow
            label={t('excludeChar.artis')}
            value={allowedText(allowListTotal)}
          />
        </SummaryList>
      </SettingsCard>
      {show && (
        <ArtifactOwnersDialog
          teamId={teamId}
          owners={owners}
          notFrom={excludedLocations}
          setNotFrom={(excludedLocations) =>
            database.optConfigs.set(optConfigId, { excludedLocations })
          }
          info={t(
            'excludeChar.info',
            'The searches can use the artifacts equipped on the ticked characters. A character who gets artifacts later starts ticked.'
          )}
          onClose={onClose}
        />
      )}
    </>
  )
}
