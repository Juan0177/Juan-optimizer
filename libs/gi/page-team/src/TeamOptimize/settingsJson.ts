/**
 * Settings as JSON with every object's keys in order: the same settings give the same text, as
 * computed and as the database gives them back (in its schema's order, without the energy traces'
 * CRIT contexts: never saved, and the traces' events keep their keys)
 */
export const settingsJson = (value: unknown) =>
  JSON.stringify(value, (key, v: unknown) =>
    key === 'critHits'
      ? undefined
      : v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(
            Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          )
        : v
  )
