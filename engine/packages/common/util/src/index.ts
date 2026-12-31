export {
  arrayMove,
  cartesian,
  handleMultiSelect,
  linspace,
  notEmpty,
  range,
  toggleArr,
  toggleInArr,
  transposeArray,
} from './lib/array'
export { awakeTimeout } from './lib/awakeTimeout'
export { BorrowManager } from './lib/BorrowManager'
export { colorToRgbaString, hexToColor } from './lib/color'
export {
  compressToB64Gzip,
  compressToB64GzipAsync,
  unzipFromB64Gzip,
} from './lib/compress'
export {
  deviceMemoryGb,
  isOutOfMemory,
  noteOutOfMemory,
} from './lib/deviceMemory'
export { Heap } from './lib/heap'
export { isDev, shouldShowDevComponents } from './lib/isDev'
export { clamp, clamp01, toDecimal, toPercent, within } from './lib/number'
export type { Unit } from './lib/numDisplay'
export {
  figureText,
  getUnitStr,
  isPercentStat,
  thousandsApart,
  valueString,
} from './lib/numDisplay'
export {
  crawlObject,
  crawlObjectAsync,
  deepFreeze,
  deletePropPath,
  extraneousObjKeys,
  getObjectKeysRecursive,
  keepSame,
  layeredAssignment,
  missingObjKeys,
  ObjNotMatchError,
  objClearEmpties,
  objKeyMap,
  objKeyValMap,
  objMap,
  objMultiplication,
  objPathValue,
  removeUndefinedFields,
  sameData,
  verifyObjKeys,
} from './lib/object'
export { getRandomElementFromArray, getRandomIntInclusive } from './lib/random'
export {
  beginLargeRun,
  followSharedMemory,
  isMemoryShared,
} from './lib/sharedMemory'
export type { FilterConfigs, SortConfigs } from './lib/sortFilters'
export { filterFunction, sortFunction } from './lib/sortFilters'
export type { SteadyWorker } from './lib/steadyWorker'
export {
  steadyWorker,
  WORKER_AGAIN_MS,
  WORKER_START_MS,
} from './lib/steadyWorker'
export { levenshteinDistance, strPadLeft } from './lib/string'
export {
  DAY_MS,
  fileTime,
  HOUR_MS,
  MINUTE_MS,
  msToUnits,
  SECOND_MS,
  timeString,
  timeStringMs,
} from './lib/time'
export { bulkCatTotal, catTotal } from './lib/totalUtils'
export {
  assertUnreachable,
  deepClone,
  evalIfFunc,
  isIn,
  nameToKey,
} from './lib/util'
export { validateValue } from './lib/validation'
export type { PostedError } from './lib/workerError'
export { errorFrom, postedError, workerFailure } from './lib/workerError'
