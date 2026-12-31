import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import type { ButtonProps } from '@mui/material'
import {
  Button,
  ClickAwayListener,
  Grow,
  MenuList,
  Paper,
  Popper,
  Skeleton,
} from '@mui/material'
import type { KeyboardEvent } from 'react'
import { Suspense, useCallback, useId, useState } from 'react'

export type DropdownButtonProps = Omit<ButtonProps, 'title'> & {
  title: React.ReactNode
  id?: string
  children: React.ReactNode
}
export function DropdownButton({
  title,
  children,
  id: ownId,
  ...props
}: DropdownButtonProps) {
  const newId = useId()
  const id = ownId ?? newId
  const menuId = `${id}-menu`
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null)
  const open = Boolean(anchorEl)
  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) =>
      setAnchorEl(event.currentTarget),
    [setAnchorEl]
  )
  const handleClose = useCallback(() => setAnchorEl(null), [setAnchorEl])
  /** Once chosen, or left with a key, the focus is on the button again */
  const handleLeave = () => {
    anchorEl?.focus()
    handleClose()
  }
  // (an item chosen with a key gets no click: Enter counts as it is pressed, Space as it is let go)
  const handleKeyDown = (event: KeyboardEvent) => {
    if (!['Escape', 'Tab', 'Enter'].includes(event.key)) return
    event.preventDefault()
    // (a dialog around it stays open)
    event.stopPropagation()
    handleLeave()
  }
  const handleKeyUp = (event: KeyboardEvent) => {
    if (event.key === ' ') handleLeave()
  }

  return (
    <Suspense
      fallback={
        <Button endIcon={<KeyboardArrowDownIcon />} {...props}>
          <Skeleton width={50} />
        </Button>
      }
    >
      <Button
        {...props}
        id={id}
        aria-controls={open ? menuId : undefined}
        aria-haspopup="menu"
        aria-expanded={open ? 'true' : undefined}
        onClick={handleClick}
        endIcon={<KeyboardArrowDownIcon />}
      >
        {title}
      </Button>
      {/* biome-ignore lint/a11y/useValidAriaRole: not the Popper's own "tooltip" */}
      <Popper
        role={undefined}
        anchorEl={anchorEl}
        open={open}
        placement="bottom-start"
        transition
        onClick={handleLeave}
        sx={{ zIndex: 1500 }} // Appear above modals
        modifiers={[{ name: 'offset', options: { offset: [0, 4] } }]}
      >
        {({ TransitionProps, placement }) => (
          <Grow
            {...TransitionProps}
            style={{
              transformOrigin:
                placement === 'bottom-start' ? 'left top' : 'left bottom',
            }}
          >
            {/* same surface as the theme's menus; at least as wide as its button */}
            <Paper
              sx={(theme) => ({
                minWidth: anchorEl?.offsetWidth,
                maxHeight: '50vh',
                overflow: 'auto',
                py: 0.5,
                borderRadius: 1.25,
                backgroundColor:
                  theme.palette.contentLight?.main ??
                  theme.palette.background.paper,
                backgroundImage: 'none',
                outline: `1px solid ${theme.palette.divider}`,
                outlineOffset: -1,
                boxShadow: '0 16px 40px rgba(0, 0, 0, 0.55)',
              })}
            >
              <ClickAwayListener onClickAway={handleClose}>
                <div>
                  {' '}
                  {/* div needed for ClickAwayListener to function */}
                  {/* set Skeleton to be really high so the taller dropdowns can still be placed properly... */}
                  <Suspense fallback={<Skeleton width="100%" height="1000" />}>
                    <MenuList
                      id={menuId}
                      aria-labelledby={id}
                      autoFocusItem={open}
                      onKeyDown={handleKeyDown}
                      onKeyUp={handleKeyUp}
                    >
                      {children}
                    </MenuList>
                  </Suspense>
                </div>
              </ClickAwayListener>
            </Paper>
          </Grow>
        )}
      </Popper>
    </Suspense>
  )
}
