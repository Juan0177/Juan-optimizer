import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import {
  CardThemed,
  EmptyState,
  ModalWrapper,
} from '@genshin-optimizer/common/ui'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import {
  ARTIFACT_CARD_HEIGHT,
  GEAR_CARD_WIDTH,
  ArtifactCard,
  useDeleteGear,
} from '@genshin-optimizer/gi/ui'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import { Box, IconButton, Typography } from '@mui/material'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

export default function DupModal({
  setArtifactIdToEdit,
  show,
  onHide,
}: {
  setArtifactIdToEdit: (id: string | undefined) => void
  show: boolean
  onHide: () => void
}) {
  const { t } = useTranslation(['artifact', 'ui'])
  return (
    <ModalWrapper open={show} onClose={onHide} aria-label={t('showDup')}>
      <CardThemed sx={{ p: { xs: 1.5, sm: 2 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
          <Typography component="h2" variant="h6" sx={{ flexGrow: 1 }}>
            {t('showDup')}
          </Typography>
          <IconButton onClick={onHide} aria-label={t('ui:close', 'Close')}>
            <CloseRoundedIcon />
          </IconButton>
        </Box>
        <Duplicates setArtifactIdToEdit={setArtifactIdToEdit} />
      </CardThemed>
    </ModalWrapper>
  )
}

/** The artifacts there are more than one of, the worn ones first in each group */
function duplicateGroups(database: ArtCharDatabase) {
  // (only pieces of one set, slot and main stat can be the same)
  const alike = new Map<string, string[]>()
  for (const { id, setKey, slotKey, mainStatKey } of database.arts.values) {
    const key = `${setKey} ${slotKey} ${mainStatKey}`
    const ids = alike.get(key)
    if (ids) ids.push(id)
    else alike.set(key, [id])
  }
  const groups: string[][] = []
  for (let ids of alike.values())
    while (ids.length > 1) {
      const [id, ...rest] = ids
      const found = database.arts
        .findDups(database.arts.get(id)!, rest)
        .duplicated.map((art) => art.id)
      if (found.length)
        groups.push(
          [id, ...found].sort(
            (a, b) =>
              +!!database.arts.get(b)?.location -
              +!!database.arts.get(a)?.location
          )
        )
      ids = rest.filter((other) => !found.includes(other))
    }
  return groups
}

function Duplicates({
  setArtifactIdToEdit,
}: {
  setArtifactIdToEdit: (id: string | undefined) => void
}) {
  const { t } = useTranslation('artifact')
  const database = useDatabase()
  const deleteGear = useDeleteGear()
  const arts = useDataManagerValues(database.arts)
  const groups = useMemo(
    () => (arts ? duplicateGroups(database) : []),
    [arts, database]
  )
  if (!groups.length)
    return <EmptyState icon={<CheckRoundedIcon />} title={t('noDupAlert')} />
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {groups.map((ids) => (
        <Box
          key={ids[0]}
          sx={{
            display: 'grid',
            gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${GEAR_CARD_WIDTH}px), 1fr))`,
            gridAutoRows: ARTIFACT_CARD_HEIGHT,
            gap: 1.5,
            p: 1.5,
            borderRadius: 1.5,
            bgcolor: 'background.default',
          }}
        >
          {ids.map((id) => (
            <ArtifactCard
              key={id}
              artifactId={id}
              onClick={() => setArtifactIdToEdit(id)}
              setLocation={(location) => database.arts.set(id, { location })}
              onLockToggle={() =>
                database.arts.set(id, ({ lock }) => ({ lock: !lock }))
              }
              onDelete={() => deleteGear({ artifactIds: [id] })}
            />
          ))}
        </Box>
      ))}
    </Box>
  )
}
