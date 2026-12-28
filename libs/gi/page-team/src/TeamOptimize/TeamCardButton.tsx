import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptUIData } from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import type { RunEnemy, TeamCardData } from '@genshin-optimizer/gi/ui'
import {
  buildTcCardGear,
  CardImageDialog,
  enemyDetails,
  makeBuildCardData,
  PictureWords,
  renderTeamCard,
  rollColorsOf,
  rvKeysOf,
  safeName,
  TEAM_CARD_HEIGHT,
  TEAM_CARD_WIDTH,
  useShareName,
} from '@genshin-optimizer/gi/ui'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import { Button, useTheme } from '@mui/material'
import type { TFunction } from 'i18next'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { picturedGameMode } from '../Enemy/gameMode'
import { formatDamage, formatRate } from './format'
import { firstLength, shownLength, usePacedPlay } from './rotationLength'

/**
 * "Team card": one picture of a Team Optimize result: its damage figures, then every member's
 * build side by side (each with the character's own stats, and its share of the damage)
 */
export function TeamCardButton(props: TeamCardProps) {
  const { t } = useTranslation('page_team')
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        variant="outlined"
        color="inherit"
        startIcon={<ImageOutlinedIcon />}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {t('teamOpt.card.button', 'Team card')}
      </Button>
      {open && <TeamCardDialog {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

type TeamCardProps = {
  teamId: string
  result: TeamOptResult
  /** the settings the result was found with */
  runTeamOpt: TeamOpt
  /** how long one rotation takes (seconds), if set: the figures are then per second */
  rotationTime?: number
  /** the enemy it was found for (absent: found before this was kept) */
  enemy?: RunEnemy
}

export function TeamCardDialog({
  teamId,
  result,
  runTeamOpt,
  rotationTime,
  enemy,
  onClose,
}: TeamCardProps & { onClose: () => void }) {
  const { t } = useTranslation([
    'page_team',
    'ui',
    'stygian',
    'sheet_gen',
    'charNames_gen',
    'weaponNames_gen',
    'artifactNames_gen',
  ])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const theme = useTheme()
  const team = useTeam(teamId)
  const teamName = team?.name ?? ''
  const [named, setNamed] = useShareName()
  const { pace } = usePacedPlay(result)
  // the dialog opens at once (its placeholder), the members' data is built after that frame
  const [opened, setOpened] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => setOpened(true))
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [])

  const data = useMemo((): TeamCardData | undefined => {
    if (!opened) return undefined
    const uiData = teamOptUIData(database, teamId, gender, runTeamOpt, result)
    if (!uiData) return undefined
    const rollColors = rollColorsOf(theme)
    const { total } = result.after
    const seconds = (value?: number | string) =>
      t('page_team:teamOpt.card.seconds', {
        defaultValue: '{{value}} s',
        value,
      })
    const first = firstLength(pace)
    const members = teamOptMembers(database, teamId).flatMap(
      ({ characterKey, isTc, loadoutDatum }) => {
        const build = uiData[characterKey]
        // (a theorycraft build the result kept as it is: its gear, as the team sheet shows it)
        const buildTc =
          isTc && !result.builds[characterKey]
            ? database.buildTcs.get(loadoutDatum.buildTcId)
            : undefined
        const card =
          build &&
          makeBuildCardData(
            build,
            {
              database,
              gender,
              t: t as unknown as TFunction,
              rollColors,
              rvKeys: rvKeysOf(database.charMeta.get(characterKey).rvFilter),
            },
            buildTc && buildTcCardGear(buildTc)
          )
        if (!card) return []
        const damage = result.after.members[characterKey] ?? 0
        return [
          {
            card,
            share: total > 0 ? damage / total : 0,
            damage: rotationTime
              ? t('page_team:teamOpt.card.memberDps', {
                  defaultValue: '{{value}} DPS',
                  value: formatRate(damage, rotationTime),
                })
              : formatDamage(damage),
          },
        ]
      }
    )
    return {
      name: teamName,
      headline: rotationTime
        ? {
            label: t('page_team:teamOpt.result.dps', 'Team DPS'),
            value: formatRate(total, rotationTime),
          }
        : {
            label: t('page_team:teamOpt.result.total', 'Rotation damage'),
            value: formatDamage(total),
          },
      // from the headline leftward
      figures: rotationTime
        ? [
            {
              label: t('page_team:teamOpt.card.rotation', 'Rotation'),
              value: seconds(shownLength(rotationTime, pace)),
            },
            ...(first
              ? [
                  {
                    label: t(
                      'page_team:teamOpt.card.firstRotation',
                      'First rotation'
                    ),
                    value: seconds(first),
                  },
                ]
              : []),
            {
              label: t(
                'page_team:teamOpt.card.rotationDamage',
                'Damage per rotation'
              ),
              value: formatDamage(total),
            },
          ]
        : [],
      members,
      enemy: [
        enemy && enemyDetails(t as unknown as TFunction, enemy),
        picturedGameMode(
          t as unknown as TFunction,
          runTeamOpt.energyCalculator
        ),
      ]
        .filter(Boolean)
        .join(' · '),
      labels: {
        share: t('page_team:teamOpt.card.share', 'of the damage'),
        siteName: 'Juan-optimizer',
        enemy: t('page_team:teamOpt.result.enemy', 'Enemy'),
      },
    }
  }, [
    opened,
    enemy,
    database,
    teamId,
    gender,
    runTeamOpt,
    result,
    rotationTime,
    pace,
    theme,
    t,
    teamName,
  ])

  const render = useMemo(
    () => data && (() => renderTeamCard(named ? data : { ...data, name: '' })),
    [data, named]
  )
  return (
    <CardImageDialog
      use="picture-team"
      title={t('page_team:teamOpt.card.title', 'Team card')}
      alt={t('page_team:teamOpt.card.alt', {
        defaultValue: 'The builds of {{team}}',
        team: teamName,
      })}
      fileName={`${named ? `${safeName(teamName)}-` : ''}team`}
      aspectRatio={`${TEAM_CARD_WIDTH} / ${TEAM_CARD_HEIGHT}`}
      render={render}
      header={<PictureWords name={named} onName={setNamed} />}
      format="jpeg"
      onClose={onClose}
    />
  )
}
