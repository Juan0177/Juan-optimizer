import { getUnitStr, objPathValue } from '@genshin-optimizer/common/util'
import type { OptConfig } from '@genshin-optimizer/gi/db'
import { KeyMap } from '@genshin-optimizer/gi/keymap'
import type { Data, Info, NumNode } from './type'

function unitOf(info: Info | undefined) {
  if (!info) return undefined
  if (info.unit !== undefined || 'unit' in info) return info.unit
  return info.path && KeyMap.getStr(info.path)
    ? getUnitStr(info.path)
    : undefined
}

export function statFilterToNumNode(
  workerData: Data,
  statFilters: OptConfig['statFilters']
): Array<{ value: NumNode; minimum: number; path: string[] }> {
  return Object.entries(statFilters)
    .flatMap(([pathStr, settings]) =>
      settings
        .filter((setting) => !setting.disabled)
        .map((setting) => {
          const path = JSON.parse(pathStr) as string[]
          const filterNode: NumNode = objPathValue(
            workerData.display ?? {},
            path
          )
          const minimum =
            unitOf(filterNode?.info) === '%'
              ? setting.value / 100
              : setting.value
          return { value: filterNode, minimum, path }
        })
    )
    .filter((x) => x.value && x.minimum > Number.NEGATIVE_INFINITY)
}
