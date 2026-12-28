import { useTeam } from '@genshin-optimizer/gi/db-ui'
import {
  CharacterMultiSelectionModal,
  CharacterSingleSelectionModal,
} from '@genshin-optimizer/gi/ui'
import { Suspense, useMemo, useState } from 'react'
import { useMemberSlots } from './useMemberSlots'

/** What the team can do with one of its members */
export interface MemberActions {
  onChangeCharacter: () => void
  onRemove: () => void
  /** To the place before or after its own (undefined: it is the first or last) */
  onMoveBack?: () => void
  onMoveOn?: () => void
  /** Changes places with the first, who is on the field where nothing says otherwise */
  onToField?: () => void
}

/**
 * Who is in the team, changed wherever its members are shown: `pick` opens the character picker for
 * a place, `pickAll` the one for the whole team (`dialogs`: render them once)
 */
export function useRoster(teamId: string) {
  const loadoutData = useTeam(teamId, (team) => team!.loadoutData)
  const slots = useMemberSlots(teamId)
  const [picking, setPicking] = useState<number | 'all'>()
  return useMemo(() => {
    const close = () => setPicking(undefined)
    const place = typeof picking === 'number' ? picking : undefined
    return {
      pick: setPicking as (place: number) => void,
      pickAll: () => setPicking('all'),
      /** The first place without a member (-1: the team is full) */
      freePlace: loadoutData.findIndex((datum) => !datum),
      actionsOf: (teamCharId: string): MemberActions => {
        const at = loadoutData.findIndex(
          (datum) => datum?.teamCharId === teamCharId
        )
        const swapWith = (other: number) =>
          loadoutData[other] ? () => slots.swap(at, other) : undefined
        return {
          onChangeCharacter: () => setPicking(at),
          onRemove: () => slots.remove(at),
          onMoveBack: swapWith(at - 1),
          onMoveOn: swapWith(at + 1),
          onToField: at > 0 ? () => slots.swap(at, 0) : undefined,
        }
      },
      dialogs: (
        <>
          <Suspense fallback={false}>
            <CharacterSingleSelectionModal
              show={place !== undefined}
              onHide={close}
              onSelect={(characterKey) => {
                if (place !== undefined) slots.put(characterKey, place)
              }}
              selectedIndex={place}
              loadoutData={loadoutData}
            />
          </Suspense>
          <Suspense fallback={false}>
            <CharacterMultiSelectionModal
              show={picking === 'all'}
              onHide={close}
              onSelect={slots.putAll}
              loadoutData={loadoutData}
            />
          </Suspense>
        </>
      ),
    }
  }, [loadoutData, slots, picking])
}
