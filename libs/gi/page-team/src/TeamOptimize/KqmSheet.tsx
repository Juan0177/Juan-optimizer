import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import { kqmWeaponData } from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { RunEnemy } from '@genshin-optimizer/gi/ui'
import { EnemySummary } from '@genshin-optimizer/gi/ui'
import { Box, Typography, useTheme } from '@mui/material'
import type { TFunction } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { siteSeconds } from './format'
import { KqmRollLine } from './KqmBuildView'
import { TeamPicture } from './KqmShareMenu'
import { kqmStandardLine } from './kqmLevelsText'
import {
  SheetBody,
  type SheetRowView,
  SheetSets,
  SheetWeapon,
  useShownRotation,
} from './ResultSheet'
import { shownField, usePacedPlay } from './rotationLength'

/**
 * KQM builds as a theorycrafting sheet, as Team optimize's: one row per member (its weapon, sets and
 * rolls, its damage, share, field time and ER), the totals, the written rotation and notes. A row
 * picks the member to inspect; Picture opens the team card.
 */
export function KqmSheet({
  teamId,
  members,
  view,
  result,
  setup,
  enemy,
  rotationTime,
  selected,
  onSelect,
  disabled,
}: {
  teamId: string
  /** In the team's order */
  members: TeamOptMember[]
  /** The builds shown (with the equipment picked in the inspector) */
  view: KqmResult
  /** The run's result: its constellations and the rotation as played */
  result: KqmResult
  /** What the run was set up with */
  setup: TeamOpt
  enemy?: RunEnemy
  rotationTime?: number
  selected?: CharacterKey
  onSelect: (characterKey: CharacterKey) => void
  disabled?: boolean
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const theme = useTheme()
  const [picture, setPicture] = useState(false)
  const { rotation } = useShownRotation(teamId, members, 'kqm')
  const { total } = view.after
  const paced = usePacedPlay(result.played)
  const field = shownField(paced)
  const hasField = !!rotationTime && !!field
  const rows: SheetRowView[] = members.map(({ characterKey }) => {
    const palette = (
      theme.palette as unknown as Record<string, { main: string } | undefined>
    )[getCharEle(characterKey)]
    const build = view.builds[characterKey]
    const er = view.energyRecharge[characterKey]
    const damage = view.after.members[characterKey] ?? 0
    const fieldTime = field?.[characterKey]
    return {
      characterKey,
      color: palette?.main ?? giTokens.parchment,
      constellation: result.constellations[characterKey] ?? 0,
      weapon: build ? (
        <SheetWeapon
          weapon={build.weapon}
          details={kqmWeaponData(build.weapon, characterKey)}
        />
      ) : (
        <Typography
          component="span"
          sx={{ fontSize: 12.5, color: 'text.secondary' }}
        >
          {t('teamOpt.result.kept', 'Kept')}
        </Typography>
      ),
      sets: build && (
        <SheetSets
          sets={Object.entries(build.sets) as [ArtifactSetKey, number][]}
        />
      ),
      gear: build && (
        <Box sx={{ minWidth: 0 }}>
          <KqmRollLine build={build} />
        </Box>
      ),
      damage,
      share: total > 0 ? damage / total : 0,
      field: fieldTime !== undefined ? siteSeconds(fieldTime) : undefined,
      er: er && `${Math.round(er.value)}%`,
      erShort: !!er && er.value + 1e-6 < er.minimum,
      selected: characterKey === selected,
      ...(build &&
        !disabled && {
          onPick: () => onSelect(characterKey),
          pickTitle: t('teamOpt.sheet.inspectTip', 'Inspect its build below'),
        }),
    }
  })
  return (
    <>
      <SheetBody
        onPicture={() => setPicture(true)}
        gearLabel={t('teamOpt.sheet.colRolls', 'Rolls')}
        rows={rows}
        total={total}
        rotationTime={rotationTime}
        pace={paced.pace}
        hasField={hasField}
        rotation={rotation}
        notes={
          <>
            <span>
              {kqmStandardLine(
                t as unknown as TFunction,
                setup.kqm,
                members.map((m) => m.characterKey),
                (ck) =>
                  t(`charNames_gen:${charKeyToLocGenderedCharKey(ck, gender)}`)
              )}
            </span>
            {enemy && (
              <>
                <span aria-hidden>·</span>
                <span>{t('teamOpt.result.enemy', 'Enemy')}</span>
                <EnemySummary enemy={enemy} />
              </>
            )}
          </>
        }
      />
      {picture && (
        <TeamPicture
          teamId={teamId}
          result={view}
          setup={setup}
          members={members}
          characterKey={selected ?? members[0]!.characterKey}
          rotationTime={rotationTime}
          onClose={() => setPicture(false)}
        />
      )}
    </>
  )
}
