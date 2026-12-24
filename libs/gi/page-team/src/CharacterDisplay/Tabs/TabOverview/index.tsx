import { MemberStats } from '../../MemberStats'
import { GearPanel } from './GearPanel'

/** The member's gear, its stats and damage */
export default function TabOverview() {
  return (
    <MemberStats>
      <GearPanel />
    </MemberStats>
  )
}
