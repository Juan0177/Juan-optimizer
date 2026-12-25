// juanlab: find the best teams, the button in both tabs, its dialog and what saving a row does
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { stygianBossTitle } from '@genshin-optimizer/gi/ui'
import { Button } from '@mui/material'
import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { characterName } from './characterName'
import type { BestTeamRow } from './searchRows'

// (the search and its dialog are fetched when first opened)
const BestTeamsDialog = lazy(() =>
  import('./BestTeamsDialog.js').then((m) => ({ default: m.BestTeamsDialog }))
)

/** The rows saved since the page loaded: a row makes one team, also with the dialog opened again */
const saves = new WeakMap<BestTeamRow, Promise<string>>()
const teamOf = new WeakMap<BestTeamRow, string>()

const savedAs = (database: ArtCharDatabase, row: BestTeamRow) => {
  const id = teamOf.get(row)
  return id && database.teams.get(id) ? id : undefined
}

/** One save of a row at a time; another only once its team is gone, or it failed */
function saveOnce(
  database: ArtCharDatabase,
  row: BestTeamRow,
  save: () => Promise<string>
): Promise<string> {
  const saved = savedAs(database, row)
  if (saved) return Promise.resolve(saved)
  let pending = saves.get(row)
  if (!pending) {
    pending = save()
      .then((id) => {
        teamOf.set(row, id)
        return id
      })
      .finally(() => saves.delete(row))
    saves.set(row, pending)
  }
  return pending
}

interface Props {
  teamId: string
  /** On KQM Theorycrafting, else on Team optimize */
  kqm: boolean
}

export function BestTeamsButton({
  disabled,
  ...props
}: Props & { disabled?: boolean }) {
  const { t } = useTranslation('juanlab')
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        size="small"
        variant="outlined"
        color="inherit"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        sx={{ minHeight: props.kqm ? 34 : 30, flexShrink: 0 }}
      >
        {t('bestTeams.title', 'Find the best teams')}
      </Button>
      {open && (
        <Suspense fallback={null}>
          <SavingDialog {...props} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}

/** The dialog, on the user's database */
function SavingDialog({
  teamId,
  kqm,
  onClose,
}: Props & { onClose: () => void }) {
  const { t, i18n } = useTranslation(['juanlab', 'charNames_gen'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const navigate = useNavigate()
  const namesOf = (row: BestTeamRow) =>
    row.members.map((k) => characterName(t, k, gender)).join(', ')
  return (
    <BestTeamsDialog
      open
      onClose={onClose}
      teamId={teamId}
      kqm={kqm}
      onSave={(row) =>
        saveOnce(database, row, async () => {
          const { saveBestTeam } = await import('./saveTeam.js')
          return saveBestTeam(database, row, {
            name: namesOf(row),
            i18n,
            gender,
            openTeamId: teamId,
            kqm,
          })
        })
      }
      savedAs={(row) => savedAs(database, row)}
      onSaveThree={async (outcome) => {
        const { saveThreeTeams } = await import('./stygian/saveThree.js')
        return saveThreeTeams(database, outcome, {
          // (the dialog has the bosses' names loaded)
          nameOf: (boss, row) =>
            `${stygianBossTitle(t, boss.id).name}: ${namesOf(row)}`,
          i18n,
          gender,
        })
      }}
      onOpenTeam={(id) => {
        onClose()
        // (the tab that shows its DPS, whichever this is)
        navigate(`/teams/${id}/optimize`)
      }}
    />
  )
}
