import { leadCharges, type UnledCharge } from '@genshin-optimizer/engine/sim'
import { Box, Button, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { useSimText } from './simText'
import { quickSx } from './ui'

/** A rotation box's text, and how to change it */
export interface WarnedText {
  text: string
  setText: (text: string) => void
}

/**
 * What a rotation's play warns of, one line each. A Charged Attack that needs a Normal Attack
 * before it can be written with one from its line, everywhere the member's is, in the rotation and
 * in the first one where that can be changed here (`opener`).
 */
export function RotationWarnings({
  warnings,
  unledCharges = [],
  loop,
  opener,
  disabled,
}: {
  warnings: readonly string[]
  unledCharges?: readonly UnledCharge[]
  loop: WarnedText
  opener?: WarnedText
  /** The warnings are of an earlier text: its places are not this one's */
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  // (shown in the site's language; matched to its Charged Attacks by the simulation's own text)
  const simText = useSimText()
  return warnings.map((warning) => {
    /** The text with the Normal Attacks this warning asks for (`first`: the first rotation's) */
    const led = ({ text }: WarnedText, first: boolean) =>
      leadCharges(
        text,
        unledCharges.flatMap((c) =>
          c.warning === warning && !!c.opener === first ? (c.at ?? []) : []
        )
      )
    const inLoop = led(loop, false)
    const inOpener = opener && led(opener, true)
    const fixes = inLoop !== loop.text || inOpener !== opener?.text
    return (
      <Box
        key={warning}
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 1,
        }}
      >
        <Typography variant="body2" color="warning.main">
          {simText(warning)}
        </Typography>
        {fixes && (
          <Button
            size="small"
            variant="outlined"
            color="warning"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (inLoop !== loop.text) loop.setText(inLoop)
              if (opener && inOpener !== undefined && inOpener !== opener.text)
                opener.setText(inOpener)
            }}
            sx={{ py: 0, ...quickSx }}
          >
            {t('teamOpt.writer.leadCharge', 'Write N1 CA')}
          </Button>
        )}
      </Box>
    )
  })
}
