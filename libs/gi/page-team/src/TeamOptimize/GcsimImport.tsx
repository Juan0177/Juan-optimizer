import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import {
  type GcsimConversion,
  gcsimRotation,
  type RotationMember,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useSimText } from '@genshin-optimizer/gi/i18n'
import {
  fetchGcsimConfig,
  type GcsimLink,
  gcsimLinkOf,
} from '@genshin-optimizer/gi/team-play'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import { useCounted } from '@genshin-optimizer/gi/usage'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import CloseIcon from '@mui/icons-material/Close'
import LinkRoundedIcon from '@mui/icons-material/LinkRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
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
import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from './MemberAvatar'
import { OutsidersNotice } from './NewRotationTeam'
import { RotationCode } from './RotationCode'
import { type } from './ui'

const CODE_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
const LINK_DEBOUNCE_MS = 250
const EMPTY_CONVERSION: GcsimConversion = {
  rotation: '',
  opener: '',
  notes: [],
  names: [],
}

/** A short gcsim rotation in the team's own character keys, as the box's example */
function example(names: readonly RotationMember[]) {
  const [a, b] = names.map((n) => n.characterKey.toLowerCase())
  if (!a) return 'xiangling skill, burst;'
  return `for let i = 0; i < 4; i = i + 1 {\n  ${a} skill, attack:2;\n  if .${a}.burst.ready { ${a} burst; }\n${b ? `  ${b} skill;\n` : ''}}`
}

/**
 * Import from gcsim: a config or rotation typed or pasted, shown as the writer's rotation as it
 * is typed, with who each gcsim name is and what was read differently; a share link (gcsim.app,
 * sim.kqm.gg, KQM's database) loads its config. `onPasteAsWritten`: it was
 * pasted into the rotation box, and can still go in there as it was. `newTeam`: a team with the
 * script's characters, for one naming characters outside this team (`everyone`: all characters'
 * names).
 */
