import type { CalcResult, UIData } from '@genshin-optimizer/gi/uidata'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import type { ReactNode } from 'react'

export interface IBasicFieldDisplay {
  canShow?: (data: UIData) => boolean
  text: ReactNode
  value?: ((data: UIData) => number | ReactNode) | number | ReactNode
  fixed?: number
  variant?: string | ((data: UIData) => string)
  unit?: ReactNode
  textSuffix?: ReactNode
}

export interface INodeFieldDisplay {
  canShow?: (data: UIData) => boolean
  node:
    | NumNode
    | ((data: UIData) => { data: UIData; result: CalcResult } | undefined)
}

export type IFieldDisplay = INodeFieldDisplay | IBasicFieldDisplay
