// use client due to hydration difference between client rendering and server in translation
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  MainStatKey,
} from '@genshin-optimizer/gi/consts'
import { Translate } from '@genshin-optimizer/gi/i18n'
import { useTranslation } from 'react-i18next'

export function ArtifactSetSlotName({
  setKey,
  slotKey,
}: {
  setKey: ArtifactSetKey
  slotKey: ArtifactSlotKey
}) {
  return (
    <Translate ns={`artifact_${setKey}_gen`} key18={`pieces.${slotKey}.name`} />
  )
}

export function ArtifactSetName({ setKey }: { setKey: ArtifactSetKey }) {
  return <Translate ns="artifactNames_gen" key18={setKey} />
}

export function ArtifactSlotName({ slotKey }: { slotKey: ArtifactSlotKey }) {
  return <Translate ns="artifact" key18={`slotName.${slotKey}`} />
}

/** A piece shown only as its picture: its set, then its main stat */
export function useArtifactAlt({
  setKey,
  mainStatKey,
}: {
  setKey?: ArtifactSetKey | ''
  mainStatKey?: MainStatKey | ''
} = {}) {
  const { t } = useTranslation(['artifactNames_gen', 'statKey_gen'], {
    useSuspense: false,
  })
  return [
    setKey && t(`artifactNames_gen:${setKey}`),
    mainStatKey && t(`statKey_gen:${mainStatKey}`),
  ]
    .filter(Boolean)
    .join(', ')
}
