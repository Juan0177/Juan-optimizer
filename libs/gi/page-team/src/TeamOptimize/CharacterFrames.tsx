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
  type ParsedRotation,
  playedProfile,
  type SimulationResult,
  seconds,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import { alpha, Box, Button, ButtonBase, Typography } from '@mui/material'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FrameTeam, SelectFrame } from './FrameDataPanel'
import {
  cancelName,
  caption,
  FrameFacts,
  frameSummary,
  line,
  type PlayedStep,
} from './FrameFacts'
import { MemberAvatar } from './MemberAvatar'
import { actionName, FramesInput } from './RotationTiming'
import {
  focusSx,
  memberName,
  numSx,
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
}: {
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
  const { gender } = useDBMeta()
  const [filter, setFilter] = useState<'all' | 'used' | 'modes' | 'edited'>(
    'all'
  )
  const [kind, setKind] = useState('')
  const [expandedUses, showUses] = useState<string>()
  const edits = frameData[member]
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
      ref.current?.scrollIntoView?.({ block: 'start' })
    )
    return () => cancelAnimationFrame(id)
  }, [open])
  const save = (key?: string, edit?: ActionFrameEdit) => {
    const data = { ...frameData }
    const next = { ...edits }
    if (key && edit && Object.keys(edit).length) next[key] = edit
    else if (key) delete next[key]
    if (key && Object.keys(next).length) data[member] = next
    else delete data[member]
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
  return (
    <Box>
      <Box sx={{ px: 1.75, pt: 1.25, pb: 1 }}>
        <Box sx={{ ...line, gap: 0.75, mb: 1 }}>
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
                p: 0.5,
                borderRadius: 1.5,
                ...(m === member ? selectedSx(theme) : rowHoverSx),
              })}
            >
              <MemberAvatar characterKey={m} size={31} />
              {frameData[m] && (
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
          <Typography
            sx={{ ...type.title, ml: 0.25, overflowWrap: 'anywhere' }}
          >
            {memberName(t, member, gender)}
          </Typography>
        </Box>
        <Box sx={caption}>
          {t(
            'teamOpt.frames.everyTeam',
            'These edits apply to every team. Open an action for hits, cancels and sources.'
          )}
        </Box>
        <Box sx={{ ...line, flexWrap: 'wrap', gap: 0.5, mt: 1 }}>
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
                {label} {count}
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
            aria-label={t('teamOpt.frames.filterAction', 'Filter by action')}
            sx={(theme) => ({
              width: '100%',
              font: 'inherit',
              fontSize: 13,
              mt: 1,
              px: 1,
              height: 34,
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
        {edits && (
          <Button
            size="small"
            color="inherit"
            startIcon={<RestartAltIcon />}
            onClick={() => {
              save()
              setKind('')
              setFilter('all')
            }}
            sx={{ mt: 0.5 }}
          >
            {t('teamOpt.frames.resetCharacter', 'Reset this character')}
          </Button>
        )}
      </Box>
      {!rows.size && (
        <Typography sx={{ ...caption, px: 1.75 }}>
          {t('teamOpt.frames.noKit', 'No frame data for this character yet.')}
        </Typography>
      )}
      {visible.map((profile) => {
        const { key, variant, action, trace } = profile
        const edited = edits?.[key]
        const baseKey = frameBaseKey(key)
        const base = key !== baseKey ? edits?.[baseKey] : undefined
        const inherited = !edited && base
        const current = edited || inherited || undefined
        const selected = open === key
        const summary = frameSummary(t, trace)
        const label = variant?.label ?? actionName(t, action)
        const after = key.match(/[:-]after(\w+)$/)?.[1]
        const from = key.match(/:from(\d+)$/)?.[1]
        const occurrences = used.get(key) ?? []
        const length = current?.frames ?? trace.frames
        return (
          <Box
            key={key}
            ref={selected ? ref : undefined}
            sx={(theme) => ({
              borderTop: 1,
              borderColor: 'divider',
              scrollMarginTop: 4,
              ...(selected && {
                bgcolor: alpha(theme.palette.primary.main, 0.06),
                boxShadow: `inset 3px 0 ${theme.palette.primary.main}`,
              }),
            })}
          >
            <ButtonBase
              aria-expanded={selected}
              onClick={() => setOpen(selected ? undefined : key)}
              sx={{
                ...line,
                ...focusSx,
                ...rowHoverSx,
                px: 1.75,
                py: 1,
                textAlign: 'left',
                width: '100%',
                minHeight: 48,
              }}
            >
              <Box
                sx={{
                  minWidth: 35,
                  px: 0.5,
                  py: 0.35,
                  borderRadius: 1,
                  fontWeight: 650,
                  fontSize: 13,
                  textAlign: 'center',
                  bgcolor: 'action.selected',
                  maxWidth: 96,
                  overflowWrap: 'anywhere',
                }}
              >
                {action.text}
              </Box>
              <Box sx={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
                <Box sx={{ fontSize: 13.5, fontWeight: 600 }}>{label}</Box>
                {variant?.mode && <Box sx={caption}>{variant.mode}</Box>}
                {key.includes('assisted') && (
                  <Box sx={caption}>
                    {t('teamOpt.frames.assisted', 'With Xianyun’s Burst')}
                  </Box>
                )}
                {after && (
                  <Box sx={caption}>
                    {t('teamOpt.frames.after', {
                      defaultValue: 'After {{setup}}',
                      setup: after,
                    })}
                  </Box>
                )}
                {from && (
                  <Box sx={caption}>
                    {t('teamOpt.frames.fromSwing', {
                      defaultValue: 'Starts at N{{n}}',
                      n: from,
                    })}
                  </Box>
                )}
                {summary && (
                  <Box sx={{ ...caption, fontSize: 12 }}>{summary}</Box>
                )}
                {current && (
                  <Box sx={{ ...caption, color: 'primary.main' }}>
                    {inherited
                      ? t('teamOpt.frames.inherited', 'Inherits base edits')
                      : t('teamOpt.frames.edits', 'Edited')}
                  </Box>
                )}
              </Box>
              <Box
                sx={{
                  ...numSx,
                  fontSize: 14,
                  fontWeight: 650,
                  textAlign: 'right',
                }}
              >
                {length} f
                {occurrences.length > 0 && (
                  <Box sx={{ ...caption, fontSize: 11.5 }}>
                    {t('teamOpt.frames.used', 'In use')}
                  </Box>
                )}
              </Box>
              <ExpandMoreRoundedIcon
                sx={{
                  fontSize: 18,
                  color: 'text.secondary',
                  transform: selected ? 'rotate(180deg)' : 'none',
                }}
              />
            </ButtonBase>
            {selected && (
              <Box sx={{ px: 1.75, pb: 1.5 }}>
                {occurrences.length > 0 && (
                  <Box sx={{ ...line, flexWrap: 'wrap', pb: 1, gap: 0.5 }}>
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
                        onClick={() =>
                          showUses(expandedUses === key ? undefined : key)
                        }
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
                {inherited && (
                  <Typography sx={caption}>
                    {t(
                      'teamOpt.frames.inheritHelp',
                      'This variant uses the base action’s edits. Its first edit makes an independent copy. Reset the action to inherit again.'
                    )}
                  </Typography>
                )}
                <EditProfile
                  profile={profile}
                  edit={current}
                  inherited={!!inherited}
                  hasBaseEdit={!!base}
                  save={(e) => save(key, e)}
                />
              </Box>
            )}
          </Box>
        )
      })}
      {Object.keys(edits ?? {})
        .filter((k) => !rows.has(k))
        .map((k) => (
          <Button key={k} color="inherit" size="small" onClick={() => save(k)}>
            {t('teamOpt.frames.unavailable', {
              defaultValue: 'Reset unavailable edit · {{key}}',
              key: k,
            })}
          </Button>
        ))}
    </Box>
  )
}

function EditProfile({
  profile,
  edit = {},
  inherited,
  hasBaseEdit,
  save,
}: {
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
    max = Number.MAX_SAFE_INTEGER
  ) => (
    <Box key={label} sx={{ py: 0.375 }}>
      <Box sx={{ ...line, justifyContent: 'space-between' }}>
        <Typography sx={{ fontSize: 13, overflowWrap: 'anywhere' }}>
          {label}
        </Typography>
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
  const [more, showMore] = useState(false)
  return (
    <Box sx={{ display: 'grid', gap: 0.5 }}>
      {input(
        t('teamOpt.frames.length', 'Full length'),
        trace.frames,
        edit.frames,
        (v) => update('frames', v),
        1
      )}
      {trace.hits.some((h) => h.direct && h.pause === undefined) ||
      edit.hitDelay !== undefined ? (
        <>
          {input(
            t('teamOpt.frames.hitDelay', 'Extra hit delay'),
            0,
            edit.hitDelay,
            (v) => update('hitDelay', v)
          )}
          <Box sx={caption}>
            {t(
              'teamOpt.frames.hitDelayHelp',
              'Shifts direct hits and their pause markers. Follow-up tasks and action length keep their own clocks.'
            )}
          </Box>
        </>
      ) : null}
      {trace.travel !== undefined &&
        input(
          t('teamOpt.frames.flightLabel', 'Projectile travel'),
          trace.travel,
          edit.travel,
          (v) => update('travel', v),
          0,
          600
        )}
      <FrameFacts
        profile={profile}
        frames={shifted.frames}
        edited={!!Object.keys(edit).length}
      />
      {pauses.length > 0 && (
        <>
          <Button
            size="small"
            color="inherit"
            aria-expanded={more}
            onClick={() => showMore(!more)}
            endIcon={
              <ExpandMoreRoundedIcon
                sx={{ transform: more ? 'rotate(180deg)' : 'none' }}
              />
            }
            sx={{ justifyContent: 'space-between', px: 0 }}
          >
            {t('teamOpt.frames.editLag', 'Adjust hitlag per hit')}
          </Button>
          {more &&
            pauses.map((p) => {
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
        </>
      )}
      <Typography sx={{ ...type.title, mt: 0.75 }}>
        {t('teamOpt.frames.cancels', 'Cancel into')}
      </Typography>
      <Box sx={caption}>
        {t(
          'teamOpt.frames.cancelHelp',
          'The next action chooses the cancel. Full length shifts all unedited cancels together.'
        )}
      </Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2,minmax(0,1fr))',
          columnGap: 1.5,
          '& .MuiInputBase-root': { width: 70, flexShrink: 0 },
        }}
      >
        {cancels.map((kind) =>
          input(
            kind === 'wait'
              ? t('teamOpt.frames.queueLimit', 'Queue limit')
              : cancelName(t, kind),
            shifted.framesInto?.[kind] ?? shifted.frames,
            edit.framesInto?.[kind],
            (v) => mapEdit('framesInto', kind, v)
          )
        )}
      </Box>
      <Box sx={caption}>
        {actual.walkFrames !== undefined
          ? t('teamOpt.frames.walkQueue', {
              defaultValue: 'W and WK both use the walk cancel at {{n}} f.',
              n: actual.walkFrames,
            })
          : trace.dynamic
            ? t(
                'teamOpt.frames.channelQueue',
                'W uses the queue limit. The channel can delay the next step.'
              )
            : t('teamOpt.frames.queueHelp', {
                defaultValue:
                  'W starts at the earliest cancel ({{n}} f). Its queue limit can shorten that time. WK uses the walk cancel ({{walk}} f).',
                n: earliest,
                walk: actual.frames,
              })}
      </Box>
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
