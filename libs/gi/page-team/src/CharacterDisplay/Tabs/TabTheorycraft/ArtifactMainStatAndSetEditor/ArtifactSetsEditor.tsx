import { CardThemed } from '@genshin-optimizer/common/ui'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { getArtSheet } from '@genshin-optimizer/gi/sheets'
import { ArtifactSetAutocomplete } from '@genshin-optimizer/gi/ui'
import { Stack } from '@mui/material'
import { useCallback, useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildTcContext } from '../../../../BuildTcContext'
import { ArtifactSetEditor } from './ArtifactSetEditor'

export function ArtifactSetsEditor({
  disabled = false,
  compact = false,
}: {
  disabled?: boolean
  compact?: boolean
}) {
  const { t } = useTranslation(['page_team', 'page_character'])
  const {
    buildTc: {
      artifact: { sets: artSet },
    },
    setBuildTc,
  } = useContext(BuildTcContext)
  const setSet = useCallback(
    (setKey: ArtifactSetKey | '') => {
      if (!setKey) return
      setBuildTc((buildTc) => {
        buildTc.artifact.sets[setKey] = Number.parseInt(
          Object.keys(getArtSheet(setKey).setEffects)[0]
        ) as 1 | 2 | 4
      })
    },
    [setBuildTc]
  )

  const remaining = 5 - Object.values(artSet).reduce((a, b) => a + b, 0)

  const picker = (
    <ArtifactSetAutocomplete
      artSetKey=""
      setArtSetKey={setSet}
      label={
        compact
          ? t('teamOpt.directStats.addSet', 'Add artifact set')
          : t('page_character:tabTheorycraft.newSet', 'New Artifact Set')
      }
      size={compact ? 'small' : undefined}
      blurOnSelect
      getOptionDisabled={({ key }) =>
        key in artSet ||
        !key ||
        Object.keys(getArtSheet(key).setEffects).every(
          (n) => Number.parseInt(n) > remaining
        )
      }
      disabled={disabled || (compact && remaining === 0)}
    />
  )

  return (
    <Stack spacing={1} sx={{ flexGrow: 1 }}>
      {Object.keys(artSet).map((setKey) => (
        <ArtifactSetEditor
          key={setKey}
          setKey={setKey as ArtifactSetKey}
          remaining={remaining}
          disabled={disabled}
          compact={compact}
        />
      ))}
      {compact ? (
        picker
      ) : (
        <CardThemed bgt="light" sx={{ flexGrow: 1, overflow: 'visible' }}>
          {picker}
        </CardThemed>
      )}
    </Stack>
  )
}