export function GcsimImportDialog({
  names,
  initial = '',
  replaces,
  onClose,
  onUse,
  onPasteAsWritten,
  newTeam,
}: {
  names: readonly RotationMember[]
  initial?: string
  /** What Use replaces in the rotation boxes: the rotation in use, or a draft typed since */
  replaces?: 'saved' | 'draft'
  onClose: () => void
  onUse: (conversion: Pick<GcsimConversion, 'rotation' | 'opener'>) => void
  onPasteAsWritten?: () => void
  newTeam?: {
    everyone: readonly RotationMember[]
    onNewTeam: (characters: CharacterKey[], script: string) => void
  }
}) {
  const { t } = useTranslation('page_team')
  useCounted('import-gcsim')
  const titleId = useId()
  const [text, setText] = useState(initial)
  const deferred = useDeferredValue(text)
  const deferredLink = gcsimLinkOf(deferred)
  const conversion = useMemo(
    () => (deferredLink ? EMPTY_CONVERSION : gcsimRotation(deferred, names)),
    [deferred, deferredLink, names]
  )
  const { rotation, opener, notes } = conversion
  // a link: its config loaded into the box (`attempt`: Try again)
  const link = gcsimLinkOf(text)
  const linkId = link && `${link.site}/${link.key}`
  const immediateRef = useRef(!!gcsimLinkOf(initial))
  const [attempt, setAttempt] = useState(0)
  const [linkState, setLinkState] = useState<
    | { loading: GcsimLink }
    | { failed: GcsimLink; error: string }
    | { loaded: GcsimLink; truncated?: boolean }
  >()
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per link (and Try again)
  useEffect(() => {
    if (!link) return
    const controller = new AbortController()
    const delay = immediateRef.current || attempt > 0 ? 0 : LINK_DEBOUNCE_MS
    immediateRef.current = false
    const run = () => {
      setLinkState({ loading: link })
      fetchGcsimConfig(link, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return
          if ('config' in result) {
            setText(result.config)
            setLinkState({ loaded: link, truncated: result.truncated })
          } else setLinkState({ failed: link, error: result.error })
        })
        .catch(() => undefined)
    }
    const timer = delay ? setTimeout(run, delay) : undefined
    if (!delay) run()
    return () => {
      if (timer) clearTimeout(timer)
      controller.abort()
    }
  }, [linkId, attempt])
  const outsiders = [
    ...new Set(
      conversion.names.flatMap((n) => (n.character ? [n.character] : []))
    ),
  ]
  const hasUnknownNames = conversion.names.some((n) => !n.characterKey)
  const usable = !!(rotation || opener)
  const typing = deferred !== text
  return (
    <ModalWrapper
      open
      onClose={onClose}
      aria-labelledby={titleId}
      containerProps={{ maxWidth: 'md' }}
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
                {t('teamOpt.gcsim.title', 'Import from gcsim')}
              </Typography>
              <Typography sx={{ ...type.label, mt: 0.5 }}>
                {onPasteAsWritten
                  ? t(
                      'teamOpt.gcsim.pastedDesc',
                      'What you pasted looks like gcsim, so here it is in this writer’s words. Check it, then use it.'
                    )
                  : t(
                      'teamOpt.gcsim.desc',
                      'Paste or type a gcsim config, or just its rotation, or paste a gcsim.app or KQM share link. Character, weapon and stat lines are left out: this team’s own are used.'
                    )}
              </Typography>
            </Box>
            <IconButton
              size="small"
              onClick={onClose}
              aria-label={t('teamOpt.gcsim.close', 'Close')}
              sx={{ color: 'text.secondary', mt: -0.5 }}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </Box>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '1fr 1fr' },
              gap: 2,
              alignItems: 'start',
            }}
          >
            <TextField
              autoFocus
              multiline
              minRows={10}
              maxRows={20}
              label={t('teamOpt.gcsim.input', 'gcsim')}
              placeholder={example(names)}
              value={text}
              onPaste={() => {
                immediateRef.current = true
              }}
              onChange={(e) => {
                setText(e.target.value)
                setLinkState((prev) =>
                  prev && 'loaded' in prev ? undefined : prev
                )
              }}
              inputProps={{
                spellCheck: false,
                autoCapitalize: 'off',
                autoCorrect: 'off',
              }}
              sx={{
                '& textarea': {
                  fontFamily: CODE_FONT,
                  fontSize: 13,
                  lineHeight: 1.6,
                },
              }}
            />
            <Box
              aria-live="polite"
              aria-busy={typing}
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1.25,
                minWidth: 0,
                opacity: typing ? 0.7 : 1,
                transition: 'opacity .12s',
              }}
            >
              {opener && (
                <>
                  <Typography sx={type.label}>
                    {t('teamOpt.writer.opener', 'First rotation only')}
                  </Typography>
                  <RotationCode
                    readOnly
                    minRows={1}
                    value={opener}
                    onChange={() => undefined}
                    names={names}
                    label={t('teamOpt.writer.opener', 'First rotation only')}
                  />
                </>
              )}
              <Typography sx={type.label}>
                {t('teamOpt.writer.loop', 'Rotation')}
              </Typography>
              <RotationCode
                readOnly
                value={rotation}
                onChange={() => undefined}
                names={names}
                label={t('teamOpt.writer.loop', 'Rotation')}
                placeholder={t(
                  'teamOpt.gcsim.empty',
                  'The rotation shows here as you paste or type.'
                )}
              />
              <GcsimLinkStatus
                state={
                  link
                    ? linkState
                    : linkState && 'loaded' in linkState
                      ? linkState
                      : undefined
                }
                onRetry={() => setAttempt((n) => n + 1)}
              />
              <GcsimNames conversion={conversion} names={names} />
              {newTeam && (
                <OutsidersNotice
                  outsiders={outsiders}
                  names={newTeam.everyone}
                  onNewTeam={() =>
                    newTeam.onNewTeam(
                      [
                        ...new Set(
                          conversion.names.flatMap(
                            (n) => n.characterKey ?? n.character ?? []
                          )
                        ),
                      ],
                      deferred
                    )
                  }
                />
              )}
              <GcsimNotes
                notes={link ? [] : notes}
                read={
                  !!text.trim() &&
                  usable &&
                  !notes.length &&
                  !outsiders.length &&
                  !hasUnknownNames
                }
              />
            </Box>
          </Box>
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 1,
            }}
          >
            {onPasteAsWritten && (
              <Button
                variant="text"
                color="inherit"
                onClick={onPasteAsWritten}
                sx={{ mr: 'auto', color: 'text.secondary' }}
              >
                {t('teamOpt.gcsim.pasteAsWritten', 'Paste it as written')}
              </Button>
            )}
            {replaces && usable && (
              <Typography sx={{ ...type.label, mr: { sm: 0.5 } }}>
                {replaces === 'saved'
                  ? t(
                      'teamOpt.gcsim.replaces',
                      'Replaces the rotation in the box (Discard brings it back)'
                    )
                  : t(
                      'teamOpt.gcsim.replacesDraft',
                      'Replaces your draft in the box'
                    )}
              </Typography>
            )}
            <Button variant="text" color="inherit" onClick={onClose}>
              {t('teamOpt.gcsim.cancel', 'Cancel')}
            </Button>
            <Button
              variant="contained"
              disabled={!usable}
              sx={usable ? giCtaSx : undefined}
              onClick={() =>
                onUse(
                  rotation.trim()
                    ? { rotation, opener }
                    : { rotation: opener, opener: '' }
                )
              }
            >
              {t('teamOpt.gcsim.use', 'Use this rotation')}
            </Button>
          </Box>
        </CardContent>
      </CardThemed>
    </ModalWrapper>
  )
}

