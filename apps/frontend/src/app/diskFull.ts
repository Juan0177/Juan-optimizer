/** What is reported of it: the browsers' own words differ, down to a file's name */
export const DISK_FULL = new Error('The device is out of space')

/** A save failed as the device, or the browser's share of it, is full */
export const isDiskFull = (error: unknown) => {
  // (no `instanceof`: see `withIndexedDb`)
  const { name, message = '' } = (error ?? {}) as Partial<Error>
  return (
    name === 'QuotaExceededError' ||
    /NO_SPACE|full disk|disk is full|quota/i.test(message)
  )
}
