import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import {
  CharacterName,
  EnkaImportButton,
  enkaErrorMessage,
  fetchEnkaShowcase,
  readEnkaUid,
} from '@genshin-optimizer/gi/ui'
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import {
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type EnkaTeamStatDrafts, enkaTeamStatDrafts } from './directStatsEnka'
import { insetSx, type } from './ui'

export function DirectStatsEnkaImport({
  members,
  selectedMember,
  onImport,
}: {
  members: readonly TeamOptMember[]
  selectedMember: TeamOptMember
  onImport: (drafts: EnkaTeamStatDrafts) => void
}) {
  const { t } = useTranslation('page_team')
  const { t: tUi } = useTranslation('ui')
  const { gender } = useDBMeta()
  const [open, setOpen] = useState(false)
  const [uid, setUid] = useState(readEnkaUid)
  const [selectedOnly, setSelectedOnly] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState<EnkaTeamStatDrafts>()
  const trigger = useRef<HTMLButtonElement>(null)
  const request = useRef<AbortController>()
  useEffect(() => () => request.current?.abort(), [])

  const load = async (event: FormEvent) => {
    event.preventDefault()
    if (loading) return
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setError('')
    setSummary(undefined)
    const fetched = await fetchEnkaShowcase(uid, controller.signal)
    if (controller.signal.aborted) return
    setLoading(false)
    if ('error' in fetched) {
      setError(enkaErrorMessage(tUi, fetched.error))
      return
    }
    let drafts: EnkaTeamStatDrafts
    try {
      drafts = enkaTeamStatDrafts(
        fetched.showcase,
        selectedOnly ? [selectedMember] : members
      )
    } catch {
      setError(enkaErrorMessage(tUi, 'upstream_fail'))
      return
    }
    setSummary(drafts)
    if (drafts.every(({ result }) => 'error' in result)) return
    onImport(drafts)
    setOpen(false)
    trigger.current?.focus()
  }

  const loaded = summary?.filter(({ result }) => !('error' in result)).length
  const issues = summary?.flatMap(({ characterKey, teamCharId, result }) => {
    const reason =
      'error' in result
        ? {
            missingCharacter: t(
              'teamOpt.directStats.enka.missingCharacter',
              'Missing from showcase'
            ),
            missingStats: t(
              'teamOpt.directStats.enka.missingStats',
              'Stat totals unavailable'
            ),
            missingWeapon: t(
              'teamOpt.directStats.enka.missingWeapon',
              'Weapon unavailable'
            ),
          }[result.error]
        : result.incompleteSets
          ? t('teamOpt.directStats.enka.incompleteSets', 'Check artifact sets')
          : undefined
    return reason ? [{ characterKey, teamCharId, reason }] : []
  })

  return (
    <Box sx={{ ...insetSx, px: 1.5, py: 1.25 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        justifyContent="space-between"
        gap={1.25}
      >
        <Typography sx={type.label}>
          {t(
            'teamOpt.directStats.enka.snapshotIntro',
            'Read each member’s stat totals from your Genshin showcase (a snapshot: no artifacts are added).'
          )}{' '}
          <EnkaImportButton
            size="small"
            variant="text"
            color="inherit"
            startIcon={null}
            label={t(
              'teamOpt.directStats.enka.toInventory',
              'Want the real artifacts to optimize? Import them to your inventory'
            )}
            sx={{
              p: 0,
              minWidth: 0,
              minHeight: 0,
              verticalAlign: 'baseline',
              fontSize: 'inherit',
              fontWeight: 600,
              textDecoration: 'underline',
              textUnderlineOffset: 2,
              '&:hover': { bgcolor: 'transparent' },
            }}
          />
        </Typography>
        <Button
          ref={trigger}
          size="small"
          variant="outlined"
          sx={{ flexShrink: 0, minHeight: 36 }}
          startIcon={<DownloadRoundedIcon />}
          endIcon={
            <ExpandMoreRoundedIcon
              sx={{ rotate: open ? '180deg' : undefined }}
            />
          }
          aria-expanded={open}
          aria-controls="direct-stats-enka"
          onClick={() => {
            if (open && loading) {
              request.current?.abort()
              setLoading(false)
            }
            setOpen(!open)
          }}
        >
          {t('teamOpt.directStats.enka.openSnapshot', 'Stats from Enka')}
        </Button>
      </Stack>
      <Box id="direct-stats-enka" hidden={!open} sx={{ mt: 1.25 }}>
        <Stack component="form" onSubmit={load} spacing={1.25}>
          <Typography variant="body2" color="text.secondary">
            {t(
              'teamOpt.directStats.enka.hint',
              'Add team members to your in-game Character Showcase and turn on Show Character Details.'
            )}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <TextField
              label={t('teamOpt.directStats.enka.uid', 'Genshin UID')}
              value={uid}
              onChange={(event) => {
                setUid(event.target.value)
                setError('')
                setSummary(undefined)
              }}
              fullWidth
              size="small"
              inputProps={{
                inputMode: 'numeric',
                'aria-describedby': error
                  ? 'direct-stats-enka-error'
                  : undefined,
              }}
              error={!!error}
              disabled={loading}
            />
            <Button
              type="submit"
              variant="outlined"
              color="inherit"
              disabled={loading || !uid.trim()}
              startIcon={
                loading ? (
                  <CircularProgress size={14} color="inherit" />
                ) : undefined
              }
              sx={{ whiteSpace: 'nowrap' }}
            >
              {loading
                ? t('teamOpt.directStats.enka.loading', 'Loading…')
                : selectedOnly || members.length === 1
                  ? t('teamOpt.directStats.enka.loadMember', 'Load character')
                  : t('teamOpt.directStats.enka.loadTeam', 'Load team builds')}
            </Button>
          </Stack>
          {members.length > 1 && (
            <FormControlLabel
              sx={{ alignSelf: 'flex-start', ml: -0.5, mr: 0 }}
              control={
                <Checkbox
                  size="small"
                  checked={selectedOnly}
                  disabled={loading}
                  onChange={(event) => setSelectedOnly(event.target.checked)}
                  sx={{ p: 0.5, mr: 0.5 }}
                />
              }
              label={
                <Typography sx={type.label}>
                  {t(
                    'teamOpt.directStats.enka.selectedOnly',
                    'Only import the selected member'
                  )}
                </Typography>
              }
            />
          )}
          {error && (
            <Typography
              id="direct-stats-enka-error"
              variant="body2"
              color="error"
              role="alert"
            >
              {error}
            </Typography>
          )}
        </Stack>
      </Box>
      {summary && (
        <Box
          role="status"
          sx={{ mt: 1, borderTop: '1px solid', borderColor: 'divider', pt: 1 }}
        >
          <Typography
            variant="body2"
            color={loaded ? 'success.main' : 'warning.main'}
            sx={{ fontWeight: 600 }}
          >
            {summary.length === 1
              ? loaded
                ? t(
                    'teamOpt.directStats.enka.memberLoaded',
                    'Showcase build loaded'
                  )
                : t(
                    'teamOpt.directStats.enka.memberUnavailable',
                    'Showcase build unavailable'
                  )
              : t(
                  'teamOpt.directStats.enka.teamLoaded',
                  'Loaded {{loaded}} of {{total}} team members',
                  {
                    loaded,
                    total: summary.length,
                  }
                )}
          </Typography>
          {!!issues?.length && (
            <Stack
              component="ul"
              spacing={0.25}
              sx={{ m: 0, px: 0, mt: 0.5, listStyle: 'none' }}
            >
              {issues.map(({ characterKey, teamCharId, reason }) => (
                <Typography component="li" key={teamCharId} sx={type.label}>
                  <CharacterName characterKey={characterKey} gender={gender} />{' '}
                  · {reason}
                </Typography>
              ))}
            </Stack>
          )}
        </Box>
      )}
    </Box>
  )
}
