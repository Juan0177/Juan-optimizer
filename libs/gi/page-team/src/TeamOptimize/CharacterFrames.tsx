import {
  type ActionFrameEdit,
  actionFrameProfiles,
  type FrameData,
  type FrameKind,
  type FrameProfile,
  flatActions,
  frameBaseKey,
  frameResult,
  openerActions,
  PARTICLE_ROW,
  type ParsedRotation,
  playedProfile,
  type SimulationResult,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { useSimText } from '@genshin-optimizer/gi/i18n'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import { Box, Button, ButtonBase, Typography } from '@mui/material'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FrameTeam, SelectFrame } from './FrameDataPanel'
import { cancelName, FrameFacts, type PlayedStep } from './FrameFacts'
import {
  caption,
  FrameCode,
  FrameDisclosure,
  FrameHeading,
  FrameSplit,
  frameRow,
  line,
} from './FrameLayout'
import type { HitLabel } from './hitLabel'
import { MemberAvatar } from './MemberAvatar'
import { actionName, FramesInput, seconds } from './RotationTiming'
import {
  FieldLabel,
  focusSx,
  hairline,
  memberName,
  numSx,
  PanelHeader,
  Pill,
  rowHoverSx,
  selectedSx,
  type,
} from './ui'

const cancels: FrameKind[] = [
  'normal',
  'charged',
  'skill',
  'burst',
  'dash',
  'jump',
  'plunge',
  'swap',
  'wait',
]

/** A member's edited actions (its particles have a setting of their own) */
function actionEdits(rows: FrameData[CharacterKey]) {
  const { [PARTICLE_ROW]: _, ...edits } = rows ?? {}
  return Object.keys(edits).length ? edits : undefined
}

