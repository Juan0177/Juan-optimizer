import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import { CharacterContext, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'
import { memo, useContext, useId } from 'react'
import { LevelsFields } from './Members/LevelsFields'
import { MemberAvatar } from './TeamOptimize/MemberAvatar'
import { DialogHead } from './TeamOptimize/OptionTile'
import { tokens } from './TeamOptimize/ui'

/**
 * The level, constellation and talents of the open member, on its page. Mounted before it is `open`
 * it opens at once.
 */
export function LevelsDialog({
  open,
  onClose,
}: {
  open: boolean
  /** (the same one each time: another renders the dialog's content again) */
  onClose: () => void
}) {
  const titleId = useId()
  return (
    <ModalWrapper
      open={open}
      keepMounted
      onClose={onClose}
      containerProps={{ maxWidth: 'xs' }}
      aria-labelledby={titleId}
    >
      <LevelsCard titleId={titleId} onClose={onClose} />
    </ModalWrapper>
  )
}

const LevelsCard = memo(function LevelsCard({
  titleId,
  onClose,
}: {
  titleId: string
  onClose: () => void
}) {
  const { character } = useContext(CharacterContext)
  const { gender } = useDBMeta()
  return (
    <CardThemed>
      <DialogHead
        title={
          <>
            <MemberAvatar characterKey={character.key} size={32} />
            <span id={titleId}>
              <CharacterName characterKey={character.key} gender={gender} />
            </span>
          </>
        }
        onClose={onClose}
      />
      <Box sx={{ p: tokens.pad }}>
        <LevelsFields />
      </Box>
    </CardThemed>
  )
})
