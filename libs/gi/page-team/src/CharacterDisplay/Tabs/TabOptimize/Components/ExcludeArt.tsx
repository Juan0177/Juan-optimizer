import { useBoolState } from '@genshin-optimizer/common/react-util'
import {
  TeamCharacterContext,
  useDatabase,
  useOptConfig,
} from '@genshin-optimizer/gi/db-ui'
import SettingsIcon from '@mui/icons-material/Settings'
import { useContext } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { ExcludedArtsDialog } from '../../../../TeamOptimize/ExcludedArtifacts'
import { SettingsCardButton, SwitchRow } from './SettingsCard'

/** Whether the character's list of excluded artifacts counts, and the list itself */
export default function ExcludeArt({
  excludedTotal,
  disabled = false,
}: {
  excludedTotal: string
  disabled?: boolean
}) {
  const { t } = useTranslation('page_character_optimize')
  const database = useDatabase()
  const {
    teamChar: { optConfigId },
  } = useContext(TeamCharacterContext)
  const { artExclusion, useExcludedArts } = useOptConfig(optConfigId)!
  const [show, onOpen, onClose] = useBoolState(false)
  // (artifacts deleted since are not shown)
  const excluded = artExclusion.filter((id) => database.arts.get(id))
  const set = (artExclusion: string[], useExcludedArts: boolean) =>
    database.optConfigs.set(optConfigId, { artExclusion, useExcludedArts })
  /** (a change of the list puts it to use) */
  const change = (next: string[]) => {
    set(next, false)
    return () => set(artExclusion, useExcludedArts)
  }
  return (
    <>
      <ExcludedArtsDialog
        open={show}
        onClose={onClose}
        excluded={excluded}
        exclude={(ids) => change([...new Set([...excluded, ...ids])])}
        putBack={(ids) => {
          const back = new Set(ids)
          return change(excluded.filter((id) => !back.has(id)))
        }}
        info={t(
          'excludeArt.info',
          'Searches for this character’s builds never use these, here and in Team optimize.'
        )}
      />
      {/* "on" = the exclusion list is applied (useExcludedArts is the opposite) */}
      <SwitchRow
        label={t('settings.useExcluded')}
        hint={
          !excluded.length ? (
            t('settings.excludedNone')
          ) : useExcludedArts ? (
            <Trans t={t} i18nKey="excludeArt.usingNum">
              Using {{ totalStr: excludedTotal } as any} excluded artifacts
            </Trans>
          ) : (
            t('settings.excludedSkip', { count: excluded.length })
          )
        }
        checked={!!excluded.length && !useExcludedArts}
        onChange={() =>
          database.optConfigs.set(optConfigId, {
            useExcludedArts: !useExcludedArts,
          })
        }
        disabled={disabled || !excluded.length}
        extra={
          <SettingsCardButton
            startIcon={<SettingsIcon />}
            onClick={onOpen}
            disabled={disabled}
          >
            {t('settings.manage')}
          </SettingsCardButton>
        }
      />
    </>
  )
}
