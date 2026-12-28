import {
  afterPaint,
  CardThemed,
  ModalWrapper,
  useOptimisticValue,
} from '@genshin-optimizer/common/ui'
import { setBuffsByHand } from '@genshin-optimizer/engine/team'
import { teamRotationScope } from '@genshin-optimizer/gi/db'
import {
  TeamCharacterContext,
  useDatabase,
  useOptConfig,
} from '@genshin-optimizer/gi/db-ui'
import { DataContext, resolveInfo } from '@genshin-optimizer/gi/ui'
import { useCounted } from '@genshin-optimizer/gi/usage'
import { Box, Button, Typography } from '@mui/material'
import { memo, useContext, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useRotationTarget } from '../CharacterDisplay/RotationTarget'
import { BuildFigure } from '../CharacterDisplay/Tabs/TabOptimize/Components/BuildFigure'
import { OptTargetButton } from '../CharacterDisplay/Tabs/TabOptimize/Components/OptTargetButton'
import { TeamOptimizeAdvice } from '../CharacterDisplay/Tabs/TabOptimize/Components/TeamOptimizeAdvice'
import { targetText } from '../CharacterDisplay/Tabs/TabOptimize/Components/targetText'
import { formatRateFull } from '../TeamOptimize/format'
import { DialogHead } from '../TeamOptimize/OptionTile'
import { hairline, tokens, type } from '../TeamOptimize/ui'
import { BuffBoard } from './BuffBoard'
import { BuffRow } from './BuffRow'
import type { PageBuff } from './usePageBuffs'
import { usePageBuffs, useResetBuffs, useTargetWorth } from './usePageBuffs'

/**
 * The team's buffs to set by hand for a character's own pages, as they were set before rotations
 * timed them: each with what it gives, and what it is worth for the optimization target
 */
export function TeamBuffsDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('page_team')
  useCounted('buffs', open)
  const { teamData } = useContext(DataContext)
  const titleId = useId()
  // (a card for each member beside each other)
  const maxWidth = [760, 1096, 1400, 1720][Object.keys(teamData).length - 1]
  return (
    <ModalWrapper
      open={open}
      onClose={onClose}
      aria-labelledby={titleId}
      containerProps={{ maxWidth: false, sx: { p: 1, maxWidth } }}
    >
      {/* (clipped, not hidden: the target stays in view as the list scrolls) */}
      <CardThemed sx={{ overflow: 'clip' }}>
        <DialogHead
          title={<span id={titleId}>{t('teamBuffs.title', 'Team buffs')}</span>}
          info={t(
            'teamBuffs.info',
            'They start as the team’s rotation has them for most of this character’s hits. One you change counts for every hit, or for none, on this character’s own pages only.'
          )}
          onClose={onClose}
        />
        <Body />
      </CardThemed>
    </ModalWrapper>
  )
}

/** (as the dialog's head) */
const padX = { xs: 1.5, sm: 2.5 }

function Body() {
  const { t } = useTranslation('page_team')
  const buffs = usePageBuffs()
  const { worth, change } = useTargetWorth(buffs)
  return (
    <>
      <Box sx={{ px: padX, py: 2.5 }}>
        <TeamOptimizeAdvice
          title={t(
            'teamBuffs.better',
            'Team optimize is easier and more accurate'
          )}
        >
          {t(
            'teamBuffs.timed',
            'It times every buff by the team’s rotation, so there is nothing to set.'
          )}
        </TeamOptimizeAdvice>
      </Box>
      <TargetNow
        change={change}
        changed={buffs.filter(({ state }) => state.byHand).length}
      />
      <Box sx={{ px: padX, py: 2.5 }}>
        {buffs.length ? (
          <BuffBoard buffs={buffs}>
            {(buff) => (
              <Row
                key={buff.entry.key}
                {...buff}
                worth={worth.get(buff.entry.key)}
              />
            )}
          </BuffBoard>
        ) : (
          <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
            {t('teamBuffs.none', 'Nobody in this team has a buff to set.')}
          </Typography>
        )}
      </Box>
    </>
  )
}

/** The target with the buffs as they are set, and how far the changed ones move it */
const TargetNow = memo(function TargetNow({
  change,
  changed,
}: {
  change: number | undefined
  changed: number
}) {
  const { t } = useTranslation('page_team')
  const {
    teamChar: { optConfigId },
  } = useContext(TeamCharacterContext)
  const target = useOptConfig(optConfigId)?.optimizationTarget
  const scope = teamRotationScope(target)
  const rotation = useRotationTarget()
  const { data } = useContext(DataContext)
  const reset = useResetBuffs()
  const node = scope || !target ? undefined : data.getDisplayAt(target)
  const figure = scope && rotation?.targetFigures?.[scope]
  const value = scope
    ? figure && formatRateFull(figure, 1)
    : node &&
      !node.isEmpty &&
      targetText(node.value, resolveInfo(node.info).unit)
  return (
    <Box
      sx={{
        position: 'sticky',
        top: 0,
        zIndex: 2,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 2,
        rowGap: 1,
        px: padX,
        py: 1.5,
        bgcolor: tokens.panel,
        borderTop: hairline,
        borderBottom: hairline,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          minWidth: 0,
          maxWidth: '100%',
        }}
      >
        <Typography sx={type.label}>
          {t('teamBuffs.target', 'Target')}
        </Typography>
        <OptTargetButton
          noFigure
          sx={{ minWidth: 0, minHeight: 36, px: 1.5 }}
        />
      </Box>
      {value ? (
        <BuildFigure value={value} gain={changed ? change : undefined} />
      ) : (
        !target && (
          <Typography sx={type.label}>
            {t(
              'teamBuffs.choose',
              'With a target, each buff says what it is worth'
            )}
          </Typography>
        )
      )}
      {!!changed && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            ml: 'auto',
          }}
        >
          <Typography sx={type.label}>
            {t('teamBuffs.changed', {
              defaultValue: '{{count}} changed',
              count: changed,
            })}
          </Typography>
          <Button
            size="small"
            variant="outlined"
            color="inherit"
            onClick={reset}
          >
            {t('teamBuffs.resetAll', 'Reset all')}
          </Button>
        </Box>
      )}
    </Box>
  )
})

/** (each found figure redraws its own row only) */
const Row = memo(function Row({
  entry,
  state,
  worth,
}: PageBuff & {
  worth: number | undefined | null
}) {
  const database = useDatabase()
  const {
    teamId,
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const { teamData } = useContext(DataContext)
  const [value, select] = useOptimisticValue(state.value, false)
  return (
    <BuffRow
      entry={entry}
      // (a plain switch: what it started as is for "Reset all")
      state={{ value, automatic: { value }, byHand: false, timed: false }}
      onChange={(next) => {
        select(next)
        afterPaint(() =>
          setBuffsByHand(database, teamId, characterKey, [
            { ref: entry.ref, value: next },
          ])
        )
      }}
      data={
        teamData[entry.owner === 'team' ? characterKey : entry.owner]?.target
      }
      settling={value !== state.value}
      worth={worth}
      forTarget
      disabled={false}
    />
  )
})
