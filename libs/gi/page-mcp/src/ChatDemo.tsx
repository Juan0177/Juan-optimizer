import AddRoundedIcon from '@mui/icons-material/AddRounded'
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded'
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import { Box, IconButton, Tooltip } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { example, exampleTeam } from './example'
import { useNamesText } from './useNamesText'
import { usePlayOnce } from './usePlayOnce'

interface Look {
  name: string
  window: string
  raised: string
  bubble: string
  text: string
  dim: string
  line: string
  send: string
  onSend: string
  /** Of the composer, of its button and of the question */
  radii: [string, string, string]
  answerFont: string
}
/** The windows of the apps, in their colours and not this site's */
const looks = {
  chatgpt: {
    name: 'ChatGPT',
    window: '#000000',
    raised: '#303030',
    bubble: '#303030',
    text: '#ffffff',
    dim: '#afafaf',
    line: 'rgba(255, 255, 255, 0.15)',
    send: '#ffffff',
    onSend: '#000000',
    radii: ['25px', '50%', '18px'],
    answerFont: 'inherit',
  },
  claude: {
    name: 'Claude',
    window: '#262624',
    raised: '#30302e',
    bubble: '#141413',
    text: '#faf9f5',
    dim: '#b0aea5',
    line: 'rgba(222, 220, 209, 0.15)',
    send: '#c6613f',
    onSend: '#faf9f5',
    radii: ['16px', '10px', '12px'],
    // (these have digits of one height)
    answerFont: 'Charter, Cambria, "Noto Serif", Georgia, serif',
  },
} satisfies Record<string, Look>
export type DemoApp = keyof typeof looks
export const hasDemo = (app: string): app is DemoApp => app in looks

/** When each part starts, in ms */
const TYPE = 500
const SEND = 2300
const CALCULATE = 2700
const ANSWER = 4400
const END = 5300

const EASE = 'cubic-bezier(.2, .7, .2, 1)'
const appear = (isShown: boolean, delay = 0) => ({
  opacity: isShown ? 1 : 0,
  transform: isShown ? 'none' : 'translateY(8px)',
  transition: `opacity .3s ${EASE}, transform .3s ${EASE}`,
  transitionDelay: isShown ? `${delay}ms` : '0ms',
})

/** Asking about a team in the app, played once: the question, the tool, the answer */
export function ChatDemo({ app }: { app: DemoApp }) {
  const look: Look = looks[app]
  const { t } = useTranslation('page_mcp')
  const names = useNamesText()
  const { ref, time, replay } = usePlayOnce(END)
  const question = t('demo.question', { team: names(...exampleTeam) })
  const dps = `${example.dps.toLocaleString('en')} DPS`
  const isSent = time >= SEND
  const typed = question.slice(
    0,
    Math.max(0, (question.length * (time - TYPE)) / (SEND - 250 - TYPE))
  )
  return (
    <Box
      ref={ref}
      sx={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: '12px',
        border: `1px solid ${look.line}`,
        bgcolor: look.window,
        color: look.text,
        fontSize: 14,
        lineHeight: 1.45,
      }}
    >
      <Box role="img" aria-label={`${look.name}: ${question} ${dps}`}>
        <TitleBar look={look} />
        <Box
          sx={{
            position: 'relative',
            display: 'grid',
            justifyItems: 'start',
            px: 2.5,
            pt: 1.5,
            pb: 9.5,
          }}
        >
          <Box
            sx={{
              justifySelf: 'end',
              maxWidth: '88%',
              px: 1.75,
              py: 1.125,
              borderRadius: look.radii[2],
              bgcolor: look.bubble,
              textWrap: 'pretty',
              ...appear(isSent),
            }}
          >
            {question}
          </Box>
          <Tool
            look={look}
            isShown={time >= CALCULATE}
            isDone={time >= ANSWER}
            text={t('demo.calculated')}
          />
          <Answer look={look} isShown={time >= ANSWER} dps={dps} />
          <Composer
            look={look}
            text={typed}
            isSent={isSent}
            isPressed={time >= SEND - 130 && !isSent}
          />
        </Box>
      </Box>
      {time >= END && (
        <Tooltip title={t('demo.again')}>
          <IconButton
            size="small"
            onClick={replay}
            sx={{
              position: 'absolute',
              top: 4,
              right: 6,
              color: look.dim,
              '&:hover': { color: look.text },
            }}
          >
            <ReplayRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  )
}

function TitleBar({ look }: { look: Look }) {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        height: 38,
        px: 1.75,
      }}
    >
      {['#ff5f57', '#febc2e', '#28c840'].map((color) => (
        <Box
          key={color}
          sx={{ width: 12, height: 12, borderRadius: '50%', bgcolor: color }}
        />
      ))}
      <Box
        sx={{
          position: 'absolute',
          insetInline: 0,
          textAlign: 'center',
          fontSize: 13,
          fontWeight: 600,
          color: look.dim,
        }}
      >
        {look.name}
      </Box>
    </Box>
  )
}

