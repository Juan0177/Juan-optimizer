import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { CharacterContext, useCharacter } from '@genshin-optimizer/gi/db-ui'
import { Skeleton } from '@mui/material'
import { Suspense, useId, useMemo } from 'react'
import { DataContext } from '../../../context'
import { useCharData } from '../../../hooks/useCharData'
import { Content } from './Content'

/** A character's levels, gear, saved builds and teams */
export function CharacterEditor({
  characterKey,
  onClose,
}: {
  characterKey: CharacterKey
  onClose: () => void
}) {
  const titleId = useId()
  return (
    <ModalWrapper
      open
      onClose={onClose}
      aria-labelledby={titleId}
      // (its gear three in a row)
      containerProps={{ maxWidth: false, sx: { p: 1, maxWidth: 1288 } }}
    >
      <CardThemed>
        <Suspense fallback={<Loading />}>
          <WithData
            key={characterKey}
            characterKey={characterKey}
            titleId={titleId}
            onClose={onClose}
          />
        </Suspense>
      </CardThemed>
    </ModalWrapper>
  )
}

const Loading = () => (
  <Skeleton variant="rectangular" width="100%" height={800} />
)

function WithData({
  characterKey,
  titleId,
  onClose,
}: {
  characterKey: CharacterKey
  titleId: string
  onClose: () => void
}) {
  const character = useCharacter(characterKey)
  const teamData = useCharData(characterKey)
  const data = teamData?.[characterKey]?.target
  const characterContext = useMemo(
    () => character && { character },
    [character]
  )
  const dataContext = useMemo(
    () => teamData && data && { data, teamData, compareData: undefined },
    [data, teamData]
  )
  if (!characterContext || !dataContext) return <Loading />
  return (
    <CharacterContext.Provider value={characterContext}>
      <DataContext.Provider value={dataContext}>
        <Content titleId={titleId} onClose={onClose} />
      </DataContext.Provider>
    </CharacterContext.Provider>
  )
}
