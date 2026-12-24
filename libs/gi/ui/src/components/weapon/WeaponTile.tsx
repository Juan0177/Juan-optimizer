import { BootstrapTooltip } from '@genshin-optimizer/common/ui'
import { imgAssets, weaponAsset } from '@genshin-optimizer/gi/assets'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  maxLevel,
  maxLevelLow,
  weaponMaxAscension,
} from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { getWeaponStat, weaponHasRefinement } from '@genshin-optimizer/gi/stats'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { quickTooltipProps } from '../artifact/ArtifactSetTooltip'
import { rowStatName } from '../gear/GearParts'
import { PickTile } from '../gear/PickTile'
import { weaponStatTexts } from '../gear/weaponStats'
import { WeaponDetails } from './WeaponDetails'
import { WeaponName } from './WeaponTrans'

/** A weapon of the game as it is at its highest level, nobody's */
export function weaponAtMax(key: WeaponKey, refinement = 1): ICachedWeapon {
  return {
    id: 'invalid',
    key,
    level: weaponHasRefinement(key) ? maxLevel : maxLevelLow,
    ascension: weaponMaxAscension[getWeaponStat(key).rarity],
    refinement: refinement as ICachedWeapon['refinement'],
    location: '',
    lock: false,
  }
}

/** A weapon of the game in a grid to press, with its stats at its highest level */
export function WeaponTile({
  weaponKey,
  withType = false,
  onClick,
}: {
  weaponKey: WeaponKey
  /** Its type's icon too, where all types are listed */
  withType?: boolean
  onClick: () => void
}) {
  const { t } = useTranslation(['page_team', 'page_weapon'])
  const weapon = useMemo(() => weaponAtMax(weaponKey), [weaponKey])
  const { rarity, weaponType } = getWeaponStat(weaponKey)
  const type = t(`page_weapon:weaponType.${weaponType}`)
  return (
    <BootstrapTooltip
      placement="top"
      disableInteractive
      enterDelay={500}
      enterNextDelay={500}
      {...quickTooltipProps}
      title={<WeaponDetails weapon={weapon} />}
    >
      <PickTile
        data-weapon-tile=""
        picture={weaponAsset(weaponKey, true)}
        rarity={rarity}
        name={<WeaponName weaponKey={weaponKey} />}
        detail={
          <>
            {withType && (
              <img
                src={imgAssets.weaponTypes[weaponType]}
                alt={type}
                width={16}
                height={16}
                style={{ opacity: 0.8 }}
              />
            )}
            <span>
              {weaponStatTexts(weapon)
                .map(({ key, text }) => `${rowStatName(key, t)} ${text}`)
                .join(' · ')}
            </span>
          </>
        }
        onClick={onClick}
      />
    </BootstrapTooltip>
  )
}
