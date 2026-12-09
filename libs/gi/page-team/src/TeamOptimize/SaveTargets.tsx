import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import { Box, Checkbox, Tooltip, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import type { SaveTarget } from './apply'
import { MemberAvatar } from './MemberAvatar'
import { Segmented, tokens, type } from './ui'

/** The members a Save picks and, for each with a build of this team's, update it or make a new one */
export function SaveTargetList({
  targets,
  members,
  update,
  onMembers,
  onUpdate,
}: {
  targets: readonly SaveTarget[]
  members: readonly CharacterKey[]
  update: readonly CharacterKey[]
  onMembers: (members: CharacterKey[]) => void
  onUpdate: (update: CharacterKey[]) => void
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const toggle = <T,>(list: readonly T[], item: T) =>
    list.includes(item) ? list.filter((i) => i !== item) : [...list, item]
  return (
    <Box
      sx={{
        display: 'grid',
        borderRadius: tokens.radius.inset,
        bgcolor: tokens.inset,
        border: `1px solid ${tokens.hairline}`,
        mb: 0.5,
        '& > * + *': { borderTop: `1px solid ${tokens.hairline}` },
      }}
    >
      {targets.map((target) => {
        const on = members.includes(target.characterKey)
        const updating = on && update.includes(target.characterKey)
        return (
          <Box
            key={target.characterKey}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              flexWrap: 'wrap',
              px: 0.75,
              py: 0.5,
              minHeight: 40,
            }}
          >
            <Checkbox
              size="small"
              checked={on}
              onChange={() =>
                onMembers(
                  targets
                    .map((t) => t.characterKey)
                    .filter((k) =>
                      toggle(members, target.characterKey).includes(k)
                    )
                )
              }
              inputProps={{
                'aria-label': t('saveTargets.saveMember', 'Save this member'),
              }}
              sx={{ p: 0.5 }}
            />
            <MemberAvatar characterKey={target.characterKey} size={24} />
            <Typography
              noWrap
              sx={{
                fontSize: 13,
                fontWeight: 600,
                flex: '1 1 80px',
                minWidth: 0,
              }}
            >
              <CharacterName
                characterKey={target.characterKey}
                gender={gender}
              />
            </Typography>
            {on &&
              (target.updatable ? (
                <Segmented
                  size="small"
                  aria-label={t('saveTargets.how', 'Save as')}
                  value={updating ? 'update' : 'new'}
                  onChange={(value) =>
                    onUpdate(
                      value === 'update'
                        ? [...update, target.characterKey]
                        : update.filter((k) => k !== target.characterKey)
                    )
                  }
                  options={[
                    {
                      value: 'update',
                      label: t('saveTargets.update', 'Update'),
                      tip: t('saveTargets.updateTip', {
                        defaultValue:
                          'Puts the result in “{{name}}” (no other team uses it). Restore puts its gear back.',
                        name: target.buildName ?? '',
                      }),
                    },
                    {
                      value: 'new',
                      label: t('saveTargets.new', 'New build'),
                    },
                  ]}
                />
              ) : (
                <Tooltip
                  arrow
                  title={
                    target.buildId
                      ? t('saveTargets.sharedTip', {
                          defaultValue:
                            '“{{name}}” is used by another team: Save makes a new build.',
                          name: target.buildName ?? '',
                        })
                      : ''
                  }
                >
                  <Typography sx={{ ...type.label, fontSize: 12, pr: 0.5 }}>
                    {t('saveTargets.new', 'New build')}
                  </Typography>
                </Tooltip>
              ))}
          </Box>
        )
      })}
    </Box>
  )
}
