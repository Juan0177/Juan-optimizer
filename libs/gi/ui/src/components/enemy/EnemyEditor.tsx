import { iconInlineProps } from '@genshin-optimizer/common/svgicons'
import { ColorText, StatInput } from '@genshin-optimizer/common/ui'
import type { ElementWithPhyKey } from '@genshin-optimizer/gi/consts'
import { allElementWithPhyKeys } from '@genshin-optimizer/gi/consts'
import type { Team } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import type { EleEnemyResKey } from '@genshin-optimizer/gi/keymap'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import CheckBoxIcon from '@mui/icons-material/CheckBox'
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank'
import { Button, Grid } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { statName } from '../../util/statName'

export function EnemyResText({
  enemyOverride,
  element,
}: {
  enemyOverride: Team['enemyOverride']
  element: ElementWithPhyKey
}) {
  const value = enemyOverride[`${element}_enemyRes_`]
  const immune = value === Number.MAX_VALUE
  const icon = <ElementIcon ele={element} iconProps={iconInlineProps} />
  const content = immune ? (
    <span>{icon} &#8734;</span>
  ) : (
    <span>
      {icon} <strong>{value}%</strong>
    </span>
  )
  return <ColorText color={element}>{content}</ColorText>
}

export function EnemyEditor({
  teamId,
  enemyOverride,
  bsProps = { xs: 12, md: 6 },
}: {
  teamId: string
  enemyOverride: Team['enemyOverride']
  bsProps?: object
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const defaultVal = 10

  const eLvl = enemyOverride.enemyLevel ?? 100
  const eDefRed = enemyOverride.enemyDefRed_ ?? 0
  const eDefIgn = enemyOverride.enemyDefIgn_ ?? 0
  return (
    <Grid container spacing={1}>
      <Grid item {...bsProps}>
        <Button
          fullWidth
          sx={{ height: '100%' }}
          size="small"
          component="a"
          color="warning"
          href="https://genshin-impact.fandom.com/wiki/Resistance#Base_Enemy_Resistances"
          target="_blank"
          rel="noreferrer"
        >
          {t('enemyEditor.announceBtn')}
        </Button>
      </Grid>
      <Grid item {...bsProps}>
        <StatInput
          sx={{ bgcolor: (t) => t.palette.contentLight.main, width: '100%' }}
          name={<b>{statName('enemyLevel')}</b>}
          value={eLvl}
          placeholder={statName('enemyLevel')}
          defaultValue={100}
          onValueChange={(value) =>
            database.teams.set(teamId, (team) => {
              team.enemyOverride.enemyLevel = value
            })
          }
          onReset={() =>
            database.teams.set(teamId, (team) => {
              delete team.enemyOverride.enemyLevel
            })
          }
        />
      </Grid>
      {allElementWithPhyKeys.map((eleKey) => {
        const statKey = `${eleKey}_enemyRes_` as EleEnemyResKey
        const val = enemyOverride[statKey]
        const elementImmunity = val === Number.MAX_VALUE
        return (
          <Grid item key={eleKey} {...bsProps}>
            <StatInput
              sx={{
                bgcolor: (t) => t.palette.contentLight.main,
                width: '100%',
              }}
              name={
                <ColorText color={eleKey}>
                  <b>{statName(statKey)}</b>
                </ColorText>
              }
              value={
                val !== undefined
                  ? elementImmunity
                    ? Number.POSITIVE_INFINITY
                    : val
                  : 10
              }
              placeholder={elementImmunity ? '∞ ' : statName(statKey)}
              defaultValue={defaultVal}
              onValueChange={(value) =>
                database.teams.set(teamId, (team) => {
                  team.enemyOverride[statKey] = value
                })
              }
              disabled={elementImmunity}
              percent
            >
              <Button
                color={eleKey}
                onClick={() =>
                  database.teams.set(teamId, (team) => {
                    team.enemyOverride[statKey] = elementImmunity
                      ? defaultVal
                      : Number.MAX_VALUE
                  })
                }
                startIcon={
                  elementImmunity ? (
                    <CheckBoxIcon />
                  ) : (
                    <CheckBoxOutlineBlankIcon />
                  )
                }
              >
                {t('enemyEditor.immunity')}
              </Button>
            </StatInput>
          </Grid>
        )
      })}
      <Grid item {...bsProps}>
        <StatInput
          sx={{ bgcolor: (t) => t.palette.contentLight.main, width: '100%' }}
          name={<b>{statName('enemyDefIgn_')}</b>}
          value={eDefIgn}
          placeholder={statName('enemyDefIgn_')}
          defaultValue={0}
          onValueChange={(value) =>
            database.teams.set(teamId, (team) => {
              team.enemyOverride.enemyDefIgn_ = value
            })
          }
          percent
        />
      </Grid>
      <Grid item {...bsProps}>
        <StatInput
          sx={{ bgcolor: (t) => t.palette.contentLight.main, width: '100%' }}
          name={<b>{statName('enemyDefRed_')}</b>}
          value={eDefRed}
          placeholder={statName('enemyDefRed_')}
          defaultValue={0}
          onValueChange={(value) =>
            database.teams.set(teamId, (team) => {
              team.enemyOverride.enemyDefRed_ = value
            })
          }
          percent
        />
      </Grid>
      <Grid item xs={12}>
        <small>{t('enemyEditor.note')}</small>
      </Grid>
    </Grid>
  )
}
