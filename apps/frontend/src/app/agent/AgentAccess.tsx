import { onDemand } from '@genshin-optimizer/common/react-util'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { Toast } from '@genshin-optimizer/gi/ui'
import SmartToyRoundedIcon from '@mui/icons-material/SmartToyRounded'
import { Button } from '@mui/material'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { whenIdle } from '../whenIdle'
import type { AgentPage } from './page'
import type { PageAgent } from './pageAgent'
import { modelContext, offerToBrowser } from './webmcp'
import { agentWork } from './work'

declare global {
  interface Window {
    /** The same tools for agents that run scripts on the page, and for anyone's own */
    stellarOptimizer?: {
      tools: () => Promise<PageAgent['tools']>
      call: PageAgent['call']
    }
  }
}

const loadPageAgent = onDemand(() => import('./pageAgent.js'))

function offerTools(page: () => AgentPage) {
  let agent: Promise<PageAgent> | undefined
  const load = () =>
    (agent ??= loadPageAgent().then(({ createPageAgent }) =>
      createPageAgent(page)
    ))
  window.stellarOptimizer = {
    tools: async () => (await load()).tools,
    call: async (name, input, options) =>
      (await load()).call(name, input, options),
  }
  const context = modelContext()
  if (!context) return () => {}
  let takeAway = () => {}
  const cancel = whenIdle(() => {
    takeAway = offerToBrowser(context, load)
  })
  return () => {
    cancel()
    takeAway()
  }
}

/** The tools an AI agent has on this site, and the note that one is calculating */
export function AgentAccess() {
  const { t } = useTranslation('ui')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const page = useRef<AgentPage>({ database, gender })
  page.current = { database, gender }
  useEffect(() => offerTools(() => page.current), [])
  const work = useSyncExternalStore(agentWork.subscribe, agentWork.now)
  // (closed: until all that runs is over; only Stop stops it)
  const [isClosed, setIsClosed] = useState(false)
  if (isClosed && !work) setIsClosed(false)
  return (
    <Toast
      open={!!work && !isClosed}
      onClose={() => setIsClosed(true)}
      isAtTop
      tone="info"
      icon={<SmartToyRoundedIcon />}
      message={t('agent.atWork', {
        defaultValue: 'An AI agent is calculating… {{percent}}%',
        percent: work?.progress ?? 0,
      })}
      actions={
        <Button size="small" color="inherit" onClick={agentWork.stopAll}>
          {t('agent.stop', 'Stop')}
        </Button>
      }
    />
  )
}
