import { clamp, getUnitStr } from '@genshin-optimizer/common/util'
import {
  artifactAsset,
  imgAssets,
  weaponAsset,
} from '@genshin-optimizer/gi/assets'
import type { ArtifactRarity, SubstatKey } from '@genshin-optimizer/gi/consts'
import {
  allElementWithPhyKeys,
  artMaxLevel,
  getLevelString,
} from '@genshin-optimizer/gi/consts'
import type {
  ICachedArtifact,
  ICachedSubstat,
  ICachedWeapon,
} from '@genshin-optimizer/gi/db'
import { getWeaponStat, weaponHasRefinement } from '@genshin-optimizer/gi/stats'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  artDisplayValue,
  artFigureText,
  getMainStatDisplayStr,
  getSubstatValue,
  getSubstatValuesPercent,
  sortedSubstatRolls,
} from '@genshin-optimizer/gi/util'
import type { PaletteColor, Theme } from '@mui/material'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { mainStatCaption, statName } from '../../util'
import { artifactLevelVariant } from '../artifact/util'
import { weaponStatTexts } from './weaponStats'

/** The colour of so many rolls (1 to 6), or of a roll so good: `--roll` for what has `g-r{n}` */
const rollColorsSx = (theme: Theme) =>
  Object.fromEntries(
    [1, 2, 3, 4, 5, 6].map((n) => [
      `& .g-r${n}`,
      {
        '--roll': (
          theme.palette[`roll${n}` as keyof Theme['palette']] as PaletteColor
        ).main,
      },
    ])
  )

/**
 * The look of a piece wherever it is shown: its picture (`g-pic`) with its level and main stat on
 * it, and its stats (`g-stats`) beside that, on whatever holds them: one style on the root and
 * plain elements inside, so a page of hundreds of them renders fast.
 */
export const pieceSx = (theme: Theme) =>
  ({
    ...rollColorsSx(theme),
    fontVariantNumeric: 'tabular-nums',
    '& .g-pic': {
      position: 'relative',
      flex: 1,
      minWidth: 0,
      overflow: 'hidden',
    },
    '& .g-art': {
      position: 'absolute',
      top: '-5%',
      left: '-5%',
      width: '110%',
      height: '110%',
      objectFit: 'contain',
    },
    '& .g-chip': {
      position: 'absolute',
      display: 'inline-flex',
      alignItems: 'center',
      height: 22,
      padding: '0 8px',
      fontSize: 12.5,
      fontWeight: 700,
      lineHeight: 1,
      whiteSpace: 'nowrap',
      borderRadius: '11px',
    },
    '& .g-level': {
      top: 6,
      left: 6,
      color: giTokens.ink,
      backgroundColor: `var(--roll, ${giTokens.parchment})`,
    },
    '& .g-refine': {
      right: 6,
      bottom: 6,
      color: giTokens.ink,
      backgroundColor: theme.palette.info.main,
    },
    '& .g-main': {
      bottom: 6,
      left: '50%',
      gap: '4px',
      height: 24,
      padding: '0 9px 0 7px',
      fontSize: 15,
      fontWeight: 600,
      color: '#fff',
      backgroundColor: 'rgba(17, 16, 20, .66)',
      borderRadius: '12px',
      transform: 'translateX(-50%)',
      // (as at a higher level)
      '& [data-assumed]': { color: theme.palette.warning.main },
    },
    // (four lines whatever the piece has: they are level with those beside it)
    '& .g-stats': {
      display: 'grid',
      gridTemplateRows: 'repeat(4, minmax(0, 1fr))',
      alignItems: 'center',
      flex: '0 0 var(--stats)',
      minWidth: 0,
      padding: '7px 8px 7px 9px',
      fontSize: 16,
      fontWeight: 500,
      '&:empty': { display: 'none' },
    },
    '& .g-stat': {
      display: 'flex',
      alignItems: 'center',
      gap: '5px',
      minWidth: 0,
      whiteSpace: 'nowrap',
      color: `var(--roll, ${theme.palette.text.primary})`,
      '& > svg': { flexShrink: 0 },
      // (one the character's damage does not use, or not counted)
      '&[data-dim]': { opacity: 0.4 },
      // (a line the piece gets at +4)
      '&[data-off]': { opacity: 0.5 },
    },
    // (its icon says it to who sees it)
    '& .g-sr': {
      position: 'absolute',
      width: 1,
      height: 1,
      overflow: 'hidden',
      clipPath: 'inset(50%)',
      whiteSpace: 'nowrap',
    },
    // a bar for each roll: taller, in a better colour, the better it was
    '& .g-rolls': {
      display: 'inline-flex',
      alignItems: 'flex-end',
      gap: '2px',
      height: 12,
      marginLeft: 'auto',
      '& i': {
        width: 3,
        borderRadius: 1,
        backgroundColor: 'var(--roll)',
        opacity: 0.85,
      },
    },
    '& .g-rv': {
      width: 32,
      fontSize: 12,
      fontWeight: 400,
      textAlign: 'right',
      color: theme.palette.text.secondary,
    },
  }) as const

/** A stat's name in a row: Crit Rate, ER, Hydro DMG */
export function rowStatName(key: string, t: TFunction) {
  if (key === 'eleMas' || key === 'enerRech_') return mainStatCaption(key, t)
  return statName(key).replace(/ Bonus$/, '')
}

