import { GeneralAutocomplete } from '@genshin-optimizer/common/ui'
import type {
  KqmBuild,
  KqmResult,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { kqmTalentLevel } from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  artifactDefIcon,
  characterAsset,
  weaponAsset,
} from '@genshin-optimizer/gi/assets'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import type { KqmCardData } from '@genshin-optimizer/gi/share-picture'
import {
  BETA_LABEL,
  cardRotations,
  joinNotes,
  kqmCardFace,
  readShareStyle,
} from '@genshin-optimizer/gi/share-picture'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import type {
  CompareChartData,
  CompareRow,
  InvestmentChartData,
} from '@genshin-optimizer/gi/ui'
import {
  CardImageDialog,
  COMPARE_CHART_WIDTH,
  compareChartArt,
  compareChartHeight,
  currentRelease,
  enemyDetails,
  renderCompareChart,
  renderInvestmentChart,
  safeName,
  TeamPictureDialog,
} from '@genshin-optimizer/gi/ui'
import IosShareRoundedIcon from '@mui/icons-material/IosShareRounded'
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded'
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded'
import {
  alpha,
  Box,
  Button,
  Divider,
  Menu,
  MenuItem,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material'
import type { TFunction } from 'i18next'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { picturedGameMode } from '../Enemy/gameMode'
import { shareIdOfTeam } from '../share/guest'
import { type ComparedKind, optionId, usualBase } from './compareBase'
import type { ConsPoint, InvestmentPath, MemberPoints } from './consInvestment'
import {
  CONSTELLATIONS,
  type ComboRotation,
  type ConsRotationTexts,
} from './consRotationTexts'
import {
  EveryWeaponButton,
  EveryWeaponProgress,
  useEveryWeapon,
} from './everyWeapon'
import { formatRateFull, localizeDecimal, secondsText } from './format'
import { InvestmentStart, type LineupMember } from './InvestmentParts'
import { KqmCardViewPicker, useKqmCardView } from './KqmCardViewPicker'
import { kqmStandardText } from './KqmStandard'
import { kqmLevelsText } from './kqmLevelsText'
import {
  betaOf,
  ER_NOTE,
  kqmCardDetails,
  kqmMembersStats,
  kqmStandardNote,
  shareStamp,
} from './kqmTeamCard'
import { MemberAvatar } from './MemberAvatar'
import {
  firstRotationNote,
  shownField,
  shownLength,
  usePacedPlay,
} from './rotationLength'
import { shownRotation } from './shownRotation'
import { type Top, TopPick, topRows } from './topRows'

type Picture = 'team' | 'weapons' | 'sets' | 'investments'

/** The Share tip was seen on this device */
const SHARE_TIP_KEY = 'kqm_share_tip_seen'

declare const __GO_BUILD_ID__: string

type ShareProps = {
  teamId: string
  result: KqmResult
  /** the settings the run was set up with */
  setup: TeamOpt
  members: TeamOptMember[]
  /** the member the comparisons are for (the one shown in the inspector) */
  characterKey: CharacterKey
  rotationTime?: number
}

/**
 * "Share": the result as pictures to post (Discord, Reddit, X): the team's card, and for the member
 * shown, its weapons and artifact sets compared by the team's damage
 */
export function KqmShareMenu({
  disabled,
  onShareInvestments,
  shown,
  runSettings,
  ...props
}: ShareProps & {
  disabled?: boolean
  /** the settings the result's damage is for (`setup` with the rotation as played) */
  runSettings: TeamOpt
  /** opens the investment comparison's picture (`TeamInvestment`, further down the page) */
  onShareInvestments?: () => void
  /**
   * The team as shown: the run's, or with other equipment picked in the inspector or a top team
   * picked. The team card shows it; the charts compare on the run's rankings.
   */
  shown?: KqmResult
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [open, setOpen] = useState<Picture>()
  // the first time there are results to share: a tip that this is where (once, per device). Not on
  // a shared team: it would cover the result that was opened to be seen
  const [tipSeen, setTipSeen] = useState(() => {
    if (shareIdOfTeam(props.teamId)) return true
    try {
      return !!globalThis.localStorage?.getItem(SHARE_TIP_KEY)
    } catch {
      return true
    }
  })
  const seeTip = () => {
    setTipSeen(true)
    try {
      globalThis.localStorage?.setItem(SHARE_TIP_KEY, '1')
    } catch {
      // (no storage: shown again next time)
    }
  }
  // (shown a moment after the results, once they are laid out)
  const [tipReady, setTipReady] = useState(false)
  useEffect(() => {
    if (tipSeen || disabled) return
    const id = setTimeout(() => setTipReady(true), 900)
    return () => clearTimeout(id)
  }, [tipSeen, disabled])
  const { characterKey: ck, result, members } = props
  const build = result.builds[ck]
  const setKey = build && Object.keys(build.sets)[0]
  // the members a chart can show (tabs in its dialog): the ranked ones (weapons, sets), the built
  // ones (investments); it opens on the one shown in the inspector
  const chartable = (picture: Picture) =>
    members
      .map((m) => m.characterKey)
      .filter((k) =>
        picture === 'investments' ? result.builds[k] : result.rankings[k]
      )
  const [member, setMember] = useState<CharacterKey>(ck)
  // the 100% picked for a member's weapons or sets, while the page is open
  const [bases, setBases] = useState<Partial<Record<string, string>>>({})
  // the weapons picture compares all of them, not only the run's
  const [everyWeapon, setEveryWeapon] = useState(false)
  // how many options are shown; absent: the best 20 of the run's, every weapon where all are compared
  const [top, setTop] = useState<Top>()
  const choose = (picture: Picture) => {
    setAnchor(null)
    if (picture === 'investments') return onShareInvestments?.()
    const keys = chartable(picture)
    setMember(keys.includes(ck) ? ck : (keys[0] ?? ck))
    setOpen(picture)
  }
  const tabs = open && open !== 'team' && (
    <MemberTabs keys={chartable(open)} value={member} onChange={setMember} />
  )
  const tipOpen = tipReady && !tipSeen && !disabled && !anchor
  /** a picture to make: its thumbnail, its name */
  const item = (picture: Picture, thumb: ReactNode, label: string) => (
    <MenuItem
      onClick={() => choose(picture)}
      disabled={picture !== 'team' && !chartable(picture).length}
      sx={{ gap: 1.5, py: 1, px: 1.25, borderRadius: 1, minHeight: 0 }}
    >
      <Box
        sx={{
          width: 32,
          height: 32,
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
          borderRadius: 1,
          bgcolor: 'rgba(255, 255, 255, 0.05)',
          overflow: 'hidden',
        }}
      >
        {thumb}
      </Box>
      <Typography sx={{ fontSize: 14.5, fontWeight: 500 }}>{label}</Typography>
    </MenuItem>
  )
  const icon = (src: string) => (
    <Box
      component="img"
      src={src}
      alt=""
      aria-hidden
      sx={{ width: 28, height: 28, objectFit: 'contain' }}
    />
  )
  return (
    <>
      <Tooltip
        open={tipOpen}
        arrow
        placement="bottom-end"
        disableFocusListener
        disableHoverListener
        disableTouchListener
        title={
          <Box sx={{ p: 0.5, maxWidth: 260 }}>
            <Typography sx={{ fontSize: 14, fontWeight: 650, mb: 0.5 }}>
              {t('teamOpt.kqm.share.tipTitle', 'Share these builds')}
            </Typography>
            <Typography sx={{ fontSize: 13, color: 'text.secondary', mb: 1 }}>
              {t(
                'teamOpt.kqm.share.tipBody',
                'A team card, and weapon, artifact set and constellation charts, as images for Discord, Reddit or X.'
              )}
            </Typography>
            <Button size="small" variant="contained" onClick={seeTip}>
              {t('teamOpt.kqm.share.tipOk', 'Got it')}
            </Button>
          </Box>
        }
        slotProps={{
          tooltip: {
            sx: {
              bgcolor: 'background.paper',
              color: 'text.primary',
              border: '1px solid rgba(236, 229, 216, 0.14)',
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
              borderRadius: 1.5,
              p: 1.25,
            },
          },
          arrow: { sx: { color: 'background.paper' } },
          // (under any window or panel open over the page)
          popper: { sx: { zIndex: 'speedDial' } },
        }}
      >
        {/* the results' main action after a run: a gold pill, larger than the rest */}
        <Button
          variant="outlined"
          startIcon={
            <IosShareRoundedIcon sx={{ fontSize: '19px !important' }} />
          }
          disabled={disabled}
          aria-haspopup="menu"
          onClick={(e) => {
            seeTip()
            setAnchor(e.currentTarget)
          }}
          sx={{
            height: 40,
            px: 2.25,
            borderRadius: 1,
            textTransform: 'none',
            fontSize: 14,
            fontWeight: 650,
            letterSpacing: '0.005em',
            color: giTokens.goldLight,
            borderColor: alpha(giTokens.gold, 0.5),
            bgcolor: alpha(giTokens.gold, 0.1),
            transition: 'background-color .15s, border-color .15s, color .15s',
            '& .MuiButton-startIcon': { mr: 0.875 },
            '&:hover': {
              borderColor: giTokens.gold,
              bgcolor: alpha(giTokens.gold, 0.18),
            },
            '&.Mui-focusVisible': {
              outline: `2px solid ${giTokens.gold}`,
              outlineOffset: 2,
            },
            '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          }}
        >
          {t('teamOpt.kqm.share.button', 'Share')}
        </Button>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        disableAutoFocusItem
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            sx: {
              mt: 0.75,
              minWidth: 260,
              borderRadius: 1.5,
              border: '1px solid rgba(236, 229, 216, 0.12)',
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
            },
          },
        }}
        MenuListProps={{ sx: { p: 0.75 } }}
      >
        {item(
          'team',
          <Box sx={{ display: 'flex' }}>
            {members.slice(0, 4).map((m, i) => (
              <Box
                key={m.characterKey}
                sx={{ ml: i ? -1.25 : 0, display: 'flex' }}
              >
                <MemberAvatar characterKey={m.characterKey} size={18} />
              </Box>
            ))}
          </Box>,
          t('teamOpt.kqm.share.team', 'Team card')
        )}
        <Divider sx={{ my: 0.75, mx: 0.5 }} />
        {item(
          'weapons',
          build && icon(weaponAsset(build.weapon.key, true)),
          t('teamOpt.kqm.share.weapons', 'Weapons')
        )}
        {item(
          'sets',
          setKey && icon(artifactDefIcon(setKey as never)),
          t('teamOpt.kqm.share.sets', 'Artifact sets')
        )}
        {onShareInvestments &&
          item(
            'investments',
            <TrendingUpRoundedIcon sx={{ fontSize: 20 }} />,
            t('teamOpt.invest.buttonShort', 'Investments')
          )}
      </Menu>
      {open === 'team' && (
        <TeamPicture
          {...props}
          result={shown ?? props.result}
          onClose={() => setOpen(undefined)}
        />
      )}
      {(open === 'weapons' || open === 'sets') && (
        <ComparePicture
          {...props}
          runSettings={runSettings}
          characterKey={member}
          kind={open}
          everyWeapon={everyWeapon && open === 'weapons'}
          onEveryWeapon={setEveryWeapon}
          top={top ?? (everyWeapon && open === 'weapons' ? 'all' : 20)}
          onTop={setTop}
          tabs={tabs}
          base={bases[`${open} ${member}`]}
          onBase={(id) =>
            setBases((all) => ({ ...all, [`${open} ${member}`]: id }))
          }
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  )
}

/** A chart's members, as tabs (face and name): which one it shows; `team`: a Team tab first */
function MemberTabs<V extends CharacterKey | 'team' = CharacterKey>({
  keys,
  value,
  onChange,
  team,
}: {
  keys: CharacterKey[]
  value: V
  onChange: (value: V) => void
  team?: string
}) {
  const { t } = useTranslation('charNames_gen')
  const { gender } = useDBMeta()
  const shown = (keys as string[]).includes(value) || (team && value === 'team')
  return (
    <Tabs
      value={shown ? value : false}
      onChange={(_, v: V) => onChange(v)}
      variant="scrollable"
      scrollButtons={false}
      sx={{ minHeight: 0 }}
    >
      {team && (
        <Tab
          value="team"
          sx={{ minHeight: 0, py: 1, px: 1.5, textTransform: 'none' }}
          label={
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Box sx={{ display: 'flex' }}>
                {keys.slice(0, 4).map((k, i) => (
                  <Box key={k} sx={{ ml: i ? -1 : 0, display: 'flex' }}>
                    <MemberAvatar characterKey={k} size={20} />
                  </Box>
                ))}
              </Box>
              {team}
            </Box>
          }
        />
      )}
      {keys.map((k) => (
        <Tab
          key={k}
          value={k}
          sx={{ minHeight: 0, py: 1, px: 1.5, textTransform: 'none' }}
          label={
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <MemberAvatar characterKey={k} size={24} />
              {t(`charNames_gen:${charKeyToLocGenderedCharKey(k, gender)}`)}
            </Box>
          }
        />
      ))}
    </Tabs>
  )
}

/** Names, icons and the standard's line, for every picture */
function useShareText(props: ShareProps) {
  const { t, i18n } = useTranslation([
    'page_team',
    'charNames_gen',
    'weaponNames_gen',
    'artifactNames_gen',
    // (the detailed team card's stat names)
    'keymap',
    // (the notes' line about the artifacts' rolls)
    'juanlab',
    'sheet',
    'sheet_gen',
    'stygian',
  ])
  const locale = i18n.language
  const { gender } = useDBMeta()
  const team = useTeam(props.teamId)
  const { result, setup, members } = props
  return useMemo(() => {
    const charName = (ck: CharacterKey) =>
      t(`charNames_gen:${charKeyToLocGenderedCharKey(ck, gender)}`)
    const weaponName = (key: string) => t(`weaponNames_gen:${key}`)
    const setName = (key: string) => t(`artifactNames_gen:${key}`)
    const keys = members
      .map((m) => m.characterKey)
      .filter((ck) => result.builds[ck])
    const talents = kqmTalentLevel(setup.kqm)
    const cons = (ck: CharacterKey) => result.constellations[ck] ?? 0
    // unreleased content the result rests on: a member, a build's weapon or sets
    const beta = betaOf(
      members.flatMap((m) => {
        const build = result.builds[m.characterKey]
        return [
          m.characterKey,
          ...(build ? [build.weapon.key, ...Object.keys(build.sets)] : []),
        ]
      })
    )
    return {
      t: t as unknown as TFunction,
      beta,
      gender,
      locale,
      teamName: team?.name ?? '',
      keys,
      cons,
      charName,
      weaponName,
      setName,
      mode: picturedGameMode(
        t as unknown as TFunction,
        setup.kqm?.energyCalculator
      ),
      // juanlab: our note (with the artifacts' rolls), and Stellar's levels above 90 after it
      standard: [
        kqmStandardNote(
          t as unknown as TFunction,
          talents,
          kqmStandardText(
            t as unknown as TFunction,
            setup.kqm,
            members.map((m) => m.characterKey)
          )
        ),
        kqmLevelsText(
          t as unknown as TFunction,
          setup.kqm,
          charName,
          members.map((m) => m.characterKey)
        ),
      ]
        .filter(Boolean)
        .join(' · '),
      teamLine: keys.map((ck) => `C${cons(ck)} ${charName(ck)}`).join('  ·  '),
    }
  }, [t, locale, gender, team?.name, setup, members, result])
}

/**
 * The hidden record of how a picture was made (`CardImageDialog`'s watermark; read back with
 * tools/site/read-share-png.mjs): the app's version and build, when, the team's KQM settings,
 * written rotation and result. Not the attacks themselves (the rotation makes them again): their
 * count per member.
 */
function shareRecord(
  database: ReturnType<typeof useDatabase>,
  props: ShareProps,
  s: ReturnType<typeof useShareText>,
  picture: Picture,
  beta: string[],
  /** with the team's name */
  named: boolean,
  extra?: Record<string, unknown>
) {
  const { teamId, result, setup, members, rotationTime, characterKey } = props
  const document = database.teams.get(teamId)?.rotationDocuments?.kqm
  const rotation = document?.UseAttacks === '1' ? undefined : document
  const { attacks, excludedArts: _, ...settings } = setup
  const count = (a: TeamOpt['attacks'] | undefined) =>
    Object.fromEntries(
      Object.entries(a ?? {}).map(([ck, list]) => [ck, list?.length ?? 0])
    )
  return {
    app: 'Juan-optimizer',
    version: currentRelease.version,
    build: typeof __GO_BUILD_ID__ === 'string' ? __GO_BUILD_ID__ : 'dev',
    site: globalThis.location?.host,
    generatedAt: new Date().toISOString(),
    picture,
    member: picture === 'team' ? undefined : characterKey,
    beta,
    gender: s.gender,
    team: {
      id: teamId,
      name: named ? s.teamName : undefined,
      members: members.map((m) => m.characterKey),
    },
    rotationTime,
    rotation: {
      text: rotation?.Text,
      opener: rotation?.Opener,
      timing: rotation?.Timing,
    },
    settings: { ...settings, attacks: count(attacks) },
    result: {
      total: result.after.total,
      members: result.after.members,
      constellations: result.constellations,
      energyRecharge: result.energyRecharge,
      builds: result.builds,
      assumed: result.assumed,
      optimized: result.optimized,
      rounds: result.rounds,
      played: result.played && {
        attacks: count(result.played.attacks),
        rotationTime: result.played.rotationTime,
        pace: result.played.pace,
        stalls: result.played.stalls,
      },
    },
    ...extra,
  }
}

export function TeamPicture({
  onClose,
  ...props
}: ShareProps & { onClose: () => void }) {
  const s = useShareText(props)
  const database = useDatabase()
  const { result, rotationTime, teamId } = props
  const paced = usePacedPlay(result.played)
  const { pace } = paced
  const played = shownField(paced)
  const { setup } = props
  // juanlab: l'immagine normale o Dettagliata (l'ultima scelta, in questo browser); le statistiche
  // fuori combattimento come la run aveva ogni membro (costellazione, talenti KQM), calcolate una
  // volta per vista e risultato; un membro le cui statistiche non si calcolano resta senza blocco
  const [view, setView] = useKqmCardView()
  const stats = useMemo(() => {
    if (view !== 'detailed') return undefined
    return kqmMembersStats(
      database,
      (
        Object.entries(result.builds) as [CharacterKey, KqmBuild | undefined][]
      ).map(([key, build]) => ({
        key,
        build,
        constellation: result.constellations[key] ?? 0,
      })),
      kqmTalentLevel(setup.kqm)
    )
  }, [view, database, result, setup])
  const team = useTeam(teamId)
  const written = team?.rotationDocuments?.kqm
  // (the enemy the run was for: the KQM tab's own as it was set up, else the team's)
  const enemy = setup.kqm?.enemy ?? team
  const data = useMemo((): KqmCardData => {
    // (field time: as the run played the rotation; a result saved before it was kept: the ER
    // calculator's, from the rotation or as typed)
    const calc = setup.kqm?.energyCalculator
    const total = result.after.total
    const names = s.keys.map((ck) => ({
      characterKey: ck,
      name: s.charName(ck),
    }))
    return {
      name: s.teamName,
      members: s.keys.map((ck) => {
        const build = result.builds[ck]!
        const damage = result.after.members[ck] ?? 0
        const fieldTime = calc?.members[ck]?.fieldTime
        const playedField = played?.[ck]
        return {
          ...kqmCardFace(ck, s.gender),
          name: s.charName(ck),
          constellation: s.cons(ck),
          weapon: {
            name: s.weaponName(build.weapon.key),
            refinement: build.weapon.refinement,
            icon: weaponAsset(build.weapon.key, true),
          },
          sets: Object.keys(build.sets).map((key) => ({
            name: s.setName(key),
            icon: artifactDefIcon(key as never),
          })),
          damage: formatRateFull(damage, undefined, s.locale),
          share: total > 0 ? damage / total : 0,
          field:
            playedField !== undefined
              ? secondsText(playedField.toFixed(1), s.locale)
              : rotationTime && fieldTime !== undefined
                ? secondsText(
                    ((fieldTime / 100) * rotationTime).toFixed(1),
                    s.locale
                  )
                : undefined,
          er: `${Math.round(result.energyRecharge[ck]?.value ?? 100)}%`,
          // juanlab: il suo blocco nella vista Dettagliata
          ...(stats?.[ck]
            ? { details: kqmCardDetails(s.t, stats[ck], s.locale) }
            : {}),
        }
      }),
      total: formatRateFull(total, undefined, s.locale),
      dps: rotationTime
        ? formatRateFull(total, rotationTime, s.locale)
        : undefined,
      seconds: rotationTime
        ? s.t('page_team:teamOpt.kqm.share.seconds', {
            defaultValue: '{{seconds}}s rotation',
            seconds: shownLength(rotationTime, pace),
          })
        : undefined,
      rotations: cardRotations(
        shownRotation(written, names, s.t),
        names,
        s.t('page_team:teamOpt.kqm.share.rotation', 'Rotation')
      ),
      ...(enemy ? { enemy: enemyDetails(s.t, enemy) } : {}),
      notes: joinNotes([
        s.mode,
        s.standard,
        rotationTime ? firstRotationNote(s.t, pace) : undefined,
      ]),
      // juanlab: cosa lasciano fuori le statistiche della vista Dettagliata
      ...(stats
        ? { detailsNote: s.t('page_team:teamOpt.card.erNote', ER_NOTE) }
        : {}),
      beta: s.beta.length ? BETA_LABEL : undefined,
      labels: {
        team: s.t('page_team:teamOpt.kqm.share.colTeam', 'Team'),
        damage: s.t('page_team:teamOpt.kqm.share.colDamage', 'Damage'),
        share: s.t('page_team:teamOpt.kqm.share.colShare', 'Share'),
        field: s.t('page_team:teamOpt.kqm.share.colField', 'Field'),
        er: 'ER',
        total: s.t('page_team:teamOpt.kqm.share.total', 'Total'),
        dpr: 'DPR',
        dps: 'DPS',
        enemy: s.t('page_team:teamOpt.kqm.share.enemy', 'Enemy'),
        notes: s.t('page_team:teamOpt.kqm.share.notes', 'Notes'),
        siteName: shareStamp(s.locale),
        member: s.t('page_team:teamOpt.kqm.share.colMember', 'Member'),
        weapon: s.t('page_team:teamOpt.kqm.share.colWeapon', 'Weapon'),
        sets: s.t('page_team:teamOpt.kqm.share.colSets', 'Artifacts'),
      },
    }
  }, [s, result, rotationTime, pace, played, written, setup, enemy, stats])
  const watermark = (named: boolean) =>
    shareRecord(database, props, s, 'team', s.beta, named, { view })
  return (
    <TeamPictureDialog
      use="picture-kqm"
      title={s.t('page_team:teamOpt.kqm.share.team', 'Team card')}
      alt={s.t('page_team:teamOpt.kqm.share.teamAlt', {
        defaultValue: 'The KQM builds of {{team}}',
        team: s.teamName,
      })}
      kind="kqm"
      teamId={teamId}
      data={data}
      watermark={watermark}
      // juanlab: Normale / Dettagliata
      view={<KqmCardViewPicker value={view} onChange={setView} />}
      fileSuffix={view === 'detailed' ? '-detailed' : ''}
      onClose={onClose}
    />
  )
}

/** A comparison's chart, and what is around it (the title, the team line) */
function useCompareChart(
  props: ShareProps,
  title: string,
  rows: CompareRow[] | undefined,
  /** the rows' weapons or sets (keys): unreleased ones mark the chart beta too */
  rowKeys: string[],
  showsAll = false
) {
  const s = useShareText(props)
  const { characterKey: ck, rotationTime } = props
  const beta = useMemo(() => betaOf([...s.beta, ...rowKeys]), [s.beta, rowKeys])
  const data = useMemo((): CompareChartData | undefined => {
    if (!rows?.length) return undefined
    const standard = [s.mode, s.standard].filter(Boolean).join(' · ')
    return {
      title,
      // (the team's and the member's own: the legend names them)
      subtitle: rows.some((r) => r.personal !== undefined)
        ? standard
        : rotationTime
          ? s.t('page_team:teamOpt.kqm.share.compareDps', {
              defaultValue: 'Team DPS · {{standard}}',
              standard,
            })
          : s.t('page_team:teamOpt.kqm.share.compareDmg', {
              defaultValue: 'Team damage · {{standard}}',
              standard,
            }),
      rows,
      showsAll,
      member: {
        ...kqmCardFace(ck, s.gender),
        ...compareChartArt(ck, s.gender),
      },
      team: s.keys.map((k) => ({
        ...kqmCardFace(k, s.gender),
        label: `C${s.cons(k)} ${s.charName(k)}`,
      })),
      footer: s.teamLine,
      beta: beta.length ? BETA_LABEL : undefined,
      labels: {
        unmet: s.t('page_team:teamOpt.kqm.share.unmet', 'ER unmet'),
        siteName: shareStamp(s.locale),
        decimal: localizeDecimal('.', s.locale), // juanlab: "12,5%" in Italian
        // (the constellation chart's two bars)
        team: rotationTime
          ? s.t('page_team:teamOpt.kqm.share.teamDps', 'Team DPS')
          : s.t('page_team:teamOpt.kqm.share.teamDmg', 'Team damage'),
        personal: rotationTime
          ? s.t('page_team:teamOpt.kqm.share.ownDps', {
              defaultValue: '{{name}} DPS',
              name: s.charName(ck),
            })
          : s.t('page_team:teamOpt.kqm.share.ownDmg', {
              defaultValue: '{{name}} damage',
              name: s.charName(ck),
            }),
      },
    }
  }, [s, rows, title, ck, rotationTime, beta, showsAll])
  return { data, beta, s }
}

/** An option of a comparison, told apart by its id */
/** `keys`: its weapon or sets */
type ComparedOption = CompareRow & { id: string; keys: string[] }

/** Which option of a comparison is its 100%: any of them, or the usual one (cleared) */
function BasePick({
  options,
  value,
  usual,
  unmetLabel,
  onChange,
}: {
  options: ComparedOption[]
  value: string
  usual: string | undefined
  unmetLabel: string
  onChange: (id: string | undefined) => void
}) {
  const { t } = useTranslation('page_team')
  const byId = new Map(options.map((o) => [o.id, o]))
  const base = byId.get(value)?.value || 1
  return (
    <GeneralAutocomplete
      size="small"
      label={t('teamOpt.kqm.share.base', '100% is')}
      options={options.map(({ id, label, tag }) => ({
        key: id,
        label: tag ? `${label} ${tag}` : label,
      }))}
      valueKey={value}
      onChange={(id) => onChange(id ?? undefined)}
      disableClearable={value === usual}
      clearText={t('teamOpt.kqm.share.baseReset', 'Back to the usual one')}
      toImg={(id) => (
        <Box component="span" sx={{ display: 'flex', flexShrink: 0 }}>
          {byId.get(id)?.icons.map(({ src }) => (
            <Box
              key={src}
              component="img"
              src={src}
              alt=""
              sx={{
                width: 26,
                height: 26,
                objectFit: 'contain',
                '& + &': { ml: -1 },
              }}
            />
          ))}
        </Box>
      )}
      toExItemLabel={(id) => {
        const { value: own = 0, unmet } = byId.get(id) ?? {}
        const share = `${((own / base) * 100).toFixed(1)}%`
        return unmet ? `${unmetLabel} · ${share}` : share
      }}
      slotProps={{
        popper: {
          placement: 'bottom-end',
          sx: { minWidth: 'min(400px, calc(100vw - 32px))' },
        },
      }}
    />
  )
}

function ComparePicture({
  kind,
  tabs,
  runSettings,
  everyWeapon,
  onEveryWeapon,
  top,
  onTop,
  base: picked,
  onBase,
  onClose,
  ...props
}: ShareProps & {
  kind: ComparedKind
  tabs: ReactNode
  runSettings: TeamOpt
  everyWeapon: boolean
  onEveryWeapon: (isOn: boolean) => void
  top: Top
  onTop: (top: Top) => void
  /** the 100% picked (`optionId`); absent, or not ranked now: the usual one */
  base?: string
  onBase: (id: string | undefined) => void
  onClose: () => void
}) {
  const s = useShareText(props)
  const database = useDatabase()
  const { result, characterKey: ck } = props
  const own = result.builds[ck]
  const every = useEveryWeapon({
    teamId: props.teamId,
    result,
    runSettings,
    characterKey: ck,
    isOn: everyWeapon,
  })
  const compared = everyWeapon ? every.weapons : result.rankings[ck]?.[kind]
  const options = useMemo((): ComparedOption[] | undefined => {
    if (!compared || !own) return undefined
    return compared.map((o) => {
      const ranked = { id: optionId(kind, o), value: o.total, unmet: o.unmet }
      if (kind === 'weapons')
        return {
          ...ranked,
          keys: [o.weapon.key],
          label: s.weaponName(o.weapon.key),
          tag: `R${o.weapon.refinement}`,
          icons: [
            {
              src: weaponAsset(o.weapon.key, true),
              rarity: getWeaponStat(o.weapon.key).rarity,
            },
          ],
        }
      const sets = Object.entries(o.sets)
      return {
        ...ranked,
        keys: Object.keys(o.sets),
        label: sets
          .map(([key, n]) =>
            sets.length > 1 ? `${s.setName(key)}` : `${n}× ${s.setName(key)}`
          )
          .join(' + '),
        icons: sets.map(([key]) => ({ src: artifactDefIcon(key as never) })),
      }
    })
  }, [compared, own, kind, s])
  const usual = useMemo(
    () => own && usualBase(kind, compared ?? [], own),
    [compared, own, kind]
  )
  const base = options?.some((o) => o.id === picked) ? picked : usual
  const shown = useMemo(
    () => options && topRows(options, top, base),
    [options, top, base]
  )
  const rows = useMemo(
    () =>
      shown?.map(
        ({ id, keys: _, ...row }): CompareRow => ({ ...row, base: id === base })
      ),
    [shown, base]
  )
  const title =
    kind === 'weapons'
      ? s.t('page_team:teamOpt.kqm.share.weaponsTitle', {
          defaultValue: 'Weapons · C{{cons}} {{name}}',
          cons: s.cons(ck),
          name: s.charName(ck),
        })
      : s.t('page_team:teamOpt.kqm.share.setsTitle', {
          defaultValue: 'Artifact sets · C{{cons}} {{name}}',
          cons: s.cons(ck),
          name: s.charName(ck),
        })
  const rowKeys = useMemo(() => shown?.flatMap((o) => o.keys) ?? [], [shown])
  const { data, beta } = useCompareChart(props, title, rows, rowKeys, true)
  const render = useMemo(() => data && (() => renderCompareChart(data)), [data])
  const watermark = () =>
    shareRecord(database, props, s, kind, beta, readShareStyle().name, {
      rows: rows?.map(({ label, tag, value, base, unmet }) => ({
        label: tag ? `${label} ${tag}` : label,
        value,
        base,
        unmet,
      })),
    })
  return (
    <CardImageDialog
      use="picture-compare"
      title={title}
      alt={title}
      fileName={`${safeName(s.charName(ck))}-${everyWeapon ? 'all-' : ''}${kind}`}
      aspectRatio={`${COMPARE_CHART_WIDTH} / ${compareChartHeight(rows, true)}`}
      render={render}
      watermark={watermark}
      placeholder={
        everyWeapon &&
        !every.weapons && (
          <EveryWeaponProgress count={every.count} failure={every.failure} />
        )
      }
      header={
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            columnGap: 3,
            rowGap: 1.5,
          }}
        >
          <Box sx={{ minWidth: 0 }}>{tabs}</Box>
          {options && base && (
            <Box
              sx={{
                display: 'flex',
                gap: 1.5,
                flex: { xs: '1 1 100%', md: '0 1 490px' },
                minWidth: 0,
                pt: 0.5,
                '& .MuiInputBase-input': {
                  fontSize: { md: 14 },
                  textOverflow: 'ellipsis',
                },
              }}
            >
              <TopPick count={options.length} value={top} onChange={onTop} />
              <Box sx={{ flex: '1 1 0', minWidth: 0 }}>
                <BasePick
                  options={options}
                  value={base}
                  usual={usual}
                  unmetLabel={s.t(
                    'page_team:teamOpt.kqm.share.unmet',
                    'ER unmet'
                  )}
                  onChange={onBase}
                />
              </Box>
            </Box>
          )}
          {kind === 'weapons' && (
            <Box sx={{ flex: '1 1 100%' }}>
              <EveryWeaponButton
                isOn={everyWeapon}
                isRunning={every.isRunning}
                onChange={onEveryWeapon}
              />
            </Box>
          )}
        </Box>
      }
      onClose={onClose}
    />
  )
}

const NO_KEYS: string[] = []
type ChartView = CharacterKey | 'team'

/**
 * The investment comparison as a picture: the team's, or a member's C0–C6. It is the page's own
 * comparison, with the same settings (`controls`), start and progress: what is compared here is
 * on the page too.
 */
export function InvestmentPicture({
  onClose,
  onGenerate,
  basePoint,
  points,
  paths,
  teamData,
  rotationsOf,
  combos,
  lineup,
  controls,
  start,
  progress,
  error,
  ...props
}: ShareProps & {
  onClose: () => void
  /** compare a member's C0–C6 */
  onGenerate: (member: CharacterKey) => void
  basePoint: ConsPoint
  points: MemberPoints
  /** the team's best upgrades at each cost, and their chart; absent: not compared yet */
  paths?: InvestmentPath[]
  teamData?: InvestmentChartData
  rotationsOf: Partial<Record<CharacterKey, ConsRotationTexts>>
  combos: ComboRotation[]
  lineup: LineupMember[]
  controls: (view: ChartView) => ReactNode
  /** before the team's comparison */
  start: ReactNode
  /** while something is compared */
  progress: ReactNode
  error?: string
}) {
  const database = useDatabase()
  const s = useShareText(props)
  const { keys, gender } = s
  const [view, setView] = useState<ChartView>('team')
  const done = view === 'team' ? !!teamData : !!points[view]
  const ck = view === 'team' ? undefined : view
  const memberRows = useMemo((): CompareRow[] | undefined => {
    if (!done || !ck) return undefined
    const ran = s.cons(ck)
    const at = (cons: number) =>
      cons === ran ? basePoint : points[ck]?.[cons]?.point
    // (per second when every rotation's length is known: rotations of different lengths compare
    // by DPS, not by damage per rotation)
    const shown = CONSTELLATIONS.flatMap((cons) => at(cons) ?? [])
    const perSecond = shown.every((p) => p.seconds)
    return CONSTELLATIONS.flatMap((cons) => {
      const p = at(cons)
      if (!p) return []
      const per = perSecond ? p.seconds! : 1
      return [
        {
          label: `C${cons}`,
          icons: [
            {
              src:
                characterAsset(
                  ck,
                  cons ? (`constellation${cons}` as 'constellation1') : 'icon',
                  gender
                ) ?? '',
            },
          ],
          value: p.team / per,
          personal: (p.members[ck] ?? 0) / per,
          base: cons === ran,
          unmet: p.unmet,
        },
      ]
    })
  }, [done, ck, s, basePoint, points, gender])
  const memberTitle = ck
    ? s.t('page_team:teamOpt.kqm.share.consTitle', {
        defaultValue: 'Constellations · {{name}}',
        name: s.charName(ck),
      })
    : ''
  const compare = useCompareChart(
    { ...props, characterKey: ck ?? props.characterKey },
    memberTitle,
    memberRows,
    NO_KEYS
  )

  const baseCost = teamData?.rows[0]?.cost
  const render = useMemo(() => {
    if (view === 'team')
      return teamData && (() => renderInvestmentChart(teamData))
    return compare.data && (() => renderCompareChart(compare.data!))
  }, [view, teamData, compare.data])
  const watermark = () =>
    shareRecord(
      database,
      { ...props, characterKey: ck ?? props.characterKey },
      s,
      'investments',
      view === 'team' ? s.beta : compare.beta,
      readShareStyle().name,
      {
        view,
        constellations: points,
        investment: paths?.map(({ point: _, ...path }) => path),
        investmentBaseCost: baseCost,
        constellationRotations: rotationsOf,
        combinationRotations: combos,
      }
    )

  const title = s.t('page_team:teamOpt.invest.title', 'Investment comparison')
  return (
    <CardImageDialog
      use="picture-investment"
      title={title}
      alt={(view === 'team' ? teamData?.title : memberTitle) ?? title}
      fileName={
        view === 'team'
          ? `${readShareStyle().name && s.teamName ? safeName(s.teamName) : 'team'}-investment`
          : `${safeName(s.charName(view))}-constellations`
      }
      aspectRatio={`${COMPARE_CHART_WIDTH} / ${compareChartHeight(memberRows)}`}
      render={render}
      watermark={watermark}
      header={
        <Box sx={{ display: 'grid', gap: 1.5 }}>
          <MemberTabs
            keys={keys}
            value={view}
            onChange={setView}
            team={s.t('page_team:teamOpt.kqm.share.consTeamTab', 'Team')}
          />
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 0.75,
            }}
          >
            {controls(view)}
          </Box>
        </Box>
      }
      placeholder={
        <Box sx={{ display: 'grid', gap: 1.5 }}>
          {error && !progress && (
            <Typography color="error" role="alert" sx={{ fontSize: 13 }}>
              {error}
            </Typography>
          )}
          {progress ? (
            <Box>{progress}</Box>
          ) : view === 'team' ? (
            start
          ) : (
            <InvestmentStart
              label={s.t(
                'page_team:teamOpt.kqm.share.constellations',
                'Constellations'
              )}
              headline={s.charName(view)}
              members={lineup.map((m) => ({
                ...m,
                included: m.characterKey === view,
              }))}
              actions={
                <Button
                  size="small"
                  variant="contained"
                  startIcon={<PlayArrowRoundedIcon sx={{ fontSize: 18 }} />}
                  onClick={() => onGenerate(view)}
                  sx={{ ...giCtaSx, minHeight: 36, px: 2, fontSize: 13.5 }}
                >
                  {s.t(
                    'page_team:teamOpt.invest.generateChart',
                    'Generate chart'
                  )}
                </Button>
              }
            >
              <Typography
                sx={{ mt: 0.75, fontSize: 13, color: 'text.secondary' }}
              >
                {s.t(
                  'page_team:teamOpt.invest.consPersonal',
                  'Compare team and personal damage from C0 through C6 with the other members unchanged.'
                )}
              </Typography>
            </InvestmentStart>
          )}
        </Box>
      }
      onClose={onClose}
    />
  )
}
