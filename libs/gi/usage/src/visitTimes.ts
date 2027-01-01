const MINUTE = 60_000

/** A visit ends after this long without a click, key or scroll */
export const VISIT_ENDS = 30 * MINUTE
/** A page nobody touches counts as in use for this long */
export const IN_USE = 2 * MINUTE
