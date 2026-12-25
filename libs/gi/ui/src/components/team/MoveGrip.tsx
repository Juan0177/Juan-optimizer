import { giTokens } from '@genshin-optimizer/gi/theme'
import DragIndicatorIcon from '@mui/icons-material/DragIndicator'
import type { ButtonBaseProps } from '@mui/material'
import { ButtonBase, Tooltip } from '@mui/material'
import { useTranslation } from 'react-i18next'

export const draggedMemberStyles = {
  position: 'relative',
  zIndex: 2,
  cursor: 'grabbing',
  transition: 'none',
  borderColor: giTokens.hairlineStrong,
  boxShadow: '0 12px 28px rgba(0, 0, 0, 0.55)',
  // (nothing in it is under the pointer: no tooltip lies over the others)
  '& > *': { pointerEvents: 'none' },
  // (the press would stay lit all the way)
  '& > .MuiTouchRipple-root': { display: 'none' },
} as const
/** How the members of a party with `useMemberDrag`'s props look while one is dragged */
export const partyMoveSx = {
  '&& > [data-dragged]': draggedMemberStyles,
} as const

/** What moves a team or a member in its list: dragged, or with the arrow keys while in focus */
export function MoveGrip({
  label,
  held = false,
  sx,
  ...props
}: {
  /** What it moves ("Move Team 1") */
  label: string
  /** It is being dragged */
  held?: boolean
} & Omit<ButtonBaseProps, 'children'>) {
  const { t } = useTranslation('page_teams')
  return (
    <Tooltip
      title={
        held || props.disabled
          ? ''
          : t('card.moveTip', 'Drag to move, or press the arrow keys')
      }
      describeChild
    >
      <ButtonBase
        {...props}
        disableRipple
        aria-label={label}
        sx={[
          {
            width: 32,
            height: 30,
            flexShrink: 0,
            borderRadius: 1,
            color: held ? giTokens.goldLight : 'text.secondary',
            cursor: held ? 'grabbing' : 'grab',
            touchAction: 'none',
            // easier to get hold of than its icon
            '&::after': {
              content: '""',
              position: 'absolute',
              inset: '-8px -4px',
            },
            '&:hover': { color: giTokens.goldLight },
            '&.Mui-focusVisible': { outline: `2px solid ${giTokens.gold}` },
            '&.Mui-disabled': { opacity: 0.35 },
          },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
      >
        <DragIndicatorIcon />
      </ButtonBase>
    </Tooltip>
  )
}
