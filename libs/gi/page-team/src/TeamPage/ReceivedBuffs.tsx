import { Fold, SqBadge, SuspenseTooltip } from '@genshin-optimizer/common/ui'
import { figureText } from '@genshin-optimizer/common/util'
import type { ElementKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import { CharacterName, resolveInfo } from '@genshin-optimizer/gi/ui'
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded'
import { Box, ButtonBase, Skeleton, Typography } from '@mui/material'
import { Fragment, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EffectName, ResonanceName } from '../TeamOptimize/buffText'
import { MemberAvatar } from '../TeamOptimize/MemberAvatar'
import {
  focusSx,
  hairline,
  numSx,
  rowHoverSx,
  tokens,
  type,
} from '../TeamOptimize/ui'
import type { BuffGiver, MemberBuff, MemberBuffs } from './memberBuffs'
import { sameBuffs } from './memberBuffs'

/** The resonance that gives a stat */
const RESONANCE_OF: Partial<Record<string, ElementKey>> = {
  atk_: 'pyro',
  hp_: 'hydro',
  critRate_: 'cryo',
  eleMas: 'dendro',
  all_dmg_: 'geo',
  shield_: 'geo',
  geo_enemyRes_: 'geo',
  staminaDec_: 'anemo',
  moveSPD_: 'anemo',
  cdRed_: 'anemo',
}

/** "+1,203", "−40%" */
const amount = (value: number, info: MemberBuff['info']) => {
  const { unit, fixed } = resolveInfo(info)
  const figure = figureText(
    Math.abs(value),
    unit,
    unit === '%' ? 1 : (fixed ?? 0)
  )
  return `${value < 0 ? '−' : '+'}${figure.replace(/\.0%$/, '%')}`
}

/**
 * What the team gives a member, with who gives it, folded (`buffs` undefined: being worked out). It
 * is as on the member's own Optimize tab
 */
export function ReceivedBuffs({ buffs }: { buffs: MemberBuffs | undefined }) {
  const { t } = useTranslation('page_team')
  const [open, setOpen] = useState(false)
  const id = useId()
  const count = buffs && buffs.used.length + buffs.unused.length
  if (count === 0) return null
  return (
    <Box
      component="section"
      sx={{
        borderRadius: tokens.radius.inset,
        bgcolor: tokens.panel,
        border: hairline,
        overflow: 'hidden',
      }}
    >
      <ButtonBase
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={id}
        sx={{
          width: '100%',
          justifyContent: 'flex-start',
          gap: 1,
          minHeight: 40,
          pl: 1.25,
          pr: 1,
          fontSize: 13.5,
          fontWeight: 600,
          textAlign: 'left',
          ...rowHoverSx,
          ...focusSx,
          '&:focus-visible': { outlineOffset: -2 },
        }}
      >
        {t('teamComponents.teamBuffs')}
        {count !== undefined && (
          <SqBadge color="success" sx={numSx}>
            {count}
          </SqBadge>
        )}
        <KeyboardArrowDownRoundedIcon
          sx={{
            ml: 'auto',
            fontSize: 20,
            color: 'text.secondary',
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform .18s',
          }}
        />
      </ButtonBase>
      <Fold in={open} unmountOnExit>
        <Box
          id={id}
          sx={{ px: 1.25, py: 0.75, borderTop: hairline, fontSize: 13 }}
        >
          {buffs
            ? sameBuffs(buffs.used).map((same) => (
                <Buff key={same[0].stat} same={same} />
              ))
            : ['90%', '80%', '60%'].map((width) => (
                <Skeleton key={width} width={width} height={24} />
              ))}
          {!!buffs?.unused.length && (
            <>
              <Typography sx={{ ...type.label, mt: 0.75, mb: 0.25 }}>
                {t('teamPage.buffsUnusedTip', 'None of its hits use these:')}
              </Typography>
              {sameBuffs(buffs.unused).map((same) => (
                <Buff key={same[0].stat} same={same} unused />
              ))}
            </>
          )}
        </Box>
      </Fold>
    </Box>
  )
}

/** Bonuses that come together often enough to be told in one name */
const TALENT_DMG = [
  'normal_dmg_',
  'charged_dmg_',
  'plunging_dmg_',
  'skill_dmg_',
  'burst_dmg_',
]

function BuffNames({ same }: { same: readonly MemberBuff[] }) {
  const { t } = useTranslation('page_team')
  const everyTalent = TALENT_DMG.every((stat) =>
    same.some((buff) => buff.stat === stat)
  )
  return same
    .filter(
      ({ stat }) =>
        !everyTalent || stat === TALENT_DMG[0] || !TALENT_DMG.includes(stat)
    )
    .map(({ stat, info }, i) => {
      const { name, variant } = resolveInfo(info)
      return (
        <Fragment key={stat}>
          {i > 0 && ', '}
          {everyTalent && stat === TALENT_DMG[0] ? (
            t(
              'teamPage.everyTalentDmg',
              'Normal, Charged, Plunging, Skill and Burst DMG'
            )
          ) : (
            <EffectName
              effect={{
                name,
                variant: variant === 'invalid' ? undefined : variant,
                stat,
              }}
            />
          )}
        </Fragment>
      )
    })
}

/** What is given, by whom, and how much of it (each one's part on hover) */
function Buff({
  same,
  unused,
}: {
  same: readonly MemberBuff[]
  unused?: boolean
}) {
  const [{ stat, value, givers, info }] = same
  return (
    <SuspenseTooltip
      arrow
      enterTouchDelay={0}
      leaveTouchDelay={8000}
      title={
        <Box sx={{ display: 'grid', gap: 0.5, p: 0.25, fontSize: 13 }}>
          {givers.map(({ from, value }) => (
            <Box
              key={from}
              sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}
            >
              <Giver from={from} stat={stat} size={20} />
              <Box component="span" sx={{ mr: 'auto' }}>
                <GiverName from={from} stat={stat} />
              </Box>
              <Box component="span" sx={{ ml: 1.5, fontWeight: 650, ...numSx }}>
                {amount(value, info)}
              </Box>
            </Box>
          ))}
        </Box>
      }
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          minHeight: 26,
          lineHeight: '18px',
          cursor: 'help',
          ...(unused && { opacity: 0.6 }),
        }}
      >
        <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
          <BuffNames same={same} />
        </Box>
        <Box
          component="span"
          sx={{ display: 'inline-flex', flexShrink: 0, gap: 0.25 }}
        >
          {givers.map(({ from }) => (
            <Giver key={from} from={from} stat={stat} size={18} />
          ))}
        </Box>
        <Box
          component="span"
          sx={{
            flexShrink: 0,
            minWidth: 44,
            textAlign: 'right',
            fontWeight: 650,
            ...numSx,
          }}
        >
          {amount(value, info)}
        </Box>
      </Box>
    </SuspenseTooltip>
  )
}

function Giver({
  from,
  stat,
  size,
}: {
  from: BuffGiver
  stat: string
  size: number
}) {
  if (from === 'reaction') return null
  if (from !== 'resonance')
    return <MemberAvatar characterKey={from} size={size} />
  const element = RESONANCE_OF[stat]
  return element ? (
    <ElementIcon
      ele={element}
      iconProps={{ sx: { fontSize: size, color: `${element}.main` } }}
    />
  ) : null
}

function GiverName({ from, stat }: { from: BuffGiver; stat: string }) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  if (from !== 'resonance' && from !== 'reaction')
    return <CharacterName characterKey={from} gender={gender} />
  const element = from === 'resonance' ? RESONANCE_OF[stat] : undefined
  if (element) return <ResonanceName element={element} />
  return (
    <span>
      {from === 'reaction'
        ? t('teamPage.buffFromReaction', 'Reaction')
        : t('teamPage.buffFromResonance', 'Elemental Resonance')}
    </span>
  )
}
