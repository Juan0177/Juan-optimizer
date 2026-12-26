import { ColorText } from '@genshin-optimizer/common/ui'
import type {
  ArtifactSetKey,
  ElementKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allElementWithPhyKeys,
  allWeaponKeys,
  nonTravelerCharacterKeys,
} from '@genshin-optimizer/gi/consts'
import { Translate } from '@genshin-optimizer/gi/i18n'
import { elementalData } from '@genshin-optimizer/gi/keymap'
import { ArtifactSetName, WeaponName } from '@genshin-optimizer/gi/ui'
import { Box, Tooltip } from '@mui/material'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { BuffEffect } from './buffs'
import { numSx } from './ui'

/**
 * Where a buff comes from, short: a character's talent ("Elemental Skill", "Elemental Burst",
 * "A1", "A4", "C2", a quest passive by its own name), else its weapon, artifact set or the
 * team's effect (a resonance, the Polestar Field). Its condition ("After hitting an opponent
 * with…") is for its tooltip.
 */
export function talentLabel(
  t: TFunction<'page_team'>,
  talent: string | undefined,
  owner?: string
): ReactNode {
  if (!talent) return undefined
  const cons = /^constellation(\d)$/.exec(talent)
  if (cons) return `C${cons[1]}`
  switch (talent) {
    case 'skill':
      return t('teamOpt.buff.skill', 'Elemental Skill')
    case 'burst':
      return t('teamOpt.buff.burst', 'Elemental Burst')
    case 'auto':
      return t('teamOpt.buff.auto', 'Normal Attack')
    case 'sprint':
      return t('teamOpt.buff.sprint', 'Sprint')
    case 'passive1':
      return 'A1'
    case 'passive2':
      return 'A4'
    case 'moonsign':
      return t('teamOpt.buff.moonsign', 'Moonsign')
    case 'lockedPassive':
      if ((nonTravelerCharacterKeys as readonly string[]).includes(owner ?? ''))
        return <Translate ns={`char_${owner}_gen`} key18="lockedPassive.name" />
      return t('teamOpt.buff.passive', 'Passive')
    default:
      return t('teamOpt.buff.passive', 'Passive')
  }
}

/** The resonances with switches, by their switch's name ('ShatteringIce', 'EnduringRockHit'…) */
const RESONANCE_ELEMENTS: readonly (readonly [string, ElementKey])[] = [
  ['FerventFlames', 'pyro'],
  ['SoothingWater', 'hydro'],
  ['HighVoltage', 'electro'],
  ['ShatteringIce', 'cryo'],
  ['ImpetuousWinds', 'anemo'],
  ['EnduringRock', 'geo'],
  ['SprawlingCanopy', 'dendro'],
  ['SprawlingGreenery', 'dendro'],
]

/** The element of a resonance's switch (`['resonance', 'EnduringRockHit']`: Geo) */
export function resonanceElement(
  path: readonly string[]
): ElementKey | undefined {
  if (path[0] !== 'resonance') return undefined
  return RESONANCE_ELEMENTS.find(([key]) => path[1]?.startsWith(key))?.[1]
}

/** A resonance by its element ("Geo Resonance"); its own name ("Enduring Rock") is for its tooltip */
export function ResonanceName({ element }: { element: ElementKey }) {
  const { t } = useTranslation('page_team')
  return (
    <>
      {t('teamOpt.buff.resonance', {
        element: elementalData[element].name,
        defaultValue: '{{element}} Resonance',
      })}
    </>
  )
}

/**
 * What a buff is called when whose it is says more than its own name: a weapon's or set's effect
 * by the item ("Harbinger of Dawn", not its passive "Vigorous"), a resonance by its element
 */
export function itemLabel(ref: {
  owner: string
  path: readonly string[]
}): ReactNode | undefined {
  const [sheetKey] = ref.path
  if (allWeaponKeys.includes(sheetKey as WeaponKey))
    return <WeaponName weaponKey={sheetKey as WeaponKey} />
  if (allArtifactSetKeys.includes(sheetKey as ArtifactSetKey))
    return <ArtifactSetName setKey={sheetKey as ArtifactSetKey} />
  const element = ref.owner === 'team' ? resonanceElement(ref.path) : undefined
  return element && <ResonanceName element={element} />
}

