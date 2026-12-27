import { kqmMemberConstellation } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  rotationTemplateKinds,
  templatesForTeam,
} from '@genshin-optimizer/engine/sim'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { CharacterSingleSelectionModal } from '@genshin-optimizer/gi/ui'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import {
  Box,
  Button,
  Checkbox,
  Chip,
  FormControlLabel,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { Suspense, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { searchesSeconds } from './kqmVersionQueue'
import type { VersionSearch } from './kqmVersionSearch'
import type { VersionSwap } from './kqmVersions'
import {
  keepsTeammates,
  pickVersionMember,
  signatureOf,
  versionName,
  versionRotation,
  versionsOf,
} from './kqmVersions'
import { likelyMain } from './likelyMain'
import { memberNamesOf } from './memberNames'
import { ConstellationPill, SignaturePill } from './memberOptions'
import { RotationFields } from './RotationFields'
import { kqmRotationId, writtenRotationOf } from './rotationStore'
import { templateText } from './rotationText'
import { MainDpsSetting, TimeLimitSetting } from './SearchSettings'
import { type } from './ui'
import { sortedJson } from './useTeamOpt'
import { VersionDialog, VersionDialogFoot } from './VersionDialog'
import { VersionMemberTile } from './VersionMemberTile'
import { useVersionSearchInfo } from './VersionSearchPopover'
import { aboutTime } from './VersionSearchStatus'
import { SEARCH_SECONDS, useSearchSeconds } from './versionSearchTime'

type ByMember = Partial<Record<CharacterKey, number>>

/** A variant as it is to be made */
export interface NewVersion {
  swaps: VersionSwap[]
  /** Absent: the original's swapped, or the copied team's */
  rotation?: { text: string; opener: string }
  constellations: ByMember
  signature: ByMember
  name: string
  showInTeams: boolean
  /** juanlab: its teammates keep the original's builds */
  keepTeammates?: boolean
  /** Its best rotation is looked for, starting from its `rotation` */
  search?: VersionSearch
}

const without = (record: ByMember, key: CharacterKey): ByMember => {
  const { [key]: _, ...rest } = record
  return rest
}

/**
 * Picks the members of the original to swap, and who takes their places; as a copy of a team of
 * the family (`from`), starting from its members, constellations and rotation; or a variant's own
 * constellations, signature weapons and name, changed in place (`edit`: its members and rotation
 * kept)
 */
export function NewVersionDialog({
  teamId,
  from,
  edit,
  onClose,
  onCreate,
  onEdit,
}: {
  teamId: string
  from?: string
  edit?: string
  onClose: () => void
  /** Saves an edited variant (and starts its run); false when nothing changed */
  onEdit: (
    constellations: ByMember,
    signature: ByMember,
    name: string,
    /** juanlab: its teammates keep the original's builds */
    keepTeammates?: boolean
  ) => boolean
  /** Creates it (and starts its search or run); false when it could not be */
  onCreate: (version: NewVersion) => boolean
}) {
  const { t, i18n } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const database = useDatabase()
  const rootKqm = database.teams.get(teamId)?.teamOpt?.kqm
  const members = teamOptMembers(database, teamId).map((m) => m.characterKey)
  const isEdit = !!edit
  // (a copy, or the variant edited: its members as swaps of the original's, its own constellations)
  const [copied] = useState(() => {
    const source = edit ?? from
    if (!source) return undefined
    const own = teamOptMembers(database, source).map((m) => m.characterKey)
    const tos = own.filter((k) => !members.includes(k))
    const swaps = members
      .filter((k) => !own.includes(k))
      .slice(0, tos.length)
      .map((k, i) => ({ from: k, to: tos[i] }))
    const { text, opener } = writtenRotationOf(database, kqmRotationId(source))
    return {
      swaps,
      members: members.map((k) => swaps.find((s) => s.from === k)?.to ?? k),
      cons: { ...database.teams.get(source)?.versionCons } as ByMember,
      sig: signatureOf(database, source),
      keep: keepsTeammates(database, source),
      name: database.teams.get(source)?.name ?? '',
      rotation: { text, opener },
    }
  })
  const [swaps, setSwapsNow] = useState<VersionSwap[]>(copied?.swaps ?? [])
  const [cons, setCons] = useState<ByMember>(copied?.cons ?? {})
  const [sig, setSig] = useState<ByMember>(copied?.sig ?? {})
  const [picking, setPicking] = useState<CharacterKey>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [showInTeams, setShowInTeams] = useState(false)
  // (juanlab: its teammates keep the original's builds: only the changed members are searched)
  const [keep, setKeep] = useState(copied?.keep ?? false)
  // its rotation: found by the search, the copied team's, the original's swapped, or a template's
  // (none picked: what suits the change); then as edited
  const [picked, setPicked] = useState<string>()
  const [edited, setEdited] = useState<{ text: string; opener: string }>()
  const setSwaps = (next: VersionSwap[]) => {
    setSwapsNow(next)
    setEdited(undefined)
    if (picked !== 'auto' && picked !== 'own') setPicked(undefined)
  }

  const shown = members.map((k) => swaps.find((s) => s.from === k)?.to ?? k)
  const ofTeam = (record: ByMember): ByMember =>
    Object.fromEntries(
      Object.entries(record).filter(([k]) => shown.includes(k as CharacterKey))
    )
  const ownCons = ofTeam(cons)
  const ownSig = ofTeam(sig)
  const teamKey = shown.join()
  const isCopiedTeam = !!copied && copied.members.join() === teamKey

  // its name: its members' (`versionName`, numbered when the family has it) until one is typed;
  // an edited variant's own name kept when it was typed
  const [name, setName] = useState<string | undefined>(() => {
    if (!isEdit || !copied) return undefined
    const auto = versionName(
      copied.members,
      copied.cons,
      { i18n, gender },
      copied.sig
    )
    return copied.name === auto || copied.name.startsWith(`${auto} (`)
      ? undefined
      : copied.name
  })
  const familyNames = useMemo(
    () =>
      new Set(
        [teamId, ...versionsOf(database, teamId)]
          .filter((id) => id !== edit)
          .map((id) => database.teams.get(id)?.name ?? '')
      ),
    [database, teamId, edit]
  )
  const membersName = versionName(shown, ownCons, { i18n, gender }, ownSig)
  let usualName = membersName
  for (let n = 2; familyNames.has(usualName); n++)
    usualName = `${membersName} (${n})`

  const isOther =
    swaps.length > 0 ||
    Object.keys(ownCons).length > 0 ||
    Object.keys(ownSig).length > 0
  // (a copy may keep its team: another rotation; an edit needs a change)
  const isChanged = isEdit
    ? sortedJson([ownCons, ownSig]) !==
        sortedJson([copied?.cons ?? {}, copied?.sig ?? {}]) ||
      (name !== undefined && name.trim() !== copied?.name) ||
      // juanlab: keeping the teammates' gear or not is a change too
      keep !== (copied?.keep ?? false)
    : !!copied || isOther

  const names = useMemo(
    () =>
      memberNamesOf(
        teamKey.split(',').map((k) => ({ characterKey: k as CharacterKey })),
        i18n,
        gender
      ),
    [teamKey, i18n, gender]
  )
  const own = useMemo(
    () => versionRotation(database, teamId, swaps, { i18n, gender }),
    [database, teamId, swaps, i18n, gender]
  )
  const choices = useMemo(() => {
    const written = [
      ...(isCopiedTeam && copied
        ? [
            {
              id: 'copy',
              label: t('teamOpt.versions.fromCopy', 'Copied'),
              source: '',
              ...copied.rotation,
            },
          ]
        : []),
      // (a copy with the original's members: the copy's alone)
      ...(copied && !swaps.length
        ? []
        : [
            {
              id: 'own',
              label: copied
                ? t('teamOpt.versions.fromOriginal', 'Original’s')
                : t('teamOpt.versions.fromTeam', 'This team’s'),
              source: '',
              ...own,
            },
          ]),
    ].filter((c) => c.text.trim())
    const templates = templatesForTeam(names.map((n) => n.characterKey))
      .filter(
        (tm) =>
          tm.members.length === names.length &&
          tm.members.every((m) => names.some((n) => n.characterKey === m))
      )
      .map((tm) => {
        const kind = t(
          `teamOpt.templates.kind.${tm.kind}`,
          rotationTemplateKinds[tm.kind]
        )
        return {
          id: tm.id,
          label: tm.id.endsWith('-optimized')
            ? t('teamOpt.versions.templateOptimized', {
                defaultValue: 'Template: {{kind}}, optimized',
                kind,
              })
            : t('teamOpt.versions.template', {
                defaultValue: 'Template: {{kind}}',
                kind,
              }),
          source: tm.source.name,
          text: templateText(tm.text, names),
          opener: tm.opener ? templateText(tm.opener, names) : '',
        }
      })
    return [...written, ...templates]
  }, [t, isCopiedTeam, copied, swaps, own, names])
  // (other members need another rotation: the search finds it; else the one there is stays)
  const usual =
    choices.length && (isCopiedTeam || !swaps.length) ? choices[0].id : 'auto'
  const choice =
    picked === 'auto' || choices.some((c) => c.id === picked) ? picked : usual
  const isAuto = choice === 'auto'
  const chosen = choices.find((c) => c.id === choice)
  const rotation = edited ?? chosen
  const seed = isCopiedTeam && copied ? copied.rotation : own

  const [seconds, setSeconds] = useSearchSeconds()
  const [mainPicked, setMainPicked] = useState<CharacterKey>()
  const likely = useMemo(() => likelyMain(seed.text, names), [seed.text, names])
  const main = mainPicked && shown.includes(mainPicked) ? mainPicked : likely
  const info = useVersionSearchInfo()

  const go = () => {
    setBusy(true)
    setFailed(false)
    // (after the busy state paints: making it plays its rotation)
    setTimeout(() => {
      const isAsMade =
        !edited &&
        (isAuto
          ? !copied || isCopiedTeam
          : choice === (copied ? 'copy' : 'own'))
      const isDone = isEdit
        ? onEdit(ownCons, ownSig, name ?? usualName, keep)
        : onCreate({
            swaps,
            rotation: isAsMade ? undefined : isAuto ? seed : rotation,
            constellations: ownCons,
            signature: ownSig,
            name: name ?? usualName,
            showInTeams,
            keepTeammates: keep,
            search: isAuto ? { main, seconds } : undefined,
          })
      setBusy(false)
      if (isDone) onClose()
      else setFailed(true)
    }, 30)
  }

  const label =
    isEdit && copied
      ? t('teamOpt.versions.editTitle', {
          defaultValue: 'Edit “{{name}}”',
          name: copied.name,
        })
      : copied
        ? t('teamOpt.versions.duplicateTitle', {
            defaultValue: 'Duplicate “{{name}}”',
            name: copied.name,
          })
        : t('teamOpt.versions.newVariant', 'New variant')
  return (
    <>
      <VersionDialog
        title={
          <Box
            component="span"
            sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {label}
          </Box>
        }
        label={label}
        maxWidth="sm"
        busy={busy}
        onClose={onClose}
        footer={
          <VersionDialogFoot
            showInTeams={showInTeams}
            onShowInTeams={isEdit ? undefined : setShowInTeams}
            note={
              isAuto && !isEdit && isChanged
                ? aboutTime(t, searchesSeconds(1, seconds))
                : undefined
            }
            busy={busy}
            disabled={!isChanged}
            isSearch={isAuto && !isEdit}
            onCancel={onClose}
            onGo={go}
          >
            {isEdit
              ? t('teamOpt.versions.save', 'Save and run')
              : isAuto
                ? t('teamOpt.versions.createSearch', 'Create and search')
                : t('teamOpt.versions.create', 'Create and run')}
          </VersionDialogFoot>
        }
      >
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: 'repeat(2, minmax(0, 1fr))',
              sm: 'repeat(4, minmax(0, 1fr))',
            },
            columnGap: 1,
            rowGap: 1.5,
          }}
        >
          {members.map((k, i) => {
            const member = shown[i]
            const usualCons = kqmMemberConstellation(member, rootKqm)
            return (
              <VersionMemberTile
                key={k}
                original={k}
                member={member}
                isFixed={isEdit}
                disabled={busy}
                onSwap={() => setPicking(k)}
                onKeep={() => {
                  setCons((now) => without(now, member))
                  setSig((now) => without(now, member))
                  setSwaps(swaps.filter((s) => s.from !== k))
                }}
              >
                <ConstellationPill
                  characterKey={member}
                  usual={usualCons}
                  value={cons[member] ?? usualCons}
                  own={member in cons}
                  disabled={busy}
                  onChange={(n) =>
                    setCons((now) =>
                      n === usualCons
                        ? without(now, member)
                        : { ...now, [member]: n }
                    )
                  }
                />
                <SignaturePill
                  characterKey={member}
                  value={sig[member]}
                  own={member in sig}
                  disabled={busy}
                  onChange={(r) =>
                    setSig((now) =>
                      r === undefined
                        ? without(now, member)
                        : { ...now, [member]: r }
                    )
                  }
                />
              </VersionMemberTile>
            )
          })}
        </Box>
        {(isChanged || isEdit) && (
          <TextField
            fullWidth
            size="small"
            label={t('teamOpt.versions.name', 'Name')}
            value={name ?? usualName}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={{ '& .MuiInputBase-input': { fontSize: { xs: 16, sm: 14 } } }}
          />
        )}
        {isChanged && !isEdit && (
          <Box>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 0.75,
                mb: 1.25,
              }}
            >
              <Typography sx={{ ...type.title, fontSize: 14, mr: 0.5 }}>
                {t('teamOpt.versions.rotationTitle', 'Rotation')}
              </Typography>
              {[
                {
                  id: 'auto',
                  label: t('teamOpt.versions.findAuto', 'Find automatically'),
                  source: info,
                },
                ...choices,
              ].map((c) => {
                const isOn = c.id === choice
                return (
                  <Tooltip key={c.id} arrow describeChild title={c.source}>
                    <Chip
                      size="small"
                      icon={
                        c.id === 'auto' ? (
                          <AutoFixHighIcon
                            sx={{ fontSize: '15px !important' }}
                          />
                        ) : undefined
                      }
                      label={c.label}
                      variant={isOn ? 'filled' : 'outlined'}
                      color={isOn ? 'primary' : 'default'}
                      aria-pressed={isOn}
                      onClick={() => {
                        setPicked(c.id)
                        setEdited(undefined)
                      }}
                      disabled={busy}
                      sx={{ height: { xs: 32, sm: 26 } }}
                    />
                  </Tooltip>
                )
              })}
              {edited && (
                <Button
                  size="small"
                  color="inherit"
                  onClick={() => setEdited(undefined)}
                  disabled={busy}
                  sx={{ ml: 'auto', minHeight: 26, py: 0 }}
                >
                  {t('teamOpt.versions.resetRotation', 'Undo edits')}
                </Button>
              )}
            </Box>
            {isAuto ? (
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                  columnGap: 2.5,
                  rowGap: 1.5,
                }}
              >
                <MainDpsSetting
                  names={names}
                  main={main}
                  onMain={setMainPicked}
                  disabled={busy}
                />
                <TimeLimitSetting
                  budget={seconds}
                  budgets={SEARCH_SECONDS}
                  onBudget={setSeconds}
                  disabled={busy}
                />
              </Box>
            ) : (
              rotation && (
                <RotationFields
                  names={names}
                  value={rotation}
                  disabled={busy}
                  onChange={setEdited}
                />
              )
            )}
          </Box>
        )}
        {/* juanlab: the members it shares with the original keep the original's builds */}
        <FormControlLabel
          sx={{ mr: 0, alignItems: 'flex-start' }}
          control={
            <Checkbox
              size="small"
              checked={keep}
              disabled={busy}
              onChange={(e) => setKeep(e.target.checked)}
              sx={{ py: 0.25 }}
            />
          }
          label={
            <Box>
              <Typography sx={{ ...type.body, fontWeight: 600 }}>
                {t('teamOpt.versions.keepTeammates', "Keep teammates' gear")}
              </Typography>
              <Typography sx={{ ...type.label }}>
                {t(
                  'teamOpt.versions.keepTeammatesHint',
                  "The members it shares with the original keep the original's builds (weapon, sets, stats): only the changed ones are searched. Run the original first."
                )}
              </Typography>
            </Box>
          }
        />
        {failed && (
          <Typography sx={{ ...type.label, color: 'error.main' }}>
            {t(
              'teamOpt.versions.notMade',
              'That variant could not be made: pick members that are not in the team yet.'
            )}
          </Typography>
        )}
      </VersionDialog>
      <Suspense fallback={false}>
        <CharacterSingleSelectionModal
          show={!!picking}
          onHide={() => setPicking(undefined)}
          onSelect={(to) => {
            setPicking(undefined)
            const next =
              picking && pickVersionMember(members, swaps, picking, to)
            if (next) setSwaps(next)
          }}
          teamKeys={shown}
          selectedIndex={picking ? members.indexOf(picking) : -1}
        />
      </Suspense>
    </>
  )
}