/** In the middle of a new chat; the first message sends it to the bottom, and leaves it empty */
function Composer({
  look,
  text,
  isSent,
  isPressed,
}: {
  look: Look
  text: string
  isSent: boolean
  isPressed: boolean
}) {
  return (
    <Box
      sx={{
        position: 'absolute',
        insetInline: 12,
        top: isSent ? '100%' : '50%',
        transform: `translateY(${isSent ? 'calc(-100% - 12px)' : '-50%'})`,
        transition: `top .4s ${EASE}, transform .4s ${EASE}`,
        p: 1,
        borderRadius: look.radii[0],
        border: `1px solid ${look.line}`,
        bgcolor: look.raised,
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateRows: isSent ? '0fr' : '1fr',
          transition: `grid-template-rows .4s ${EASE}`,
        }}
      >
        <Box sx={{ minHeight: 0, overflow: 'hidden' }}>
          <Box
            sx={{
              minHeight: 32,
              px: 1,
              pt: 0.5,
              pb: 1,
              opacity: isSent ? 0 : 1,
            }}
          >
            {text}
            <Box
              component="span"
              sx={{
                display: 'inline-block',
                width: '1.5px',
                height: '1.1em',
                ml: '1px',
                verticalAlign: 'text-bottom',
                bgcolor: look.text,
              }}
            />
          </Box>
        </Box>
      </Box>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pl: 0.5,
          color: look.dim,
        }}
      >
        <AddRoundedIcon sx={{ fontSize: 22 }} />
        <Box
          sx={{
            display: 'grid',
            placeItems: 'center',
            width: 32,
            height: 32,
            borderRadius: look.radii[1],
            bgcolor: look.send,
            color: look.onSend,
            opacity: text && !isSent ? 1 : 0.4,
            transform: isPressed ? 'scale(.86)' : 'none',
            transition: 'opacity .2s, transform .12s',
          }}
        >
          <ArrowUpwardRoundedIcon sx={{ fontSize: 20 }} />
        </Box>
      </Box>
    </Box>
  )
}

/** The program at work, then done */
function Tool({
  look,
  isShown,
  isDone,
  text,
}: {
  look: Look
  isShown: boolean
  isDone: boolean
  text: string
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        mt: 2,
        fontSize: 13,
        color: look.dim,
        ...appear(isShown),
      }}
    >
      <Box
        component="img"
        src="favicon.svg"
        alt=""
        sx={{ width: 20, height: 20, borderRadius: '5px' }}
      />
      <Box
        component="span"
        sx={
          isDone
            ? undefined
            : {
                '@keyframes demoWorking': { '50%': { opacity: 0.45 } },
                animation: 'demoWorking 1s ease-in-out infinite',
              }
        }
      >
        {isDone ? text : 'Stellar Optimizer…'}
      </Box>
    </Box>
  )
}

function Answer({
  look,
  isShown,
  dps,
}: {
  look: Look
  isShown: boolean
  dps: string
}) {
  const { t } = useTranslation('page_mcp')
  const names = useNamesText()
  const part = (index: number, children: ReactNode) => (
    <Box key={index} sx={appear(isShown, index * 90)}>
      {children}
    </Box>
  )
  return (
    <Box
      sx={{
        width: '100%',
        mt: 1.25,
        fontFamily: look.answerFont,
        fontSize: 15.5,
        fontVariantNumeric: 'lining-nums tabular-nums',
      }}
    >
      {part(0, <Box sx={{ fontSize: 24, fontWeight: 700 }}>{dps}</Box>)}
      {part(
        1,
        <Box sx={{ mb: 0.75 }}>
          {t('demo.rotation', { seconds: example.rotationSeconds })}
        </Box>
      )}
      {[...example.members]
        .sort((a, b) => b.sharePercent - a.sharePercent)
        .map(({ character, sharePercent }, index) =>
          part(
            2 + index,
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                py: 0.625,
                borderTop: index ? `1px solid ${look.line}` : undefined,
              }}
            >
              <span>{names(character)}</span>
              <span>{sharePercent.toFixed(1)}%</span>
            </Box>
          )
        )}
    </Box>
  )
}
