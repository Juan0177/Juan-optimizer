import { ModalPresence } from '@genshin-optimizer/common/ui'
import { type ReactNode, useCallback, useState } from 'react'
import {
  type RotationSearchActions,
  RotationSearchDialog,
} from './RotationSearchDialog'
import type { RotationSearchInput } from './useRotationSearch'

/**
 * A tab's rotation search: what opens it (drawn by `children`), and its window while it is open,
 * with a rotation written or none, and whether or not builds were found before
 */
export function RotationSearch({
  children,
  ...search
}: RotationSearchInput &
  RotationSearchActions & {
    children: (open: () => void) => ReactNode
  }) {
  const [isOpen, setIsOpen] = useState(false)
  const open = useCallback(() => setIsOpen(true), [])
  const close = useCallback(() => setIsOpen(false), [])
  return (
    <>
      {children(open)}
      <ModalPresence open={isOpen}>
        {() => <RotationSearchDialog {...search} onClose={close} />}
      </ModalPresence>
    </>
  )
}