/** A buff's short name: its talent, else its item or the team effect it is (see `talentLabel`) */
export function useBuffSource() {
  const { t } = useTranslation('page_team')
  return (buff: {
    talent?: string
    title?: ReactNode
    label?: ReactNode
    name?: ReactNode
    ref?: { owner: string; path: readonly string[] }
  }): ReactNode =>
    talentLabel(t, buff.talent, buff.ref?.owner) ??
    (buff.ref && itemLabel(buff.ref)) ??
    buff.title ??
    buff.label ??
    buff.name
}

const ELEMENTS: readonly string[] = allElementWithPhyKeys
/**
 * A stat's short name in English ("Electro RES" for "Enemy Electro DMG RES", "Electro DMG" for
 * "Electro DMG Bonus"); other languages keep the sheet's own
 */
function shortStatName(
  stat: string | undefined,
  language: string
): string | undefined {
  if (!stat || !language.startsWith('en')) return undefined
  const [element, kind] = stat.split('_')
  if (!ELEMENTS.includes(element)) return undefined
  const name = elementalData[element as keyof typeof elementalData]?.name
  if (!name) return undefined
  if (stat === `${element}_enemyRes_`) return `${name} RES`
  if (stat === `${element}_dmg_` && kind === 'dmg') return `${name} DMG`
  return undefined
}

/** "+400", "−30%": a value with its sign (as the sheet gives it, unsigned when positive) */
function signedValue(value: ReactNode): ReactNode {
  if (typeof value !== 'string') return value
  if (/^[-−]/.test(value)) return `−${value.slice(1)}`
  if (/^[+\d]/.test(value) && !value.includes('×'))
    return value.startsWith('+') ? value : `+${value}`
  return value
}

/** The stat a buff raises, by its short name in its element's or reaction's colour */
export function EffectName({
  effect,
}: {
  effect: Pick<BuffEffect, 'name' | 'variant' | 'stat'>
}) {
  const { i18n } = useTranslation('page_team')
  return (
    <ColorText color={effect.variant}>
      {shortStatName(effect.stat, i18n.language ?? 'en') ?? effect.name}
    </ColorText>
  )
}

/** What a buff gives, value first: "+400 ATK", "−30% Electro RES" (else a line of what it does) */
export function EffectText({
  effect,
  dim = false,
  unused = false,
}: {
  effect: BuffEffect
  dim?: boolean
  /** A stat the hit does not use (its row's other effects do): faint, and says so */
  unused?: boolean
}) {
  const { t } = useTranslation('page_team')
  if (unused)
    return (
      <Tooltip
        arrow
        title={t('teamOpt.editor.statUnused', 'Not used by this hit')}
      >
        <Box component="span" sx={{ opacity: 0.4, display: 'inline-flex' }}>
          <EffectText effect={effect} dim={dim} />
        </Box>
      </Tooltip>
    )
  if (effect.struck)
    return (
      <Tooltip
        arrow
        title={t(
          'buffs.notStacked',
          'Not counted: a teammate gives the same, and it doesn’t stack'
        )}
      >
        <Box
          component="s"
          sx={{ opacity: 0.55, display: 'inline-flex', cursor: 'help' }}
        >
          <EffectText effect={{ ...effect, struck: false }} dim={dim} />
        </Box>
      </Tooltip>
    )
  if (effect.value === undefined)
    return (
      <Box
        component="span"
        sx={{ color: 'text.secondary', opacity: dim ? 0.55 : 1 }}
      >
        {effect.name}
      </Box>
    )
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'baseline',
        gap: 0.5,
        minWidth: 0,
        maxWidth: '100%',
        whiteSpace: 'nowrap',
        opacity: dim ? 0.55 : 1,
      }}
    >
      <Box
        component="span"
        sx={{ flexShrink: 0, fontWeight: 650, color: 'text.primary', ...numSx }}
      >
        {signedValue(effect.value)}
      </Box>
      <Box
        component="span"
        sx={{
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          color: 'text.secondary',
        }}
      >
        <EffectName effect={effect} />
      </Box>
    </Box>
  )
}
