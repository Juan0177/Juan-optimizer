import { BootstrapTooltip } from '@genshin-optimizer/common/ui'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { useDatabase, useWeapon } from '@genshin-optimizer/gi/db-ui'
import {
  getCharStat,
  getWeaponStat,
  weaponHasRefinement,
} from '@genshin-optimizer/gi/stats'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import LockOpenRoundedIcon from '@mui/icons-material/LockOpenRounded'
import LockRoundedIcon from '@mui/icons-material/LockRounded'
import { Skeleton } from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { quickTooltipProps } from '../artifact/ArtifactSetTooltip'
import { WearerButton } from '../character/WearerButton'
import {
  GearCardBody,
  GearCardRoot,
  WEAPON_CARD_HEIGHT,
} from '../gear/GearCard'
import { WeaponPassiveText } from '../gear/GearFace'
import { WeaponPicture, WeaponStatLines } from '../gear/GearParts'
import { WeaponDetails } from './WeaponDetails'
import { WeaponName } from './WeaponTrans'

type Props = {
  /** What a click on the card does (open it, choose it) */
  onClick?: (weaponId: string) => void
  onDelete?: (weaponId: string) => void
  /** Its lock can be changed here */
  canLock?: boolean
  canEquip?: boolean
  /** At its foot instead of who wears it */
  lead?: ReactNode
  /** Last at its foot */
  tag?: ReactNode
  /** What it does too: for a card higher than `WEAPON_CARD_HEIGHT` */
  passive?: boolean
}

/** A weapon in a list: its level and refinement, its two stats and its wearer */
export function WeaponCard({
  weaponId,
  ...rest
}: Props & { weaponId: string }) {
  const weapon = useWeapon(weaponId)
  if (!weapon) return null
  return (
    <Suspense
      fallback={
        <Skeleton
          variant="rounded"
          sx={{ height: '100%', minHeight: WEAPON_CARD_HEIGHT }}
        />
      }
    >
      <WeaponCardObj weapon={weapon} {...rest} />
    </Suspense>
  )
}

function WeaponCardObj({
  weapon,
  onClick,
  onDelete,
  canLock = false,
  canEquip = false,
  lead,
  tag,
  passive = false,
}: Props & { weapon: ICachedWeapon }) {
  const { t } = useTranslation(['page_weapon', 'ui'])
  const { t: tp } = useTranslation('page_team')
  const database = useDatabase()
  const { id, key, location, lock } = weapon
  const { weaponType } = getWeaponStat(key)
  const canWear = useCallback(
    (ck: CharacterKey) => getCharStat(ck).weaponType === weaponType,
    [weaponType]
  )
  const deleteLabel = lock
    ? t('cantDeleteLock')
    : location
      ? t('cantDeleteUsed', 'A weapon someone wears can’t be deleted')
      : t('delete', 'Delete')
  return (
    <GearCardRoot data-weapon-card="">
      <GearCardBody onClick={onClick && (() => onClick(id))}>
        <BootstrapTooltip
          placement="top"
          disableInteractive
          enterDelay={500}
          enterNextDelay={500}
          {...quickTooltipProps}
          title={<WeaponDetails weapon={weapon} />}
        >
          <span className="g-face">
            <WeaponPicture weapon={weapon} />
            <span className="g-stats">
              <span className="g-name">
                <WeaponName weaponKey={key} />
              </span>
              <span className="g-type">
                <img src={imgAssets.weaponTypes[weaponType]} alt="" />
                {t(`weaponType.${weaponType}`)}
              </span>
              <span className="g-two">
                <WeaponStatLines weapon={weapon} t={tp} />
              </span>
            </span>
          </span>
        </BootstrapTooltip>
        {passive && weaponHasRefinement(key) && (
          <span className="g-set">
            <WeaponPassiveText weapon={weapon} />
          </span>
        )}
      </GearCardBody>
      {canLock ? (
        <button
          type="button"
          className="g-btn g-lock"
          data-off={!lock || undefined}
          aria-pressed={lock}
          aria-label={t('ui:locked')}
          title={lock ? t('ui:locked') : t('ui:unlocked')}
          onClick={() => database.weapons.set(id, { lock: !lock })}
        >
          {lock ? <LockRoundedIcon /> : <LockOpenRoundedIcon />}
        </button>
      ) : (
        lock && (
          <span className="g-btn g-lock" title={t('ui:locked')}>
            <LockRoundedIcon />
          </span>
        )
      )}
      <div className="g-bar">
        {lead ?? (
          <WearerButton
            location={location}
            setLocation={
              canEquip
                ? (location) => database.weapons.set(id, { location })
                : undefined
            }
            filter={canWear}
            required={!!location}
          />
        )}
        {onDelete && (
          <button
            type="button"
            className="g-btn g-danger"
            disabled={lock || !!location}
            aria-label={deleteLabel}
            title={deleteLabel}
            onClick={() => onDelete(id)}
          >
            <DeleteOutlineRoundedIcon />
          </button>
        )}
        {tag}
      </div>
    </GearCardRoot>
  )
}
