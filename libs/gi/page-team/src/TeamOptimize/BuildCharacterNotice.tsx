import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  useBuildTc,
  useCharacter,
  useDatabase,
  useDBMeta,
} from '@genshin-optimizer/gi/db-ui'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import { Box, Button, Typography } from '@mui/material'
import type { TFunction } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CharacterLevels } from './buildCharacter'
import { buildCharacterGap, withPageCharacter } from './buildCharacter'
import { numSx } from './ui'

/** C6, or C6 · 10/10/10 when the talents are what differs too */
export function characterLevelsText(
  t: TFunction,
  levels: CharacterLevels,
  talents: boolean
) {
  return talents
    ? t('teamOpt.buildCharacter.levels', {
        defaultValue: 'C{{constellation}} · {{auto}}/{{skill}}/{{burst}}',
        constellation: levels.constellation,
        ...levels.talent,
      })
    : t('teamOpt.buildCharacter.cons', {
        defaultValue: 'C{{constellation}}',
        constellation: levels.constellation,
      })
}

/**
 * Members whose own build here has another constellation or talents than their character page
 * (the build's are the ones played), each with a button to take the page's
 */
export function BuildCharacterNotice({
  members,
  disabled = false,
}: {
  members: TeamOptMember[]
  disabled?: boolean
}) {
  return (
    <>
      {members
        .filter((member) => member.isTc)
        .map((member) => (
          <MemberGap
            key={member.characterKey}
            member={member}
            disabled={disabled}
          />
        ))}
    </>
  )
}

function MemberGap({
  member,
  disabled,
}: {
  member: TeamOptMember
  disabled: boolean
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const database = useDatabase()
  const buildTcId = member.loadoutDatum.buildTcId
  const build = useBuildTc(buildTcId)
  const page = useCharacter(member.characterKey)
  const [failed, setFailed] = useState(false)
  const gap = buildCharacterGap(build, page)
  if (!gap || !build || !page) return null
  const pageText = characterLevelsText(t, gap.page, gap.talents)
  return (
    <Box
      role="status"
      sx={{
        mt: 0.75,
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 1,
        rowGap: 0.25,
      }}
    >
      <Typography
        variant="body2"
        sx={{ color: 'warning.main', minWidth: 0, ...numSx }}
      >
        <CharacterName characterKey={member.characterKey} gender={gender} />
        {t('teamOpt.buildCharacter.gap', {
          defaultValue:
            ': this team plays the build at {{build}}, the character page has {{page}}',
          build: characterLevelsText(t, gap.build, gap.talents),
          page: pageText,
        })}
        {failed &&
          t(
            'teamOpt.buildCharacter.failed',
            ' (the entered stats could not be matched at those: open Enter character stats)'
          )}
      </Typography>
      <Button
        size="small"
        color="warning"
        disabled={disabled}
        onClick={() => {
          const next = withPageCharacter(database, build, page)
          if (!next) return setFailed(true)
          setFailed(false)
          database.buildTcs.set(buildTcId, next)
        }}
        sx={{ py: 0, minWidth: 0 }}
      >
        {t('teamOpt.buildCharacter.use', {
          defaultValue: 'Use {{page}}',
          page: pageText,
        })}
      </Button>
    </Box>
  )
}
