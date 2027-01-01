import {
  artifactAsset,
  characterAsset,
  imgAssets,
  weaponAsset,
} from '@genshin-optimizer/gi/assets'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  artMaxLevel,
  maxLevel,
} from '@genshin-optimizer/gi/consts'
import {
  useCharacter,
  useCharMeta,
  useDatabase,
  useDBMeta,
} from '@genshin-optimizer/gi/db-ui'
import {
  getCharEle,
  getCharStat,
  getWeaponStat,
  weaponHasRefinement,
} from '@genshin-optimizer/gi/stats'
import { ElementIcon, StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { countUse } from '@genshin-optimizer/gi/usage'
import FavoriteRoundedIcon from '@mui/icons-material/FavoriteRounded'
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded'
import type { Theme } from '@mui/material'
import { alpha, styled } from '@mui/material'
import type { ReactNode } from 'react'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { talentBoosts } from '../../util'
import { iconAsset } from '../../util/iconAsset'
import { ArtifactSetName } from '../artifact/ArtifactTrans'
import { cardButtonsSx, oncePerTheme } from '../gear/GearCard'
import { useGearTip } from '../gear/useGearTip'
import { ConsBadge, LevelBadge, TalentBadge } from './badges'
import { guidePath } from './guidePath'
import { CharacterName } from './Trans'

/** The height of its cards in a list (px) */
export const CHARACTER_CARD_HEIGHT = 208

const talentKeys = ['auto', 'skill', 'burst'] as const

/**
 * A character in a list: who it is, its level, constellation and talents, and its gear at a glance.
 * All of it is read as it is stored: a list of everyone works out nobody's stats.
 */
export function CharacterCard({
  characterKey,
  onClick,
}: {
  characterKey: CharacterKey
  onClick?: () => void
}) {
  const { t } = useTranslation('page_character')
  const database = useDatabase()
  const character = useCharacter(characterKey)
  const { gender } = useDBMeta()
  const { favorite } = useCharMeta(characterKey)
  if (!character) return null
  const { level, constellation, talent } = character
  const boosts = talentBoosts(character, gender)
  const content = (
    <>
      <CharacterBanner characterKey={characterKey}>
        <LevelBadge level={level} prefix={t('card.level', 'Lv.')} />
        <ConsBadge value={constellation} />
        <TalentBadge
          levels={talentKeys.map((key) => ({
            talent: key,
            level: talent[key] + boosts[key],
            boosted: !!boosts[key],
          }))}
        />
      </CharacterBanner>
      <CharacterGear characterKey={characterKey} />
    </>
  )
  const favoriteLabel = favorite
    ? t('card.unfavorite', 'Remove from favorites')
    : t('card.favorite', 'Add to favorites')
  return (
    <CharacterCardRoot data-character-card={characterKey}>
      {onClick ? (
        <button type="button" className="c-body" onClick={onClick}>
          {content}
        </button>
      ) : (
        <div className="c-body">{content}</div>
      )}
      <button
        type="button"
        className="g-btn c-fav"
        aria-pressed={favorite}
        aria-label={favoriteLabel}
        title={favoriteLabel}
        onClick={() =>
          database.charMeta.set(characterKey, { favorite: !favorite })
        }
      >
        <FavoriteRoundedIcon />
      </button>
      {onClick && (
        <a
          className="c-guide"
          href={guidePath(characterKey)}
          target="_blank"
          rel="noopener"
          onClick={() => countUse('guide')}
        >
          <MenuBookRoundedIcon />
          {t('card.guide', 'Guide')}
        </a>
      )}
    </CharacterCardRoot>
  )
}

/** Who it is on its art, with `children` (its level, constellation and talents) under the name */
export function CharacterBanner({
  characterKey,
  children,
}: {
  characterKey: CharacterKey
  children: ReactNode
}) {
  const { gender } = useDBMeta()
  const element = getCharEle(characterKey)
  const banner = characterAsset(characterKey, 'banner', gender)
  return (
    <span className="c-top">
      {banner && (
        <img
          className="c-banner"
          src={banner}
          alt=""
          loading="lazy"
          decoding="async"
        />
      )}
      <img
        className="c-face"
        src={iconAsset(characterKey, gender)}
        alt=""
        loading="lazy"
        decoding="async"
      />
      <span className="c-info">
        <span className="c-name">
          <ElementIcon
            ele={element}
            iconProps={{ sx: { color: `${element}.main` } }}
          />
          <span>
            <CharacterName characterKey={characterKey} gender={gender} />
          </span>
        </span>
        <span className="c-stars" aria-hidden>
          {'★'.repeat(getCharStat(characterKey).rarity)}
        </span>
        <span className="c-badges">{children}</span>
      </span>
    </span>
  )
}

/** Its weapon and five pieces (a level only where it is not the highest), and its sets by name */
function CharacterGear({ characterKey }: { characterKey: CharacterKey }) {
  const { t } = useTranslation('page_character')
  const database = useDatabase()
  const character = database.chars.get(characterKey)
  const weapon = database.weapons.get(character?.equippedWeapon)
  const arts = allArtifactSlotKeys.map((slotKey) => ({
    slotKey,
    art: database.arts.get(character?.equippedArtifacts[slotKey]),
  }))
  const pieces = new Map<string, number>()
  for (const { art } of arts)
    if (art) pieces.set(art.setKey, (pieces.get(art.setKey) ?? 0) + 1)
  const sets = [...pieces]
    .filter(([, n]) => n > 1)
    .map(([setKey, n]) => ({ setKey, n: n >= 4 ? 4 : 2 }))
  const tip = useGearTip()
  return (
    <span {...tip.on}>
      {tip.element}
      <span className="c-gear">
        {weapon && (
          <span
            className={`c-tile grad-${getWeaponStat(weapon.key).rarity}star`}
            data-tip-weapon={weapon.id}
          >
            <img
              src={weaponAsset(weapon.key, weapon.ascension >= 2)}
              alt=""
              loading="lazy"
              decoding="async"
            />
            {weapon.level < maxLevel ? (
              <span className="c-mark" data-low="">
                {weapon.level}
              </span>
            ) : (
              weaponHasRefinement(weapon.key) && (
                <span className="c-mark">R{weapon.refinement}</span>
              )
            )}
          </span>
        )}
        {arts.map(({ slotKey, art }) =>
          art ? (
            <span
              key={slotKey}
              className={`c-tile grad-${art.rarity}star`}
              data-tip-artifact={art.id}
            >
              <img
                src={artifactAsset(art.setKey, slotKey)}
                alt=""
                loading="lazy"
                decoding="async"
              />
              <span
                className="c-mark"
                data-low={art.level < artMaxLevel[art.rarity] || undefined}
              >
                {art.level < artMaxLevel[art.rarity] ? (
                  `+${art.level}`
                ) : (
                  <StatIcon
                    statKey={art.mainStatKey}
                    iconProps={{ fontSize: 'inherit' }}
                  />
                )}
              </span>
            </span>
          ) : (
            <span key={slotKey} className="c-tile" data-empty="">
              <img src={imgAssets.slot[slotKey]} alt="" />
            </span>
          )
        )}
      </span>
      <span className="c-sets">
        {sets.length
          ? sets.map(({ setKey, n }, i) => (
              <Fragment key={setKey}>
                {i > 0 && ' · '}
                <span data-tip-set={`${setKey}:${n}`}>
                  <b>{n}×</b> <ArtifactSetName setKey={setKey as never} />
                </span>
              </Fragment>
            ))
          : pieces.size
            ? t('card.noSet', 'No set effect')
            : t('card.noArtifacts', 'No artifacts')}
      </span>
    </span>
  )
}

const TOP = 112
const characterCardStyles = (theme: Theme) =>
  ({
    ...cardButtonsSx(theme),
    position: 'relative',
    height: '100%',
    minWidth: 0,
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: giTokens.panel,
    fontVariantNumeric: 'tabular-nums',
    // (over the art, which would cover a shadow of the root's own)
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: 0,
      borderRadius: 12,
      boxShadow: `inset 0 0 0 1px ${giTokens.hairline}`,
      transition: 'box-shadow .12s',
      pointerEvents: 'none',
    },
    '&:hover::after': {
      boxShadow: `inset 0 0 0 1px ${giTokens.hairlineStrong}`,
    },
    '& .c-body': {
      display: 'flex',
      flexDirection: 'column',
      width: '100%',
      height: '100%',
      borderRadius: 12,
    },
    '& .c-top': {
      position: 'relative',
      display: 'flex',
      height: TOP,
      flexShrink: 0,
      '&::after': {
        content: '""',
        position: 'absolute',
        inset: 0,
        background: `linear-gradient(to top, ${giTokens.panel}, ${alpha(giTokens.panel, 0)} 45%)`,
      },
    },
    '& .c-banner': {
      position: 'absolute',
      inset: 0,
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      filter: 'brightness(.5) saturate(1.05)',
      transition: 'filter .16s',
    },
    '& button.c-body:hover .c-banner': {
      filter: 'brightness(.62) saturate(1.1)',
    },
    '& .c-face': {
      position: 'relative',
      width: TOP,
      height: TOP,
      flexShrink: 0,
      objectFit: 'contain',
      objectPosition: 'bottom',
    },
    '& .c-info': {
      position: 'relative',
      zIndex: 1,
      flex: 1,
      minWidth: 0,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
      padding: '0 8px 12px 6px',
    },
    '& .c-name': {
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      minWidth: 0,
      fontSize: 17,
      fontWeight: 700,
      letterSpacing: '-0.015em',
      lineHeight: 1.25,
      color: theme.palette.text.primary,
      textShadow: '0 1px 8px rgba(0, 0, 0, .7)',
      '& svg': { flexShrink: 0, fontSize: 19 },
      '& > span': {
        display: '-webkit-box',
        WebkitBoxOrient: 'vertical',
        WebkitLineClamp: 2,
        overflow: 'hidden',
      },
    },
    '& .c-stars': {
      marginTop: '1px',
      fontSize: 11,
      lineHeight: 1.3,
      letterSpacing: '1px',
      color: '#f0b849',
      textShadow: '0 1px 4px rgba(0, 0, 0, .6)',
    },
    '& .c-badges': {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '4px',
      marginTop: '9px',
      '& > *': { backdropFilter: 'none' },
    },
    '& .c-fav': {
      position: 'absolute',
      zIndex: 1,
      top: '6px',
      right: '6px',
      opacity: 0,
      filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, .7))',
      '&[aria-pressed="true"]': {
        opacity: 1,
        color: theme.palette.error.main,
      },
      '&:focus-visible': { opacity: 1 },
    },
    '&:hover .c-fav': { opacity: 1 },
    '@media (hover: none)': { '& .c-fav': { opacity: 1 } },
    '& .c-gear': {
      display: 'grid',
      gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
      gap: '6px',
      padding: '10px 12px 0',
    },
    '& .c-tile': {
      position: 'relative',
      height: 46,
      borderRadius: 8,
      overflow: 'hidden',
      '& img': {
        display: 'block',
        width: '100%',
        height: '100%',
        objectFit: 'contain',
      },
      '&[data-empty]': {
        backgroundColor: giTokens.panelDark,
        boxShadow: `inset 0 0 0 1px ${giTokens.hairline}`,
        '& img': { padding: '12px', opacity: 0.35 },
      },
    },
    '& .c-mark': {
      position: 'absolute',
      right: 0,
      bottom: 0,
      display: 'grid',
      placeItems: 'center',
      minWidth: 17,
      height: 15,
      padding: '0 4px',
      borderTopLeftRadius: 6,
      fontSize: 10.5,
      fontWeight: 700,
      color: '#fff',
      background: 'rgba(8, 8, 10, .68)',
      '&[data-low]': { color: theme.palette.warning.light },
    },
    '& .c-sets': {
      display: 'block',
      padding: '8px 12px 0',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      fontSize: 12.5,
      lineHeight: 1.35,
      color: theme.palette.text.secondary,
      '& b': { fontWeight: 650, color: alpha(giTokens.parchment, 0.85) },
    },
    // (over the end of a long line of sets, which goes under it)
    '& .c-guide': {
      position: 'absolute',
      zIndex: 1,
      right: '12px',
      bottom: '12px',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '5px',
      height: 24,
      padding: '0 9px 0 8px',
      borderRadius: '12px',
      fontSize: 12,
      fontWeight: 600,
      textDecoration: 'none',
      color: theme.palette.text.secondary,
      backgroundColor: giTokens.panel,
      boxShadow: `inset 0 0 0 1px ${giTokens.hairlineStrong}, -10px 0 10px 4px ${giTokens.panel}`,
      transition: 'color .12s, background-color .12s',
      '& svg': { fontSize: 14 },
      // (room for a finger)
      '&::before': {
        content: '""',
        position: 'absolute',
        inset: '-8px -12px -12px',
      },
      '&:hover': {
        color: giTokens.goldLight,
        backgroundColor: giTokens.panelRaised,
      },
      '&:focus-visible': { outline: `2px solid ${giTokens.gold}` },
    },
  }) as const

/** The card's surface, with the styles of what is in it */
export const CharacterCardRoot = styled('div')(
  oncePerTheme(characterCardStyles)
)
