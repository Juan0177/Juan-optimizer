import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import {
  namedCharacters,
  type RotationMember,
} from '@genshin-optimizer/engine/sim'
import {
  allCharacterKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import CloseIcon from '@mui/icons-material/Close'
import GroupAddRoundedIcon from '@mui/icons-material/GroupAddRounded'
import {
  alpha,
  Box,
  Button,
  CardContent,
  CircularProgress,
  IconButton,
  TextField,
  Typography,
} from '@mui/material'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { MemberAvatar } from './MemberAvatar'
import { memberNamesOf } from './memberNames'
import { createRotationTeam } from './rotationTeam'
import { hairline, tokens, type } from './ui'

const TEAM_SIZE = 4
const isTraveler = (k: CharacterKey) => k.startsWith('Traveler')

function dedupeCharacters(keys: readonly CharacterKey[]): CharacterKey[] {
  const seen = new Set<CharacterKey>()
  let traveler = false
  const out: CharacterKey[] = []
  for (const k of keys) {
    if (seen.has(k)) continue
    if (isTraveler(k)) {
      if (traveler) continue
      traveler = true
    }
    seen.add(k)
    out.push(k)
  }
  return out
}

/** Every character's name in the player's language: names in a rotation outside the team */
export function useEveryoneNames(): RotationMember[] {
  const { i18n } = useTranslation('charNames_gen')
  const { gender } = useDBMeta()
  return useMemo(
    () =>
      memberNamesOf(
        allCharacterKeys.map((characterKey) => ({ characterKey })),
        i18n,
        gender
      ),
    [i18n, gender]
  )
}

const nameIn = (names: readonly RotationMember[], key: CharacterKey) =>
  names.find((n) => n.characterKey === key)?.name ?? key

/** Characters in a list, as one phrase: "Furina", "Furina and Neuvillette", "A, B and C" */
function listed(
  t: ReturnType<typeof useTranslation>['t'],
  words: readonly string[]
) {
  if (words.length < 2) return words[0] ?? ''
  return t('teamOpt.newTeam.list', {
    defaultValue: '{{first}} and {{last}}',
    first: words.slice(0, -1).join(', '),
    last: words[words.length - 1],
  })
}

/** The characters a rotation names outside the team: their steps are skipped; a new team with them */
export function OutsidersNotice({
  outsiders,
  names,
  onNewTeam,
}: {
  outsiders: readonly CharacterKey[]
  names: readonly RotationMember[]
  onNewTeam: () => void
}) {
  const { t } = useTranslation('page_team')
  if (!outsiders.length) return null
  const who = listed(
    t,
    outsiders.map((k) => nameIn(names, k))
  )
  return (
    <Box
      role="status"
      sx={(theme) => ({
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 1.25,
        px: 1.5,
        py: 1.25,
        borderRadius: tokens.radius.inset,
        bgcolor: alpha(theme.palette.info.main, 0.08),
        border: `1px solid ${alpha(theme.palette.info.main, 0.26)}`,
      })}
    >
      <Box sx={{ display: 'flex', flexShrink: 0, pl: 0.75 }}>
        {outsiders.slice(0, TEAM_SIZE).map((k) => (
          <Box key={k} sx={{ ml: -0.75, display: 'flex' }}>
            <MemberAvatar characterKey={k} size={30} />
          </Box>
        ))}
      </Box>
      <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
        <Typography sx={{ fontSize: 13.5, fontWeight: 600 }}>
          {outsiders.length === 1
            ? t('teamOpt.newTeam.outsiderOne', {
                defaultValue: '{{who}} isn’t in this team',
                who,
              })
            : t('teamOpt.newTeam.outsiderMany', {
                defaultValue: '{{who}} aren’t in this team',
                who,
              })}
        </Typography>
        <Typography sx={{ ...type.label, mt: 0.25 }}>
          {t(
            'teamOpt.newTeam.outsiderDesc',
            'Their steps are skipped here. Make a team with the characters this rotation names to play all of it: this team stays as it is.'
          )}
        </Typography>
      </Box>
      <Button
        variant="outlined"
        color="info"
        size="small"
        startIcon={<GroupAddRoundedIcon />}
        onClick={onNewTeam}
        sx={{ flexShrink: 0, ml: 'auto', borderRadius: tokens.radius.control }}
      >
        {t('teamOpt.newTeam.open', 'Make a new team')}
      </Button>
    </Box>
  )
}

/**
 * A new team for a rotation: the characters it names (up to 4, any left out or added back, this
 * team's other members offered for empty places), its name, then the rotation copied there and
 * played on both tabs. `rotationFor`: the rotation in the new team's names (gcsim's is converted
 * again for its members).
 */
export function NewRotationTeamDialog({
  characters,
  team,
  names,
  kqm,
  rotationFor,
  onClose,
  onCreated,
}: {
  characters: readonly CharacterKey[]
  team: readonly CharacterKey[]
  names: readonly RotationMember[]
  kqm: boolean
  rotationFor: (members: readonly RotationMember[]) => {
    text: string
    opener: string
  }
  onClose: () => void
  onCreated: () => void
}) {
  const { t, i18n } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const navigate = useNavigate()
  const titleId = useId()
  const [chosen, setChosen] = useState<CharacterKey[]>(() =>
    dedupeCharacters(characters)
  )
  const [name, setName] = useState('')
  const [placeholder] = useState(() => database.teams.newName())
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const members = useMemo(
    () =>
      chosen.map(
        (k) =>
          names.find((n) => n.characterKey === k) ?? {
            characterKey: k,
            name: k,
          }
      ),
    [chosen, names]
  )
  const rotation = useMemo(() => rotationFor(members), [rotationFor, members])
  // (what the rotation names that the new team still lacks: skipped there too)
  const skipped = useMemo(
    () =>
      namedCharacters(
        [rotation.opener, rotation.text].join('\n'),
        members,
        names
      )
        .filter((c) => !c.member)
        .map((c) => nameIn(names, c.characterKey)),
    [rotation, members, names]
  )
  const hasTraveler = chosen.some(isTraveler)
  const addable = [...new Set([...characters, ...team])].filter(
    (k) => !chosen.includes(k) && !(hasTraveler && isTraveler(k))
  )
  const over = chosen.length - TEAM_SIZE
  const ready =
    !!chosen.length &&
    over <= 0 &&
    !!(rotation.text.trim() || rotation.opener.trim()) &&
    !busy
  const create = async () => {
    setBusy(true)
    setFailed(false)
    let teamId = ''
    try {
      const effective = rotation.text.trim()
        ? rotation
        : { text: rotation.opener, opener: '' }
      teamId = await createRotationTeam(database, chosen, {
        name,
        ...effective,
        i18n,
        gender,
      })
    } catch {
      teamId = ''
    }
    if (!teamId) {
      setBusy(false)
      setFailed(true)
      return
    }
    onCreated()
    navigate(`/teams/${teamId}/${kqm ? 'kqm' : 'optimize'}`)
  }
  const statusOf = (k: CharacterKey) =>
    !database.chars.get(k)
      ? t('teamOpt.newTeam.added', 'Added to your characters')
      : team.includes(k)
        ? t('teamOpt.newTeam.fromTeam', 'From this team')
        : t('teamOpt.newTeam.joins', 'Joins the team')
  return (
    <ModalWrapper
      open
      onClose={() => !busy && onClose()}
      aria-labelledby={titleId}
      containerProps={{ maxWidth: 'sm' }}
    >
      <CardThemed>
        <CardContent
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            p: { xs: 1.5, sm: 2.25 },
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography component="h2" id={titleId} sx={type.title}>
                {t('teamOpt.newTeam.title', 'New team for this rotation')}
              </Typography>
              <Typography sx={{ ...type.label, mt: 0.5 }}>
                {t(
                  'teamOpt.newTeam.desc',
                  'The characters your rotation names, in the order they first act. Leave one out or add one, then the rotation is copied to the new team and played there. This team stays as it is.'
                )}
              </Typography>
            </Box>
            <IconButton
              size="small"
              onClick={onClose}
              disabled={busy}
              aria-label={t('teamOpt.newTeam.close', 'Close')}
              sx={{ color: 'text.secondary', mt: -0.5 }}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </Box>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: 'repeat(2, minmax(0, 1fr))',
                sm: 'repeat(4, minmax(0, 1fr))',
              },
              gap: 1,
            }}
          >
            {chosen.map((k, i) => {
              const fresh = !team.includes(k)
              return (
                <Box
                  key={k}
                  sx={(theme) => ({
                    position: 'relative',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 0.5,
                    minWidth: 0,
                    px: 1,
                    pt: 1.75,
                    pb: 1.25,
                    borderRadius: tokens.radius.inset,
                    bgcolor: tokens.inset,
                    border:
                      i >= TEAM_SIZE
                        ? `1px solid ${alpha(theme.palette.warning.main, 0.5)}`
                        : hairline,
                  })}
                >
                  <IconButton
                    size="small"
                    onClick={() => setChosen((c) => c.filter((x) => x !== k))}
                    disabled={busy}
                    aria-label={t('teamOpt.newTeam.leaveOut', {
                      defaultValue: 'Leave out {{name}}',
                      name: nameIn(names, k),
                    })}
                    sx={{
                      position: 'absolute',
                      top: 2,
                      right: 2,
                      color: 'text.secondary',
                    }}
                  >
                    <CloseIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                  <MemberAvatar characterKey={k} size={52} />
                  <Typography
                    noWrap
                    sx={{ fontSize: 13.5, fontWeight: 600, maxWidth: '100%' }}
                  >
                    {nameIn(names, k)}
                  </Typography>
                  <Typography
                    sx={{
                      ...type.label,
                      fontSize: 11.5,
                      lineHeight: 1.3,
                      textAlign: 'center',
                      color: fresh ? 'info.main' : 'text.secondary',
                    }}
                  >
                    {statusOf(k)}
                  </Typography>
                </Box>
              )
            })}
            {Array.from(
              { length: Math.max(0, TEAM_SIZE - chosen.length) },
              (_, i) => (
                <Box
                  key={`empty${i}`}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: 118,
                    borderRadius: tokens.radius.inset,
                    border: `1px dashed ${tokens.hairlineStrong}`,
                  }}
                >
                  <Typography sx={{ ...type.label, fontSize: 11.5 }}>
                    {t('teamOpt.newTeam.empty', 'Empty')}
                  </Typography>
                </Box>
              )
            )}
          </Box>
          {over > 0 && (
            <Typography variant="body2" color="warning.main">
              {t('teamOpt.newTeam.tooMany', {
                defaultValue:
                  'A team has 4 members: leave out {{count}} to make it.',
                count: over,
              })}
            </Typography>
          )}
          {over < 0 && !!addable.length && (
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 0.75,
              }}
            >
              <Typography sx={{ ...type.label, mr: 0.25 }}>
                {t('teamOpt.newTeam.add', 'Add')}
              </Typography>
              {addable.map((k) => (
                <Button
                  key={k}
                  size="small"
                  variant="outlined"
                  color="inherit"
                  disabled={busy}
                  onClick={() => setChosen((c) => [...c, k])}
                  startIcon={<MemberAvatar characterKey={k} size={20} />}
                  sx={{
                    borderRadius: tokens.radius.pill,
                    borderColor: tokens.hairlineStrong,
                    textTransform: 'none',
                    py: 0.25,
                  }}
                >
                  {nameIn(names, k)}
                </Button>
              ))}
            </Box>
          )}
          {!!skipped.length && over <= 0 && (
            <Typography variant="body2" color="warning.main">
              {t('teamOpt.newTeam.stillSkipped', {
                defaultValue:
                  'Not in the new team, so their steps are skipped there too: {{who}}',
                who: listed(t, skipped),
              })}
            </Typography>
          )}
          <TextField
            size="small"
            fullWidth
            label={t('teamOpt.newTeam.name', 'Team name')}
            placeholder={placeholder}
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
            InputLabelProps={{ shrink: true }}
          />
          {failed && (
            <Typography variant="body2" color="error">
              {t(
                'teamOpt.newTeam.failed',
                'The team could not be made. Try again.'
              )}
            </Typography>
          )}
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 1,
            }}
          >
            <Typography sx={{ ...type.label, mr: 'auto', flex: '1 1 220px' }}>
              {t(
                'teamOpt.newTeam.builds',
                'Each member plays on their equipped build. The rotation and its opener are played on both tabs.'
              )}
            </Typography>
            <Button
              variant="text"
              color="inherit"
              onClick={onClose}
              disabled={busy}
            >
              {t('teamOpt.newTeam.cancel', 'Cancel')}
            </Button>
            <Button
              variant="contained"
              disabled={!ready}
              sx={ready ? giCtaSx : undefined}
              startIcon={
                busy ? (
                  <CircularProgress size={16} color="inherit" />
                ) : undefined
              }
              onClick={create}
            >
              {busy
                ? t('teamOpt.newTeam.creating', 'Making the team…')
                : t('teamOpt.newTeam.create', 'Make the team and open it')}
            </Button>
          </Box>
        </CardContent>
      </CardThemed>
    </ModalWrapper>
  )
}