export function CharacterFrames({
  member,
  team,
  select,
  open,
  setOpen,
  sim,
  frameData,
  setFrameData,
  rotation,
  onStep,
  hitLabel,
}: {
  hitLabel: HitLabel
  member: CharacterKey
  team: FrameTeam
  select: (ck: CharacterKey) => void
  open?: string
  setOpen: (key?: string) => void
  sim?: SimulationResult
  frameData: FrameData
  setFrameData: (data: FrameData) => void
  rotation?: ParsedRotation
  onStep: SelectFrame
}) {
  const { t } = useTranslation('page_team')
  const simText = useSimText()
  const { gender } = useDBMeta()
  const [filter, setFilter] = useState<'all' | 'used' | 'modes' | 'edited'>(
    'all'
  )
  const [kind, setKind] = useState('')
  const [expandedUses, showUses] = useState<string>()
  const rowsOf = frameData[member]
  const edits = useMemo(() => actionEdits(rowsOf), [rowsOf])
  const defaults = useMemo(
    () =>
      actionFrameProfiles(
        team,
        member,
        edits ? { [member]: edits } : undefined
      ),
    [member, team, edits]
  )
  const rows = new Map(defaults)
  const actions = rotation ? flatActions(rotation) : []
  const opener = rotation ? openerActions(rotation) : []
  const used = new Map<string, PlayedStep[]>()
  for (const a of sim?.actions ?? []) {
    if (a.characterKey !== member || !a.frameKey || !a.trace) continue
    const list = used.get(a.trace.key) ?? []
    list.push(a)
    used.set(a.trace.key, list)
    if (rows.has(a.trace.key)) continue
    const act =
      a.index !== undefined
        ? actions[a.index]?.action
        : a.openerIndex !== undefined
          ? opener[a.openerIndex]?.action
          : sim?.actionData?.[member]?.[a.frameKey]?.action
    const profile = act && playedProfile(a, act)
    if (profile) rows.set(profile.key, profile)
  }
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const id = requestAnimationFrame(() =>
      ref.current?.scrollIntoView?.({ block: 'nearest' })
    )
    return () => cancelAnimationFrame(id)
  }, [open])
  const save = (key?: string, edit?: ActionFrameEdit) => {
    const data = { ...frameData }
    const next = { ...edits }
    if (key && edit && Object.keys(edit).length) next[key] = edit
    else if (key) delete next[key]
    const particles = rowsOf?.[PARTICLE_ROW]
    const kept = particles && { [PARTICLE_ROW]: particles }
    if (key && Object.keys(next).length) data[member] = { ...next, ...kept }
    else {
      if (kept) data[member] = kept
      else delete data[member]
      if (filter === 'edited') {
        setFilter('all')
        setKind('')
      }
    }
    setFrameData(data)
  }
  const version = (profile: FrameProfile) =>
    !!profile.variant || profile.key.includes(':')
  const matching = [...rows.values()].filter((p) =>
    filter === 'used'
      ? used.has(p.key)
      : filter === 'edited'
        ? edits?.[p.key]
        : filter === 'modes'
          ? version(p)
          : true
  )
  const kinds = [...new Set(matching.map((p) => p.action.kind))]
  matching.sort(
    (a, b) =>
      Number(version(a)) - Number(version(b)) ||
      kinds.indexOf(a.action.kind) - kinds.indexOf(b.action.kind)
  )
  const visible =
    kind && matching.some((p) => p.action.kind === kind)
      ? matching.filter((p) => p.action.kind === kind)
      : matching
  const filters = [
    ['all', t('teamOpt.frames.all', 'All'), rows.size],
    ['used', t('teamOpt.frames.used', 'In use'), used.size],
    [
      'modes',
      t('teamOpt.frames.modes', 'Variants'),
      [...rows.values()].filter(version).length,
    ],
    [
      'edited',
      t('teamOpt.frames.edits', 'Edited'),
      Object.keys(edits ?? {}).length,
    ],
  ] as const

  const current = visible.find((p) => p.key === open) ?? visible[0]
  const rowData = (profile: FrameProfile) => {
    const { key, action, variant, trace } = profile
    const edited = edits?.[key]
    const baseKey = frameBaseKey(key)
    const base = key !== baseKey ? edits?.[baseKey] : undefined
    const inherited = !edited && base
    const edit = edited || base
    const label = variant?.label
      ? simText(variant.label)
      : actionName(t, action)
    const after = key.match(/[:-]after(\w+)$/)?.[1]
    const from = key.match(/:from(\d+)$/)?.[1]
    const mode = [
      variant?.mode && simText(variant.mode),
      key.includes('assisted') &&
        t('teamOpt.frames.assisted', 'With Xianyun’s Burst'),
      after &&
        t('teamOpt.frames.after', {
          defaultValue: 'After {{setup}}',
          setup: after,
        }),
      from &&
        t('teamOpt.frames.fromSwing', {
          defaultValue: 'Starts at N{{n}}',
          n: from,
        }),
    ]
      .filter(Boolean)
      .join(' · ')
    return {
      edit,
      inherited,
      base,
      label,
      mode,
      length: edit?.frames ?? trace.frames,
    }
  }
  const detail = (profile: FrameProfile) => {
    const { key, action } = profile
    const { edit, inherited, base, label, mode, length } = rowData(profile)
    const occurrences = used.get(key) ?? []
    return (
      <>
        <FrameHeading
          member={member}
          frames={length}
          title={`${action.text} · ${label}`}
          sub={[
            mode,
            t('teamOpt.frames.everyTeam', 'All teams'),
            inherited
              ? t('teamOpt.frames.inherited', 'Inherits base edits')
              : edit
                ? t('teamOpt.frames.edits', 'Edited')
                : undefined,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        {occurrences.length > 0 && (
          <Box sx={{ ...line, flexWrap: 'wrap', pb: 1.5, gap: 0.5 }}>
            <Typography sx={caption}>
              {t('teamOpt.frames.inTimeline', 'On timeline')}
            </Typography>
            {occurrences
              .slice(0, expandedUses === key ? undefined : 2)
              .map((a) => (
                <Pill
                  key={`${a.start}-${a.index ?? a.openerIndex}`}
                  onClick={() => onStep(a.index, a.start)}
                  sx={numSx}
                >
                  {seconds(a.start - (sim?.start ?? 0))} s
                </Pill>
              ))}
            {occurrences.length > 2 && (
              <Pill
                onClick={() => showUses(expandedUses === key ? undefined : key)}
              >
                {expandedUses === key
                  ? t('teamOpt.frames.less', 'Fewer')
                  : t('teamOpt.frames.more', {
                      defaultValue: '+{{n}} more',
                      n: occurrences.length - 2,
                    })}
              </Pill>
            )}
          </Box>
        )}

        <EditProfile
          hitLabel={hitLabel}
          key={key}
          member={member}
          profile={profile}
          edit={edit}
          inherited={!!inherited}
          hasBaseEdit={!!base}
          save={(e) => save(key, e)}
        />
      </>
    )
  }
  return (
    <>
      <Box
        sx={{
          ...line,
          px: { xs: 1.5, md: 2.5 },
          py: 1.25,
          borderBottom: hairline,
          flexWrap: 'wrap',
          gap: 0.75,
        }}
      >
        {team.members.map((m) => (
          <ButtonBase
            key={m}
            aria-pressed={m === member}
            aria-label={memberName(t, m, gender)}
            onClick={() => {
              select(m)
              setKind('')
              setFilter('all')
            }}
            sx={(theme) => ({
              ...focusSx,
              gap: 1,
              px: { xs: 0.6, md: 1.25 },
              py: 0.5,
              borderRadius: 1.5,
              ...(m === member ? selectedSx(theme) : rowHoverSx),
            })}
          >
            <MemberAvatar characterKey={m} size={31} />
            <Box
              sx={{
                display: { xs: 'none', md: 'block' },
                ...type.body,
                fontWeight: 600,
              }}
            >
              {memberName(t, m, gender)}
            </Box>
            {actionEdits(frameData[m]) && (
              <Box
                sx={{
                  position: 'absolute',
                  top: 2,
                  right: 2,
                  bgcolor: 'primary.main',
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                }}
              />
            )}
          </ButtonBase>
        ))}

        <Typography sx={{ ...type.title, display: { md: 'none' }, ml: 0.5 }}>
          {memberName(t, member, gender)}
        </Typography>
      </Box>
      <FrameSplit
        identity={member + current?.key}
        active={!!open && open === current?.key}
        back={() => setOpen()}
        detail={current && detail(current)}
        list={
          <>
            <Box
              sx={{
                ...line,
                px: 1.5,
                py: 1.25,
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                borderBottom: hairline,
              }}
            >
              <Box sx={{ ...line, flexWrap: 'wrap', gap: 0.5 }}>
                {filters.map(([value, label, count]) =>
                  count || filter === value ? (
                    <Pill
                      key={value}
                      selected={filter === value}
                      onClick={() => {
                        setOpen()
                        setFilter(value)
                        setKind('')
                      }}
                      sx={{ fontSize: 12, px: 1 }}
                    >
                      {label}
                    </Pill>
                  ) : null
                )}
              </Box>
              {kinds.length > 1 && (
                <Box
                  component="select"
                  value={kind}
                  onChange={(e) => {
                    setOpen()
                    setKind(e.target.value)
                  }}
                  aria-label={t(
                    'teamOpt.frames.filterAction',
                    'Filter by action'
                  )}
                  sx={(theme) => ({
                    minWidth: 104,
                    maxWidth: '100%',
                    font: 'inherit',
                    fontSize: 13,
                    px: 0.5,
                    height: 32,
                    border: 1,
                    borderRadius: 1,
                    borderColor: 'divider',
                    color: 'text.primary',
                    bgcolor: 'action.hover',
                    colorScheme: theme.palette.mode,
                  })}
                >
                  <option value="">
                    {t('teamOpt.frames.allActions', 'All actions')}
                  </option>
                  {kinds.map((k) => (
                    <option key={k} value={k}>
                      {cancelName(t, k)}
                    </option>
                  ))}
                </Box>
              )}
            </Box>
            <Box
              key={member + kind + filter}
              sx={{
                minHeight: 0,
                overflowY: 'auto',
                overscrollBehavior: 'contain',
                px: 1,
                py: 0.75,
                flex: 1,
              }}
            >
              {!rows.size && (
                <Typography sx={{ ...caption, p: 1.5 }}>
                  {t(
                    'teamOpt.frames.noKit',
                    'No frame data for this character yet.'
                  )}
                </Typography>
              )}
              {visible.map((profile) => {
                const { key, action } = profile
                const { label, edit, mode, length } = rowData(profile)
                const selected = key === current?.key
                return (
                  <Box
                    key={key}
                    ref={selected ? ref : undefined}
                    sx={frameRow(selected)}
                  >
                    <ButtonBase
                      aria-pressed={selected}
                      onClick={() => setOpen(key)}
                      sx={{
                        ...line,
                        ...focusSx,
                        textAlign: 'left',
                        minHeight: 44,
                        py: 0.75,
                        width: '100%',
                      }}
                    >
                      <FrameCode edited={!!edit}>{action.text}</FrameCode>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography
                          sx={{
                            ...type.body,
                            fontWeight: selected ? 650 : 500,
                          }}
                        >
                          {label}
                        </Typography>
                        {mode && <Box sx={caption}>{mode}</Box>}
                      </Box>
                      {edit && (
                        <Box sx={{ fontSize: 11.5, color: 'primary.main' }}>
                          {t('teamOpt.frames.edits', 'Edited')}
                        </Box>
                      )}
                      <Box sx={{ ...numSx, fontSize: 14, fontWeight: 650 }}>
                        {length} f
                      </Box>
                    </ButtonBase>
                  </Box>
                )
              })}
              {Object.keys(edits ?? {})
                .filter((k) => !rows.has(k))
                .map((k) => (
                  <Button
                    key={k}
                    color="inherit"
                    size="small"
                    onClick={() => save(k)}
                  >
                    {t('teamOpt.frames.unavailable', {
                      defaultValue: 'Reset unavailable edit · {{key}}',
                      key: k,
                    })}
                  </Button>
                ))}
            </Box>
            <Box
              sx={{
                px: 2,
                py: 1,
                borderTop: hairline,
                ...line,
                justifyContent: 'space-between',
              }}
            >
              <Box sx={caption}>{t('teamOpt.frames.units', '60 f = 1 s')}</Box>
              {edits && (
                <Button
                  size="small"
                  color="inherit"
                  startIcon={<RestartAltIcon />}
                  onClick={() => save()}
                  sx={{ mt: 0.5 }}
                >
                  {t('teamOpt.frames.resetCharacter', 'Reset this character')}
                </Button>
              )}
            </Box>
          </>
        }
      />
    </>
  )
}

function EditProfile({
  member,
  profile,
  edit = {},
  inherited,
  hasBaseEdit,
  save,
  hitLabel,
}: {
  hitLabel: HitLabel
  member: CharacterKey
  profile: FrameProfile
  edit?: ActionFrameEdit
  inherited: boolean
  hasBaseEdit: boolean
  save: (edit?: ActionFrameEdit) => void
}) {
  const { t } = useTranslation('page_team')
  const { trace, action } = profile
  const shifted = frameResult(trace, { frames: edit.frames })
  const actual = frameResult(trace, edit)
  const earliest = Math.min(
    actual.frames,
    ...Object.values(actual.framesInto ?? {}).filter(
      (n): n is number => n !== undefined
    )
  )
  const update = (field: 'frames' | 'hitDelay' | 'travel', value?: number) => {
    const next = { ...edit }
    if (value === undefined) delete next[field]
    else next[field] = value
    save(next)
  }
  const mapEdit = (
    field: 'framesInto' | 'hitlag',
    key: string,
    value?: number
  ) => {
    const next = { ...edit }
    const map: Record<string, number> = { ...next[field] }
    if (value === undefined) delete map[key]
    else map[key] = value
    if (Object.keys(map).length) next[field] = map
    else delete next[field]
    save(next)
  }
  const restoresBase =
    hasBaseEdit &&
    !inherited &&
    Object.values(edit).reduce<number>(
      (count, value) =>
        count + (typeof value === 'number' ? 1 : Object.keys(value).length),
      0
    ) === 1
  const input = (
    label: string,
    def: number,
    value: number | undefined,
    change: (v?: number) => void,
    min = 0,
    max = Number.MAX_SAFE_INTEGER,
    tip?: string
  ) => (
    <Box key={label} sx={{ py: 0.375 }}>
      <Box sx={{ ...line, justifyContent: 'space-between' }}>
        <FieldLabel
          tip={tip}
          sx={{ overflowWrap: 'anywhere', color: 'text.primary' }}
        >
          {label}
        </FieldLabel>
        <FramesInput
          value={value ?? def}
          defaultValue={def}
          label={`${action.text} · ${label}`}
          min={min}
          max={max}
          onChange={(v) => change(v === def && !hasBaseEdit ? undefined : v)}
        />
      </Box>
      {value !== undefined && (
        <Button
          sx={{ p: 0, minWidth: 0, fontSize: 12 }}
          size="small"
          startIcon={<RestartAltIcon />}
          onClick={() => change(inherited ? def : undefined)}
        >
          {inherited
            ? t('teamOpt.frames.useKitValue', {
                defaultValue: 'Use {{n}} f for this variant',
                n: def,
              })
            : restoresBase
              ? t('teamOpt.frames.restoreBase', 'Restore base edits')
              : value === def
                ? t('teamOpt.frames.removeOverride', {
                    defaultValue: 'Remove {{label}} override',
                    label,
                  })
                : t('teamOpt.frames.resetField', {
                    defaultValue: 'Reset {{label}} to {{n}} f',
                    label,
                    n: def,
                  })}
        </Button>
      )}
    </Box>
  )
  const pauses = Array.from(
    new Map(trace.pauses.map((p) => [p.key, p])).values()
  )
  const inputGrid = {
    display: 'grid',
    gridTemplateColumns: {
      xs: 'repeat(2,minmax(0,1fr))',
      sm: 'repeat(3,minmax(0,1fr))',
    },
    columnGap: 2,
    '& .MuiInputBase-root': { width: 70, flexShrink: 0 },
  }
  return (
    <Box sx={{ display: 'grid', gap: 1.5, minWidth: 0 }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(min(180px,100%),1fr))',
          gap: 1.5,
          '& .MuiInputBase-root': { width: 78, flexShrink: 0 },
        }}
      >
        {input(
          t('teamOpt.frames.length', 'Full length'),
          trace.frames,
          edit.frames,
          (v) => update('frames', v),
          1,
          undefined,
          inherited
            ? t(
                'teamOpt.frames.inheritHelp',
                'The first edit copies the base values to this variant. Reset the action to inherit them again.'
              )
            : t(
                'teamOpt.frames.lengthHelp',
                'Changing the length shifts all unedited cancel times by the same amount.'
              )
        )}
        {trace.hits.some((h) => h.direct && h.pause === undefined) ||
        edit.hitDelay !== undefined
          ? input(
              t('teamOpt.frames.hitDelay', 'Extra hit delay'),
              0,
              edit.hitDelay,
              (v) => update('hitDelay', v),
              0,
              undefined,
              t(
                'teamOpt.frames.hitDelayHelp',
                'Delays direct hits and their pauses. Action length and follow-up times stay the same.'
              )
            )
          : null}
        {trace.travel !== undefined &&
          input(
            t('teamOpt.frames.flightLabel', 'Projectile travel'),
            trace.travel,
            edit.travel,
            (v) => update('travel', v),
            0,
            600,
            t(
              'teamOpt.frames.importHelp',
              'Time from release to impact. Imports use kit travel times and may treat partial charges as full shots.'
            )
          )}
      </Box>
      <FrameFacts
        hitLabel={hitLabel}
        member={member}
        profile={profile}
        frames={shifted.frames}
        edited={!!Object.keys(edit).length}
        waitAt={
          actual.walkFrames ??
          (trace.dynamic
            ? (actual.framesInto?.wait ?? actual.frames)
            : earliest)
        }
        walkAt={actual.framesInto?.walk ?? actual.walkFrames ?? actual.frames}
      >
        <PanelHeader
          title={t('teamOpt.frames.cancels', 'Cancel into')}
          info={t(
            'teamOpt.frames.cancelHelp',
            'The next action selects its cancel time. Missing values use the full length. A step edit takes priority.'
          )}
          sx={{ mb: -0.5, color: 'text.primary' }}
        />
        <Box sx={inputGrid}>
          {cancels.map((kind) =>
            input(
              kind === 'wait'
                ? t('teamOpt.frames.queueLimit', 'Queue limit')
                : cancelName(t, kind),
              shifted.framesInto?.[kind] ?? shifted.frames,
              edit.framesInto?.[kind],
              (v) => mapEdit('framesInto', kind, v),
              0,
              undefined,
              kind === 'wait'
                ? t(
                    'teamOpt.frames.queueHelp',
                    'W can queue at the earliest cancel. A lower limit allows it sooner. The previous animation can still delay your next action.'
                  )
                : undefined
            )
          )}
        </Box>
        {pauses.length > 0 && (
          <FrameDisclosure
            title={t('teamOpt.frames.editLag', 'Hitlag per hit')}
            info={t(
              'teamOpt.frames.pauseHelp',
              'A hit can pause the attacker. Earlier swings include their pauses. A dash may wait for the last pause to end.'
            )}
          >
            <Box sx={inputGrid}>
              {pauses.map((p) => {
                const [swing, hit] = p.key.split('.').map(Number)
                return input(
                  t('teamOpt.frames.swingHit', {
                    defaultValue: 'N{{swing}} · hit {{hit}}',
                    swing: swing + 1,
                    hit: hit + 1,
                  }),
                  p.base,
                  edit.hitlag?.[p.key],
                  (v) => mapEdit('hitlag', p.key, v),
                  0,
                  60
                )
              })}
            </Box>
          </FrameDisclosure>
        )}
      </FrameFacts>
      {!inherited && !!Object.keys(edit).length && (
        <Button
          size="small"
          color="inherit"
          startIcon={<RestartAltIcon />}
          onClick={() => save()}
        >
          {t('teamOpt.frames.resetAction', {
            defaultValue: 'Reset {{action}}',
            action: action.text,
          })}
        </Button>
      )}
    </Box>
  )
}
