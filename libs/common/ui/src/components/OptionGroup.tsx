import { Box, ListSubheader } from '@mui/material'
import { type ReactNode, useId } from 'react'

/** Some of a search list's options under their heading, which stays in view while they scroll */
export function OptionGroup({
  title,
  children,
}: {
  title: ReactNode
  children?: ReactNode
}) {
  const titleId = useId()
  return (
    <li role="presentation">
      <ListSubheader component="div" id={titleId}>
        {title}
      </ListSubheader>
      <Box component="ul" role="group" aria-labelledby={titleId} sx={{ p: 0 }}>
        {children}
      </Box>
    </li>
  )
}
