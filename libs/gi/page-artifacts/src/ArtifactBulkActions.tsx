import { type BulkAction, BulkActionsMenu } from '@genshin-optimizer/common/ui'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import {
  askConfirm,
  changeArtifacts,
  showUndoToast,
  useDeleteGear,
} from '@genshin-optimizer/gi/ui'
import DeleteForeverIcon from '@mui/icons-material/DeleteForever'
import LockIcon from '@mui/icons-material/Lock'
import LockOpenIcon from '@mui/icons-material/LockOpen'
import PersonOffIcon from '@mui/icons-material/PersonOff'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

/** Delete / lock / unlock / unequip every artifact that matches the current filters. */
export function ArtifactBulkActions({
  artifactIds,
}: {
  artifactIds: string[]
}) {
  const { t } = useTranslation(['artifact', 'ui'])
  const database = useDatabase()
  const deleteGear = useDeleteGear()
  const groups = useMemo(() => {
    const arts = artifactIds.flatMap((id) => database.arts.get(id) ?? [])
    const ids = (which: (art: ICachedArtifact) => boolean) =>
      arts.filter(which).map(({ id }) => id)
    return {
      worn: ids(({ location }) => !!location),
      unlocked: ids(({ lock }) => !lock),
      locked: ids(({ lock }) => lock),
    }
  }, [artifactIds, database])

  const actions: BulkAction[] = [
    {
      key: 'unequip',
      icon: <PersonOffIcon />,
      label: t('bulk.unequip'),
      count: groups.worn.length,
      run: () => {
        const undo = changeArtifacts(database, groups.worn, { location: '' })
        showUndoToast({
          message: t('bulk.unequipped', {
            count: groups.worn.length,
            defaultValue_one: '{{count}} artifact unequipped',
            defaultValue_other: '{{count}} artifacts unequipped',
          }),
          undo,
        })
      },
    },
    {
      key: 'lock',
      icon: <LockIcon />,
      label: t('bulk.lock'),
      count: groups.unlocked.length,
      run: () => {
        const undo = changeArtifacts(database, groups.unlocked, { lock: true })
        showUndoToast({
          message: t('bulk.locked', {
            count: groups.unlocked.length,
            defaultValue_one: '{{count}} artifact locked',
            defaultValue_other: '{{count}} artifacts locked',
          }),
          undo,
        })
      },
    },
    {
      key: 'unlock',
      icon: <LockOpenIcon />,
      label: t('bulk.unlock'),
      count: groups.locked.length,
      run: () => {
        const undo = changeArtifacts(database, groups.locked, { lock: false })
        showUndoToast({
          message: t('bulk.unlocked', {
            count: groups.locked.length,
            defaultValue_one: '{{count}} artifact unlocked',
            defaultValue_other: '{{count}} artifacts unlocked',
          }),
          undo,
        })
      },
    },
    {
      key: 'delete',
      icon: <DeleteForeverIcon />,
      label: t('bulk.delete'),
      count: groups.unlocked.length,
      danger: true,
      run: async () => {
        const count = groups.unlocked.length
        const sure = await askConfirm({
          title: t('bulk.deleteTitle', {
            count,
            defaultValue_one: 'Delete {{count}} artifact?',
            defaultValue_other: 'Delete {{count}} artifacts?',
          }),
          detail: t(
            'bulk.deleteDetail',
            'All that match your filters go, equipped ones too; the locked ones stay.'
          ),
          action: t('bulk.deleteAction', 'Delete'),
          danger: true,
        })
        if (sure) deleteGear({ artifactIds: groups.unlocked })
      },
    },
  ]

  return (
    <BulkActionsMenu
      label={t('bulk.title')}
      hint={t('bulk.hint', { count: artifactIds.length })}
      actions={actions}
      disabled={!artifactIds.length}
    />
  )
}