/** Who each of the script's names is (or that they are not in the team) */
function GcsimNames({
  conversion,
  names,
}: {
  conversion: GcsimConversion
  names: readonly RotationMember[]
}) {
  const { t } = useTranslation('page_team')
  if (!conversion.names.length) return null
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
      {conversion.names.map(({ written, characterKey }) => {
        const member = names.find((n) => n.characterKey === characterKey)
        return (
          <Box
            key={written}
            sx={(theme) => ({
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.75,
              pl: member ? 0.375 : 1,
              pr: 1,
              py: 0.375,
              borderRadius: 99,
              fontSize: 12.5,
              bgcolor: alpha(
                member
                  ? theme.palette.text.primary
                  : theme.palette.warning.main,
                member ? 0.06 : 0.12
              ),
              color: member ? 'text.primary' : 'warning.main',
            })}
          >
            {member && (
              <MemberAvatar characterKey={member.characterKey} size={20} />
            )}
            <Box component="span" sx={{ fontFamily: CODE_FONT }}>
              {written}
            </Box>
            <Box component="span" sx={{ color: 'text.secondary' }}>
              {member
                ? `→ ${member.name}`
                : t('teamOpt.gcsim.notInTeam', 'not in this team')}
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}

/** What was read differently, by line; or that all of it was read as written */
function GcsimNotes({
  notes,
  read,
}: {
  notes: GcsimConversion['notes']
  read: boolean
}) {
  const { t } = useTranslation('page_team')
  const simText = useSimText()
  if (read)
    return (
      <Typography
        sx={{
          ...type.label,
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          color: 'success.main',
        }}
      >
        <CheckCircleOutlineIcon sx={{ fontSize: 16 }} />
        {t('teamOpt.gcsim.allRead', 'All of it was read as written.')}
      </Typography>
    )
  if (!notes.length) return null
  return (
    <Box
      component="section"
      aria-label={t('teamOpt.gcsim.notes', 'Read differently')}
      sx={(theme) => ({
        display: 'flex',
        flexDirection: 'column',
        gap: 0.75,
        p: 1.25,
        borderRadius: 1.5,
        bgcolor: alpha(theme.palette.warning.main, 0.07),
        boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.warning.main, 0.2)}`,
      })}
    >
      <Typography
        sx={{
          ...type.label,
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          color: 'warning.main',
        }}
      >
        <WarningAmberRoundedIcon sx={{ fontSize: 16 }} />
        {t('teamOpt.gcsim.notesTitle', {
          defaultValue_one: '{{count}} thing read differently',
          defaultValue_other: '{{count}} things read differently',
          count: notes.length,
        })}
      </Typography>
      <Box
        component="ul"
        sx={{
          m: 0,
          pl: 0,
          listStyle: 'none',
          display: 'flex',
          flexDirection: 'column',
          gap: 0.5,
          maxHeight: 220,
          overflowY: 'auto',
        }}
      >
        {notes.map((note) => (
          <Box
            component="li"
            key={`${note.line}|${simText(note.text)}`}
            sx={{ display: 'flex', gap: 1, fontSize: 13, lineHeight: 1.45 }}
          >
            <Box
              component="span"
              sx={{
                flexShrink: 0,
                minWidth: 52,
                color: 'text.secondary',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {note.line !== undefined
                ? t('teamOpt.gcsim.line', {
                    defaultValue: 'Line {{line}}',
                    line: note.line,
                  })
                : ''}
            </Box>
            <Box
              component="span"
              sx={{ minWidth: 0, overflowWrap: 'anywhere' }}
            >
              {simText(note.text)}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

/** A share link's config: loading, where it came from, or why it could not be loaded */
function GcsimLinkStatus({
  state,
  onRetry,
}: {
  state:
    | { loading: GcsimLink }
    | { failed: GcsimLink; error: string }
    | { loaded: GcsimLink; truncated?: boolean }
    | undefined
  onRetry: () => void
}) {
  const { t } = useTranslation('page_team')
  if (!state) return null
  const host =
    'loading' in state
      ? state.loading.host
      : 'failed' in state
        ? state.failed.host
        : state.loaded.host
  const failed = 'failed' in state
  return (
    <Box
      role="status"
      sx={(theme) => ({
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 1.25,
        py: 0.75,
        borderRadius: 1.5,
        fontSize: 12.5,
        bgcolor: alpha(
          failed ? theme.palette.warning.main : theme.palette.info.main,
          0.1
        ),
        color: failed ? 'warning.main' : 'text.secondary',
      })}
    >
      {'loading' in state ? (
        <CircularProgress size={14} color="inherit" />
      ) : failed ? (
        <WarningAmberRoundedIcon sx={{ fontSize: 17 }} />
      ) : (
        <LinkRoundedIcon sx={{ fontSize: 17, color: 'info.main' }} />
      )}
      <Box component="span" sx={{ flexGrow: 1, minWidth: 0 }}>
        {'loading' in state
          ? t('teamOpt.gcsim.link.loading', {
              defaultValue: 'Loading the config from {{host}}…',
              host,
            })
          : 'loaded' in state
            ? state.truncated
              ? t('teamOpt.gcsim.link.loadedTruncated', {
                  defaultValue:
                    'The config from {{host}}, loaded into the box (trimmed to fit)',
                  host,
                })
              : t('teamOpt.gcsim.link.loaded', {
                  defaultValue: 'The config from {{host}}, loaded into the box',
                  host,
                })
            : state.error === 'not_found'
              ? t('teamOpt.gcsim.link.notFound', {
                  defaultValue:
                    'No sim at that link on {{host}} (a share can expire).',
                  host,
                })
              : state.error === 'busy'
                ? t(
                    'teamOpt.gcsim.link.busy',
                    'Too many links loaded just now: try again in a minute.'
                  )
                : t('teamOpt.gcsim.link.failed', {
                    defaultValue:
                      '{{host}} could not be reached. Try again, or paste the config itself.',
                    host,
                  })}
      </Box>
      {failed && (
        <Button size="small" color="inherit" onClick={onRetry}>
          {t('teamOpt.gcsim.link.retry', 'Try again')}
        </Button>
      )}
    </Box>
  )
}
