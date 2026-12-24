import { Box, ListSubheader } from '@mui/material'
import type { ReactNode } from 'react'

/** Some of a search list's options under their heading, which stays in view while they scroll */
export function OptionGroup({
  title,
  children,
}: {
  title: ReactNode
  children?: ReactNode
}) {
  return (
    <li>
      <ListSubheader component="div">{title}</ListSubheader>
      <Box component="ul" sx={{ p: 0 }}>
        {children}
      </Box>
    </li>
  )
}
