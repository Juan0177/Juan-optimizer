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
}: {
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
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

  return (
    <Stack spacing={1}>
      {Object.keys(artSet).map((setKey) => (
        <ArtifactSetEditor
          key={setKey}
          setKey={setKey as ArtifactSetKey}
          remaining={remaining}
          disabled={disabled}
        />
      ))}
      <ArtifactSetAutocomplete
        artSetKey=""
        setArtSetKey={setSet}
        label={t('teamOpt.directStats.addSet', 'Add artifact set')}
        size="small"
        blurOnSelect
        getOptionDisabled={({ key }) =>
          key in artSet ||
          !key ||
          Object.keys(getArtSheet(key).setEffects).every(
            (n) => Number.parseInt(n) > remaining
          )
        }
        disabled={disabled || remaining === 0}
      />
    </Stack>
  )
}
