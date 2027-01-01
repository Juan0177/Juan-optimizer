import type { FightTeam } from '@genshin-optimizer/engine/fight'
import { enemyFight, IMMORTAL_CONSTRUCT } from '@genshin-optimizer/engine/fight'
import type { Team, TeamFightSettings } from '@genshin-optimizer/gi/db'
import type { TFunction } from 'i18next'
import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { Segmented } from '../TeamOptimize/ui'
import { useSetEnemy } from './enemyScope'
import { Row, SecondsField } from './MoongeckoSettings'

type PlayKey = 'summonDefeated' | 'blastShield' | 'hitsTaken'
interface SettingsProps {
  teamId: string
  team: Team
  fight?: FightTeam
  disabled?: boolean
}

function useFightSetting(teamId: string) {
  const setEnemy = useSetEnemy(teamId)
  return <K extends PlayKey>(key: K, value: TeamFightSettings[K] | undefined) =>
    setEnemy((team) => {
      const next: TeamFightSettings = { ...team.fightSettings }
      if (value === undefined) delete next[key]
      else next[key] = value
      team.fightSettings = Object.keys(next).length ? next : undefined
    })
}

const later = (t: TFunction) =>
  t('enemy.playLater', 'From the rotation, once there are builds')

/** Whether the Primo Geovishap's summons are defeated in time, and the shield up at its Showers */
function GeovishapSettings({ teamId, team, fight, disabled }: SettingsProps) {
  const { t } = useTranslation('page_team')
  const set = useFightSetting(teamId)
  const { summonDefeated, blastShield } = team.fightSettings ?? {}
  const parts = fight && enemyFight(team, fight)?.parts
  const summon = parts?.find((p) => p.key === 'summon')
  const showers = parts?.find((p) => p.key === 'showers')
  const summonHint =
    summonDefeated !== undefined
      ? undefined
      : !parts
        ? later(t)
        : summon?.key === 'summon' && summon.defeatedAt.length
          ? t('enemy.geovishap.summonAuto', {
              defaultValue: '{{defeated}} of {{count}} in time with this team',
              defeated: summon.defeatedAt.length,
              count: summon.count,
            })
          : t('enemy.geovishap.summonAutoKept', 'Not in time with this team')
  const shieldHint =
    blastShield !== undefined
      ? undefined
      : !parts
        ? later(t)
        : showers?.key === 'showers' && showers.shielded
          ? showers.geoElectro
            ? t(
                'enemy.geovishap.shieldAutoStrong',
                'A Geo or Electro one with this team'
              )
            : t('enemy.geovishap.shieldAuto', 'Another one with this team')
          : t('enemy.geovishap.shieldAutoNone', 'None with this team')
  const auto = t('enemy.playAuto', 'Auto')
  const summonLabel = t('enemy.geovishap.summon', 'Geovishaps defeated')
  const shieldLabel = t('enemy.geovishap.shield', 'Shield at its Showers')
  return (
    <>
      <Row label={summonLabel} hint={summonHint}>
        <Segmented
          size="small"
          value={
            summonDefeated === undefined
              ? 'auto'
              : summonDefeated
                ? 'yes'
                : 'no'
          }
          onChange={(v) =>
            set('summonDefeated', v === 'auto' ? undefined : v === 'yes')
          }
          aria-label={summonLabel}
          options={[
            { value: 'auto', label: auto, disabled },
            {
              value: 'yes',
              label: t('enemy.geovishap.summonYes', 'In time'),
              disabled,
            },
            {
              value: 'no',
              label: t('enemy.geovishap.summonNo', 'Left alone'),
              disabled,
            },
          ]}
        />
      </Row>
      <Row label={shieldLabel} hint={shieldHint}>
        <Segmented
          size="small"
          value={blastShield ?? 'auto'}
          onChange={(v) => set('blastShield', v === 'auto' ? undefined : v)}
          aria-label={shieldLabel}
          options={[
            { value: 'auto', label: auto, disabled },
            {
              value: 'geoElectro',
              label: t('enemy.geovishap.shieldStrong', 'Geo or Electro'),
              tip: t(
                'enemy.geovishap.shieldStrongTip',
                'Takes 12% of its HP off, then its RES is down for 6 s.'
              ),
              disabled,
            },
            {
              value: 'other',
              label: t('enemy.geovishap.shieldOther', 'Another'),
              tip: t(
                'enemy.geovishap.shieldOtherTip',
                'Takes 4% of its HP off, then its RES is down for 6 s.'
              ),
              disabled,
            },
            {
              value: 'none',
              label: t('enemy.geovishap.shieldNone', 'None'),
              disabled,
            },
          ]}
        />
      </Row>
    </>
  )
}

/** How many of the Immortal Construct's attacks land in each Lifeflare state */
function ConstructSettings({ teamId, team, fight, disabled }: SettingsProps) {
  const { t } = useTranslation('page_team')
  const set = useFightSetting(teamId)
  const hits = team.fightSettings?.hitsTaken
  const healed =
    fight && enemyFight(team, fight)?.parts.find((p) => p.key === 'layerHeals')
  return (
    <Row
      label={t('enemy.construct.hits', 'Attacks that land')}
      hint={
        hits !== undefined
          ? undefined
          : !fight
            ? later(t)
            : healed?.key === 'layerHeals' && healed.hits
              ? t('enemy.construct.hitsAuto', {
                  defaultValue: 'Assumed {{count}} while no shield is up',
                  count: IMMORTAL_CONSTRUCT.hits,
                })
              : t('enemy.construct.hitsAutoNone', 'None land with this team')
      }
    >
      <SecondsField
        value={hits}
        min={0}
        max={20}
        whole
        placeholder={String(IMMORTAL_CONSTRUCT.hits)}
        disabled={disabled}
        onChange={(v) => set('hitsTaken', v)}
        aria-label={t(
          'enemy.construct.hitsLabel',
          'Attacks that land in each of its Lifeflare states (each heals it)'
        )}
        suffix={t('enemy.construct.hitsSuffix', 'in each Lifeflare state')}
      />
    </Row>
  )
}

/**
 * Per boss, how the team plays it where its fight cannot tell. One line each: the released-only
 * build drops a beta boss's (`apps/frontend/beta-content.json`), and its settings with it
 */
export const bossPlaySettings: Partial<
  Record<number, ComponentType<SettingsProps>>
> = {
  1015061: GeovishapSettings,
  1015062: ConstructSettings,
}
