import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type { TeamOptShortfall } from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { Shortfalls } from './TeamOptResults'

type MemberShortfalls = Partial<Record<CharacterKey, TeamOptShortfall[]>>

/** A run without a result: no team build keeps these members to their allowed sets */
export function SetRulesUnmet({
  characterKeys,
  kept,
  teamData,
}: {
  characterKeys: CharacterKey[]
  kept?: MemberShortfalls
  teamData: TeamData | undefined
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  return (
    <>
      {t('teamOpt.run.setRulesUnmet', 'No team build fits the allowed sets of')}{' '}
      {characterKeys.map((ck, i) => (
        <Fragment key={ck}>
          {i > 0 && ', '}
          <strong>
            <CharacterName characterKey={ck} gender={gender} />
          </strong>
        </Fragment>
      ))}
      {'. '}
      <InfoTooltipInline
        title={t(
          'teamOpt.run.setRulesUnmetWhy',
          'Even with the pieces the other members hold, no build of the artifacts they may use keeps to the sets allowed on their Optimize tab (Requirements → Artifact sets), with their main stats and the inventory settings. Allow more sets, or free up pieces of the sets they need.'
        )}
      />
      <KeptBelow kept={kept} teamData={teamData} />
    </>
  )
}

/** A run without a result: no team build gets these members to their minimums */
export function RequirementsUnmet({
  shortfalls,
  kept,
  teamData,
  automaticEr,
}: {
  shortfalls: MemberShortfalls
  kept?: MemberShortfalls
  teamData: TeamData | undefined
  automaticEr: boolean
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const why = t(
    'teamOpt.run.requirementsUnmetWhy',
    'The search uses the allowed sets, main stats, artifact levels and weapons. To change a manual minimum, open the member’s Optimize tab.'
  )
  return (
    <>
      {t(
        'teamOpt.run.requirementsUnmet',
        'The search did not find a build that meets the minimums for'
      )}{' '}
      {Object.keys(shortfalls).map((ck, i) => (
        <Fragment key={ck}>
          {i > 0 && ', '}
          <strong>
            <CharacterName characterKey={ck as CharacterKey} gender={gender} />
          </strong>
        </Fragment>
      ))}
      {'.'}
      {Object.entries(shortfalls).map(([ck, missed]) => (
        <Box key={ck} sx={{ mt: 0.75 }}>
          <Shortfalls
            shortfalls={missed ?? []}
            data={teamData?.[ck as CharacterKey]?.target}
            optimized
            why={why}
          />
        </Box>
      ))}
      <KeptBelow kept={kept} teamData={teamData} />
      {automaticEr &&
        [...Object.values(shortfalls), ...Object.values(kept ?? {})].some(
          (missed) => missed?.some(({ path }) => path.at(-1) === 'enerRech_')
        ) && (
          <Box sx={{ mt: 0.75 }}>
            {t(
              'teamOpt.run.automaticErShortfall',
              'Automatic ER gets its target from the team’s ER calculator: the rotation, each Burst’s cadence and the team’s weapons. To set your own minimums instead, switch ER requirements to Manual in Optimize gear.'
            )}
          </Box>
        )}
    </>
  )
}

/** The kept members a failed run names too: their builds miss their own minimums */
function KeptBelow({
  kept,
  teamData,
}: {
  kept?: MemberShortfalls
  teamData: TeamData | undefined
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  return Object.entries(kept ?? {}).map(([ck, missed]) => (
    <Box key={ck} sx={{ mt: 0.75 }}>
      {t('teamOpt.run.keptBelow', {
        defaultValue: '{{name}} keeps its build, below its own minimums:',
        name: t(
          `charNames_gen:${charKeyToLocGenderedCharKey(ck as CharacterKey, gender)}`
        ),
      })}
      <Shortfalls
        shortfalls={missed ?? []}
        data={teamData?.[ck as CharacterKey]?.target}
        optimized={false}
      />
    </Box>
  ))
}
