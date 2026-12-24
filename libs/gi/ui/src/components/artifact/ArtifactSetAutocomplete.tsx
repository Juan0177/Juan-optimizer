import type { GeneralAutocompleteProps } from '@genshin-optimizer/common/ui'
import {
  GeneralAutocomplete,
  ImgIcon,
  OptionGroup,
} from '@genshin-optimizer/common/ui'
import { artifactDefIcon } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactRarity,
  ArtifactSetKey,
} from '@genshin-optimizer/gi/consts'
import { setKeysByRarities } from '@genshin-optimizer/gi/util'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { SetPickerPaper } from './ArtifactSetOrderToggle'
import { sortSetsBy, useArtifactSetOrder } from './artifactSortByRarityAndName'

export function ArtifactSetAutocomplete({
  artSetKey,
  setArtSetKey,
  label = '',
  ...props
}: {
  artSetKey: ArtifactSetKey | ''
  setArtSetKey: (key: ArtifactSetKey | '') => void
} & Omit<
  GeneralAutocompleteProps<ArtifactSetKey | ''>,
  'options' | 'valueKey' | 'onChange' | 'toImg' | 'groupBy' | 'renderGroup'
>) {
  const { t } = useTranslation(['artifact', 'artifactNames_gen'])
  label = label ? label : t('artifact:autocompleteLabels.set')
  const order = useArtifactSetOrder()

  const options = useMemo(
    () =>
      Object.entries(setKeysByRarities)
        .flatMap(([rarity, sets]) =>
          sets.map((set) => ({
            key: set,
            label: t(`artifactNames_gen:${set}`),
            grouper: +rarity as ArtifactRarity,
          }))
        )
        .sort(sortSetsBy(order)),
    [t, order]
  )

  const toImg = useCallback(
    (key: ArtifactSetKey | '') =>
      key ? <ImgIcon src={artifactDefIcon(key)} size={2} /> : undefined,
    []
  )
  const onChange = useCallback(
    (k: ArtifactSetKey | '' | null) => setArtSetKey(k ?? ''),
    [setArtSetKey]
  )
  return (
    <GeneralAutocomplete
      options={options}
      valueKey={artSetKey}
      onChange={onChange}
      toImg={toImg}
      label={label}
      PaperComponent={SetPickerPaper}
      groupBy={(option) => option.grouper?.toString() ?? ''}
      renderGroup={({ key, group, children }) => (
        <OptionGroup key={key} title={`${group}★`}>
          {children}
        </OptionGroup>
      )}
      {...props}
    />
  )
}
