export interface SimGear {
  sets?: Partial<Record<string, number>>
  weapon?: string
  refinement?: number
  /**
   * Sets and weapons played as if worn, but only for the effects that open their own buff windows
   * (the sheets count such a window only when the set's pieces or the weapon are on): what KQM's
   * search may give the member, so every option is judged with its effects in the rotation. Effects
   * that change the play itself (cooldowns, attack speed, heals) stay on the gear worn; an extra
   * hit is kept apart (`SimHit.tried`), with `hits`. `refinements`: what a candidate weapon is
   * played at.
   */
  candidates?: {
    sets?: readonly string[]
    weapons?: readonly string[]
    refinements?: Readonly<Partial<Record<string, number>>>
    hits?: true
  }
}
