import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import { CharacterContext, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { CharacterName } from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'
import { useContext, useId } from 'react'
import { LevelsFields } from './Members/LevelsFields'
import { MemberAvatar } from './TeamOptimize/MemberAvatar'
import { DialogHead } from './TeamOptimize/OptionTile'
import { tokens } from './TeamOptimize/ui'

/** The level, constellation and talents of the open member, on its page */
export function LevelsDialog({ onClose }: { onClose: () => void }) {
  const { character } = useContext(CharacterContext)
  const { gender } = useDBMeta()
  const titleId = useId()
  return (
    <ModalWrapper
      open
      onClose={onClose}
      containerProps={{ maxWidth: 'xs' }}
      aria-labelledby={titleId}
    >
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
    </ModalWrapper>
  )
}