/** An artifact's picture, with its level and its main stat on it */
export function ArtifactPicture({
  art: { rarity, level, mainStatKey, setKey, slotKey },
  t,
  mainStatLevel = 0,
  hideValues = false,
  children,
}: {
  art: ICachedArtifact
  /** Of `page_team` */
  t: TFunction
  /** The main stat as at this level, when the piece is lower */
  mainStatLevel?: number
  /** Its main stat by name (a piece not rolled yet) */
  hideValues?: boolean
  /** What else stands on it */
  children?: ReactNode
}) {
  const assumed = Math.max(Math.min(mainStatLevel, artMaxLevel[rarity]), level)
  const element = allElementWithPhyKeys.find((e) => mainStatKey.startsWith(e))
  return (
    <span className={`g-pic grad-${rarity}star`}>
      <img
        className="g-art"
        // (a theorycraft build without sets has pieces of none)
        src={setKey ? artifactAsset(setKey, slotKey) : imgAssets.slot[slotKey]}
        alt=""
        loading="lazy"
        decoding="async"
      />
      {!hideValues && (
        <span
          className={`g-chip g-level g-r${artifactLevelVariant(level).slice(-1)}`}
        >
          +{level}
        </span>
      )}
      <span className="g-chip g-main">
        <StatIcon
          statKey={mainStatKey}
          iconProps={{
            fontSize: 'inherit',
            sx: element && { color: `${element}.main` },
          }}
        />
        {hideValues ? (
          mainStatCaption(mainStatKey, t)
        ) : (
          <>
            <span className="g-sr">{rowStatName(mainStatKey, t)}</span>
            <span data-assumed={assumed !== level || undefined}>
              {getMainStatDisplayStr(mainStatKey, rarity, assumed)}
            </span>
          </>
        )}
      </span>
      {children}
    </span>
  )
}

/** An artifact's substats, one line each (the one it gets at +4 last, dimmed) */
export function SubstatLines({
  art: { substats, unactivatedSubstats, rarity },
  t,
  hideValues = false,
  counts,
  rolls = false,
}: {
  art: Pick<ICachedArtifact, 'substats' | 'unactivatedSubstats' | 'rarity'>
  /** Of `page_team` */
  t: TFunction
  /** By name only (a piece not rolled yet) */
  hideValues?: boolean
  /** The stats that matter: the others are dimmed (absent: all of them) */
  counts?: ReadonlySet<string>
  /** Each line's rolls too: a bar for each, and their value */
  rolls?: boolean
}) {
  const line = (stat: ICachedSubstat, off: boolean) => {
    if (!stat.key || !stat.value) return null
    const unit = getUnitStr(stat.key)
    return (
      <StatLine
        key={stat.key}
        statKey={stat.key}
        t={t}
        rolls={hideValues || off ? 0 : stat.rolls?.length}
        dim={!!counts && !counts.has(stat.key)}
        off={off}
      >
        {hideValues
          ? mainStatCaption(stat.key, t)
          : `${artFigureText(stat.value, unit)}${unit}`}
        {rolls && !hideValues && <RollBars stat={stat} rarity={rarity} />}
      </StatLine>
    )
  }
  return (
    <>
      {substats.map((stat) => line(stat, false))}
      {unactivatedSubstats?.map((stat) => line(stat, true))}
    </>
  )
}

function StatLine({
  statKey,
  t,
  rolls,
  dim = false,
  off = false,
  children,
}: {
  statKey: string
  /** Of `page_team` */
  t: TFunction
  rolls?: number
  dim?: boolean
  off?: boolean
  children: ReactNode
}) {
  return (
    <span
      className={`g-stat${rolls ? ` g-r${clamp(rolls, 1, 6)}` : ''}`}
      data-dim={dim || undefined}
      data-off={off || undefined}
    >
      <StatIcon
        statKey={statKey as never}
        iconProps={{ fontSize: 'inherit' }}
      />
      <span className="g-sr">{rowStatName(statKey, t)}</span>
      {children}
    </span>
  )
}

function RollBars({
  stat,
  rarity,
}: {
  stat: ICachedSubstat
  rarity: ArtifactRarity
}) {
  const key = stat.key as SubstatKey
  const rolls = stat.rolls ?? []
  const unit = getUnitStr(key)
  const max = getSubstatValue(key, rarity)
  const tiers = getSubstatValuesPercent(key, rarity)
  return (
    <>
      <span
        className="g-rolls"
        title={rolls.map((v) => artDisplayValue(v, unit)).join(' + ')}
      >
        {sortedSubstatRolls(rolls, stat.initialValue !== undefined).map(
          (v, i) => (
            <i
              // biome-ignore lint/suspicious/noArrayIndexKey: rolls have no id
              key={i}
              className={`g-r${clamp(7 - tiers.length + tiers.indexOf(v), 1, 6)}`}
              style={{ height: `${clamp((v / max) * 160 - 60, 35, 100)}%` }}
            />
          )
        )}
      </span>
      <span className="g-rv">{Math.round((stat.efficiency ?? 0) * 100)}%</span>
    </>
  )
}

/** A weapon's picture, with its level and refinement on it */
export function WeaponPicture({
  weapon: { key, level, ascension, refinement },
  children,
}: {
  weapon: ICachedWeapon
  /** What else stands on it */
  children?: ReactNode
}) {
  return (
    <span className={`g-pic grad-${getWeaponStat(key).rarity}star`}>
      <img
        className="g-art"
        src={weaponAsset(key, ascension >= 2)}
        alt=""
        loading="lazy"
        decoding="async"
      />
      <span className="g-chip g-level">{getLevelString(level, ascension)}</span>
      {weaponHasRefinement(key) && (
        <span className="g-chip g-refine">R{refinement}</span>
      )}
      {children}
    </span>
  )
}

/** A weapon's own stats, one line each */
export function WeaponStatLines({
  weapon,
  t,
}: {
  weapon: ICachedWeapon
  /** Of `page_team` */
  t: TFunction
}) {
  return weaponStatTexts(weapon).map(({ key, text }) => (
    <StatLine key={key} statKey={key} t={t}>
      {text}
    </StatLine>
  ))
}
