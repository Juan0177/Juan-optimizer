import { Alert } from '@mui/material'
import { Trans, useTranslation } from 'react-i18next'

export function EquippedBuildInfoAlert() {
  const { t } = useTranslation('page_team')
  return (
    <Alert severity="info">
      <Trans t={t} i18nKey="buildInfo.equipped">
        This is the build currently equipped to your character, this represents
        in-game equipment and is persistent outside of the Loadout.
      </Trans>
    </Alert>
  )
}
export function BuildInfoAlert() {
  const { t } = useTranslation('page_team')
  return (
    <Alert severity="info">
      <Trans t={t} i18nKey="buildInfo.build">
        A <strong>Build</strong> is comprised of a weapon and 5 artifacts.
      </Trans>
    </Alert>
  )
}

export function TCBuildInfoAlert() {
  const { t } = useTranslation('page_team')
  return (
    <Alert severity="info">
      <Trans t={t} i18nKey="buildInfo.tcbuild">
        A <strong>Theorycraft Build</strong> allows defining a build by raw
        stats.
      </Trans>
    </Alert>
  )
}
