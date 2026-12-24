import {
  NumberInputLazy,
  SolidToggleButtonGroup,
} from '@genshin-optimizer/common/ui'
import { objMap } from '@genshin-optimizer/common/util'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { Box, Button, ToggleButton, Typography } from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BookKey, ExpStock } from './expPlan'
import { bookKeys, expPlan, levelExp, topLevel } from './expPlan'
import { Figures, Panel } from './Panel'

// juanlab: i nomi dei libri nella lingua scelta (chiavi di material_gen)
const bookNames: Record<BookKey, string> = {
  wit: 'HerosWit',
  experience: 'AdventurersExperience',
  advice: 'WanderersAdvice',
}

/** Which EXP books to use up to the next milestone level */
export default function EXPCalc() {
  const { t } = useTranslation(['ui', 'material_gen'])
  const [stock, setStock] = useState<ExpStock>({
    level: 1,
    exp: 0,
    mora: 0,
    books: { wit: 0, experience: 0, advice: 0 },
    below: false,
  })
  const change = (part: Partial<ExpStock>) => setStock({ ...stock, ...part })
  const { level, exp, mora, books, below } = stock
  const { milestone, needed, used, cost, over, end, problem } = expPlan(stock)

  const problems = {
    top: t('tools.exp.top', 'Books take a character to level 90 at most'),
    books: t('tools.exp.fewBooks', {
      defaultValue: 'Not enough EXP books to reach level {{level}}',
      level: milestone,
    }),
    mora: t('tools.exp.littleMora', 'Not enough Mora for these books'),
  }
  const apply = () =>
    change({
      level: end.level,
      exp: end.exp,
      mora: end.mora,
      books: objMap(books, (owned, key) => owned - used[key]),
    })
  return (
    <Panel
      title={t('tools.exp.title', 'EXP books')}
      info={t(
        'tools.exp.info',
        'The books to use, out of those you have, up to the next level that needs an ascension. “Reach the level” wastes as little EXP as it can; “Stay just below” wastes none and leaves the rest to fighting.'
      )}
      end={
        <SolidToggleButtonGroup
          quiet
          exclusive
          size="small"
          value={below}
          onChange={(_, below: boolean | null) =>
            below !== null && change({ below })
          }
        >
          <ToggleButton value={false}>
            {t('tools.exp.reach', 'Reach the level')}
          </ToggleButton>
          <ToggleButton value>
            {t('tools.exp.below', 'Stay just below')}
          </ToggleButton>
        </SolidToggleButtonGroup>
      }
    >
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
        <Amount
          label={t('tools.exp.level', 'Level')}
          value={level}
          min={1}
          max={topLevel}
          onChange={(level) =>
            change({ level, exp: Math.min(exp, mostExp(level)) })
          }
        />
        <Amount
          label={t('tools.exp.towards', {
            defaultValue: 'EXP, of {{total}}',
            total: (levelExp[level] ?? 0).toLocaleString(),
          })}
          value={exp}
          max={mostExp(level)}
          onChange={(exp) => change({ exp })}
        />
      </Box>
      <Box
        component="table"
        sx={{
          width: '100%',
          borderSpacing: 0,
          fontSize: 14,
          fontVariantNumeric: 'tabular-nums',
          '& th': {
            pb: 0.75,
            fontSize: 13,
            fontWeight: 500,
            color: 'text.secondary',
          },
          '& td': { py: 0.75, borderTop: 1, borderColor: 'divider' },
          '& th:not(:first-of-type), & td:not(:first-of-type)': {
            pl: 1.5,
            textAlign: 'right',
          },
          '& th:first-of-type': { textAlign: 'left' },
        }}
      >
        <thead>
          <tr>
            <th>{t('tools.exp.item', 'Item')}</th>
            <th>{t('tools.exp.owned', 'You have')}</th>
            <th>{t('tools.exp.use', 'Use')}</th>
            <th>{t('tools.exp.left', 'Left')}</th>
          </tr>
        </thead>
        <tbody>
          {bookKeys.map((key) => (
            <Row
              key={key}
              name={t(`material_gen:${bookNames[key]}.name`)}
              picture={imgAssets.exp_books[key]}
              owned={books[key]}
              used={used[key]}
              onChange={(owned) =>
                change({ books: { ...books, [key]: owned } })
              }
            />
          ))}
          <Row
            name={t('tools.exp.mora', 'Mora')}
            owned={mora}
            used={cost}
            onChange={(mora) => change({ mora })}
          />
        </tbody>
      </Box>
      <Figures
        figures={[
          {
            name: t('tools.exp.toLevel', {
              defaultValue: 'EXP to level {{level}}',
              level: milestone,
            }),
            value: needed.toLocaleString(),
          },
          {
            name: t('tools.exp.after', 'After the books'),
            value: `${t('tools.exp.lv', {
              defaultValue: 'Lv. {{level}}',
              level: end.level,
            })}${end.exp ? ` + ${end.exp.toLocaleString()}` : ''}`,
          },
          below || over < 0
            ? {
                name: t('tools.exp.short', 'EXP still needed'),
                value: Math.max(0, -over).toLocaleString(),
              }
            : {
                name: t('tools.exp.wasted', 'EXP wasted'),
                value: over.toLocaleString(),
              },
        ]}
      />
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'flex-end',
          columnGap: 2,
          rowGap: 1,
        }}
      >
        {problem && (
          <Typography
            role="status"
            sx={{ fontSize: 14, color: 'text.secondary' }}
          >
            {problems[problem]}
          </Typography>
        )}
        <Button
          variant="outlined"
          color="inherit"
          disabled={!!problem}
          onClick={apply}
        >
          {t('tools.exp.apply', 'Use these books')}
        </Button>
      </Box>
    </Panel>
  )
}

/** The most EXP towards the next level */
const mostExp = (level: number) => Math.max(0, (levelExp[level] ?? 0) - 1)

function Amount({
  label,
  value,
  min = 0,
  max,
  onChange,
}: {
  label: string
  value: number
  min?: number
  max?: number
  onChange: (value: number) => void
}) {
  return (
    <NumberInputLazy
      size="small"
      label={label}
      value={value}
      onChange={onChange}
      inputProps={{ min, max }}
      sx={{ width: 150 }}
    />
  )
}

/** A book, or Mora: what the player has of it, uses and has left */
function Row({
  name,
  picture,
  owned,
  used,
  onChange,
}: {
  name: string
  picture?: string
  owned: number
  used: number
  onChange: (owned: number) => void
}) {
  const left = owned - used
  return (
    <tr>
      <td>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box
            sx={{
              width: 36,
              height: 36,
              flexShrink: 0,
              borderRadius: 1,
              bgcolor: picture && giTokens.panelDark,
              '& img': { display: 'block', width: '100%', height: '100%' },
            }}
          >
            {picture && <img src={picture} alt="" />}
          </Box>
          {name}
        </Box>
      </td>
      <td>
        <NumberInputLazy
          size="small"
          value={owned}
          onChange={onChange}
          inputProps={{ min: 0, 'aria-label': name }}
          sx={{
            width: { xs: 88, sm: 120 },
            '& input': { py: 0.75, fontSize: 14, textAlign: 'right' },
          }}
        />
      </td>
      <td>{used.toLocaleString()}</td>
      <Box component="td" sx={{ color: left < 0 ? 'error.light' : undefined }}>
        {left < 0 ? `−${(-left).toLocaleString()}` : left.toLocaleString()}
      </Box>
    </tr>
  )
}
