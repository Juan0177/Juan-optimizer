/** Runs at the end of every page here (`countTag` in shell.mts) */
import { countGuide } from '@genshin-optimizer/gi/usage/guides'
import { CALCULATED } from './pageData'

countGuide(document.currentScript!.dataset['page']!, CALCULATED)
