import {
  CardHeaderCustom,
  CardThemed,
  ModalWrapper,
} from '@genshin-optimizer/common/ui'
import { TeamCharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import { allEleDmgKeys, allEleResKeys } from '@genshin-optimizer/gi/keymap'
import {
  DataContext,
  denseFieldsSx,
  FieldDisplayList,
  NodeFieldDisplay,
  NodeFieldDisplayText,
} from '@genshin-optimizer/gi/ui'
import type { ReadNode } from '@genshin-optimizer/gi/wr'
import { uiInput as input } from '@genshin-optimizer/gi/wr'
import { allInputPremodKeys } from '@genshin-optimizer/gi/wr-types'
import { Box, Divider, ListItem, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useContext, useId, useMemo } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { BonusStatLines } from '../TeamOptimize/ExtraBuffs'
import { DialogHead } from '../TeamOptimize/OptionTile'
import { insetSx, tokens } from '../TeamOptimize/ui'

export default function BonusStatsModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation(['page_character', 'page_character_optimize'])
  const titleId = useId()
  return (
    <ModalWrapper open={open} onClose={onClose} aria-labelledby={titleId}>
      <CardThemed>
        <DialogHead
          title={
            <span id={titleId}>
              {t('page_character_optimize:bonusStats.title')}
            </span>
          }
          info={
            <Trans t={t} i18nKey="bonusStats.info">
              For buffs the game data does not have, such as food or an Abyss
              blessing: their values are on the{' '}
              <a
                href="https://genshin-impact.fandom.com/wiki/Genshin_Impact_Wiki"
                target="_blank"
                rel="noreferrer"
              >
                Genshin Impact Wiki
              </a>
              . They count on this character’s pages and in Team optimize.
            </Trans>
          }
          onClose={onClose}
        />
        <Box sx={{ p: tokens.pad }}>
          <BonusStatsEditor />
          <StatsNow />
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

function BonusStatsEditor() {
  const database = useDatabase()
  const {
    teamCharId,
    teamChar: { bonusStats },
  } = useContext(TeamCharacterContext)
  return (
    <Box sx={{ ...insetSx, p: { xs: 1.25, sm: 1.5 } }}>
      <BonusStatLines
        stats={bonusStats}
        onChange={(bonusStats) =>
          database.teamChars.set(teamCharId, { bonusStats })
        }
      />
    </Box>
  )
}

const mainBaseKeys = ['hp', 'atk', 'def'] as const
const mainSubKeys = [
  'eleMas',
  'critRate_',
  'critDMG_',
  'enerRech_',
  'heal_',
] as const
const mainReadNodes = [...mainBaseKeys, ...mainSubKeys].map(
  (k) => input.total[k]
)
const mainEditKeys = [
  'atk_',
  'atk',
  'hp_',
  'hp',
  'def_',
  'def',
  ...mainSubKeys,
] as const

const otherStatKeys = [
  ...allEleDmgKeys,
  ...allEleResKeys,
  'stamina',
  'incHeal_',
  'shield_',
  'cdRed_',
] as const

const miscStatkeys = allInputPremodKeys.filter(
  (k) =>
    !(mainEditKeys as readonly string[]).includes(k) &&
    !(otherStatKeys as readonly string[]).includes(k)
)

/** The stats as they are now, with the bonus stats in them */
function StatsNow() {
  const { t } = useTranslation('page_character')
  const { data } = useContext(DataContext)
  const specialNode = data.get(input.special)
  const otherStatReadNodes = useMemo(
    () =>
      otherStatKeys
        .map((k) => input.total[k])
        .filter((n) => !!data.get(n).value),
    [data]
  )
  const miscStatReadNodes = useMemo(
    () =>
      miscStatkeys.map((k) => input.total[k]).filter((n) => data.get(n).value),
    [data]
  )
  return (
    <Box
      sx={{
        mt: 1.5,
        display: 'grid',
        gap: 1,
        alignItems: 'start',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          sm: 'repeat(2, minmax(0, 1fr))',
          lg: 'repeat(3, minmax(0, 1fr))',
        },
        ...denseFieldsSx,
      }}
    >
      <StatList
        title={t('addStats.main')}
        nodes={mainReadNodes}
        extra={
          <NodeFieldDisplay
            component={ListItem}
            calcRes={specialNode}
            label={
              <>
                <Typography
                  component="span"
                  sx={{
                    color: 'text.secondary',
                    whiteSpace: 'nowrap',
                    '& b': { fontWeight: 'inherit' },
                  }}
                >
                  <Trans t={t} i18nKey={'addStats.special'}>
                    <b>Special:</b>{' '}
                  </Trans>
                </Typography>
                <NodeFieldDisplayText node={specialNode} />
              </>
            }
          />
        }
      />
      {!!otherStatReadNodes.length && (
        <StatList title={t('addStats.other')} nodes={otherStatReadNodes} />
      )}
      {!!miscStatReadNodes.length && (
        <StatList title={t('addStats.misc')} nodes={miscStatReadNodes} />
      )}
    </Box>
  )
}

function StatList({
  title,
  nodes,
  extra,
}: {
  title: string
  nodes: ReadNode<number>[]
  extra?: ReactNode
}) {
  const { data, compareData } = useContext(DataContext)
  return (
    <CardThemed>
      <CardHeaderCustom compact title={title} />
      <Divider />
      <FieldDisplayList sx={{ m: 0 }}>
        {nodes.map((rn) => (
          <NodeFieldDisplay
            component={ListItem}
            key={JSON.stringify(rn.info)}
            calcRes={data.get(rn)}
            compareCalcRes={compareData?.get(rn)}
          />
        ))}
        {extra}
      </FieldDisplayList>
    </CardThemed>
  )
}
