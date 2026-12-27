import { kqmMemberConstellation } from '@genshin-optimizer/engine/optimizers/kqm'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { Box, Tooltip, Typography } from '@mui/material'
import type { TFunction } from 'i18next'
import { Fragment, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { VersionPortrait } from './MemberAvatar'
import { RotationReadout } from './RotationInline'
import { shownFirst } from './shownRotation'
import { memberName, type } from './ui'
import type { VersionRow } from './versionRows'
import { investedName } from './versionRows'

type Lineup = Pick<VersionRow, 'members' | 'cons' | 'sig'>

/** A team's members, each with its constellation; ringed: other than the original's */
export function VersionFaces({
  row: { members, cons, sig },
  rootMembers,
  rootKqm,
  size,
  onlyOwn = false,
}: {
  row: Lineup
  /** The original's members; absent: it is the original */
  rootMembers?: readonly CharacterKey[]
  rootKqm?: TeamOptKqm
  size: number
  /** Small ones: only the constellations that are its own */
  onlyOwn?: boolean
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  return (
    <>
      {members.map((k) => {
        const constellation = cons[k] ?? kqmMemberConstellation(k, rootKqm)
        const isOwn = !!rootMembers && k in cons
        const refinement = sig[k]
        const tip = [
          `${memberName(t, k, gender)} C${constellation}`,
          refinement !== undefined &&
            (refinement
              ? `R${refinement}`
              : t('page_team:teamOpt.versions.noSig', 'no sig')),
        ]
        return (
          <Tooltip key={k} arrow title={tip.filter(Boolean).join(' · ')}>
            <Box sx={{ lineHeight: 0 }}>
              <VersionPortrait
                characterKey={k}
                size={size}
                constellation={onlyOwn && !isOwn ? undefined : constellation}
                ownConstellation={isOwn}
                signature={refinement}
                highlighted={
                  !!rootMembers &&
                  (!rootMembers.includes(k) ||
                    isOwn ||
                    refinement !== undefined)
                }
              />
            </Box>
          </Tooltip>
        )
      })}
    </>
  )
}

/** A team's members by name, those other than the original's brighter: "Odette C2" */
export function VersionRoster({
  row,
  rootMembers,
}: {
  row: Lineup
  rootMembers: readonly CharacterKey[]
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  return (
    <>
      {row.members.map((k, i) => {
        const isOther =
          !rootMembers.includes(k) || k in row.cons || k in row.sig
        return (
          <Fragment key={k}>
            {i > 0 && (
              <Box component="span" sx={{ color: 'text.disabled', mx: 0.625 }}>
                ·
              </Box>
            )}
            <Box
              component="span"
              sx={{
                fontWeight: isOther ? 650 : 500,
                color: isOther ? 'text.primary' : 'text.secondary',
              }}
            >
              {investedName(
                memberName(t, k, gender),
                k,
                row,
                t('page_team:teamOpt.versions.noSig', 'no sig')
              )}
            </Box>
          </Fragment>
        )
      })}
    </>
  )
}

/** A team's rotation to read, under its first rotation if that is another */
export function RotationLines({
  text,
  opener,
  names,
}: {
  text: string
  opener: string
  names: RotationMember[]
}) {
  const { t } = useTranslation('page_team')
  const first = useMemo(
    () => shownFirst(text, opener, names, t as unknown as TFunction),
    [text, opener, names, t]
  )
  const lines = [
    ...(first ? [[first.label, first.text]] : []),
    [t('teamOpt.versions.rotationTitle', 'Rotation'), text],
  ]
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          sm: lines.length > 1 ? 'max-content minmax(0, 1fr)' : undefined,
        },
        columnGap: 1.5,
        rowGap: 0.75,
        alignItems: 'start',
        '& span': { fontSize: '12.5px !important' },
      }}
    >
      {lines.map(([label, line]) => (
        <Fragment key={label}>
          {lines.length > 1 && (
            <Typography
              sx={{ ...type.label, fontSize: 12, lineHeight: { sm: '20px' } }}
            >
              {label}
            </Typography>
          )}
          <RotationReadout
            text={line}
            opener=""
            counted={false}
            names={names}
          />
        </Fragment>
      ))}
    </Box>
  )
}
