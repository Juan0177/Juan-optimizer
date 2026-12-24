import { ColorText } from '@genshin-optimizer/common/ui'
import { Box } from '@mui/material'
import type { ReactNode } from 'react'

const LINE = 22

/** A target in one line: its name, then what it is from where all of that fits */
export function TargetLine({
  icon,
  color,
  from,
  children,
}: {
  icon?: ReactNode
  color?: string
  from?: ReactNode
  children: ReactNode
}) {
  return (
    <Box
      component="span"
      sx={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        minWidth: 0,
        maxWidth: '100%',
        textAlign: 'left',
        '.Mui-disabled &': { opacity: 0.6 },
      }}
    >
      {icon && (
        <Box
          component="span"
          sx={{
            display: 'flex',
            flexShrink: 0,
            '& img': { width: LINE, height: LINE, objectFit: 'contain' },
          }}
        >
          {icon}
        </Box>
      )}
      <Box
        component="span"
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          // (a second line is not shown)
          flexWrap: 'wrap',
          height: LINE,
          lineHeight: `${LINE}px`,
          columnGap: 1.25,
          overflow: 'hidden',
        }}
      >
        <Box
          component="span"
          sx={{
            maxWidth: '100%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          <ColorText color={color}>{children}</ColorText>
        </Box>
        {from && (
          <Box
            component="span"
            sx={{
              color: 'text.secondary',
              fontWeight: 500,
              whiteSpace: 'nowrap',
            }}
          >
            {from}
          </Box>
        )}
      </Box>
    </Box>
  )
}
