import { ThemeProvider } from '@emotion/react'
import { clearAppStorage } from '@genshin-optimizer/common/database'
import { ReadOnlyTextArea } from '@genshin-optimizer/common/react-util'
import { CardThemed } from '@genshin-optimizer/common/ui'
import { isDev } from '@genshin-optimizer/common/util'
import { theme } from '@genshin-optimizer/gi/theme'
import { currentRelease, DatabaseCard } from '@genshin-optimizer/gi/ui'
import DeleteForeverIcon from '@mui/icons-material/DeleteForever'
import ErrorIcon from '@mui/icons-material/Error'
import RefreshIcon from '@mui/icons-material/Refresh'
import {
  Box,
  Button,
  CardActions,
  CardContent,
  CssBaseline,
  Divider,
  Stack,
  StyledEngineProvider,
  Typography,
} from '@mui/material'
import type { ErrorInfo, ReactNode } from 'react'
import { Component, Suspense } from 'react'
import type { WithTranslation } from 'react-i18next'
import { withTranslation } from 'react-i18next'
import { applyUpdate, currentBuild, newerBuild } from '../updateCheck'
import { CrashReport } from './CrashReport'
import SpaghettiCode from './SpaghettiCode.png'

interface Props extends WithTranslation {
  children?: ReactNode
}

interface State {
  error?: Error
  /** Where in the component tree it happened (minified names with bundle positions in production) */
  componentStack?: string
}

class ErrorBoundary extends Component<Props, State> {
  public override state: State = {
    error: undefined,
  }

  public static getDerivedStateFromError(error: Error): State {
    // Update state so the next render will show the fallback UI.
    if (isDev) return { error: undefined }
    return { error }
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo)
    // in the report: the components it happened in (the error's own stack is only React's internals
    // for errors React throws, e.g. #185 "Maximum update depth exceeded")
    if (errorInfo.componentStack)
      this.setState({
        componentStack: errorInfo.componentStack
          .trim()
          .split('\n')
          .slice(0, 40)
          .join('\n'),
      })
  }

  public override render() {
    if (this.state.error) {
      document.title = 'ERROR'
      const t = this.props.t
      const reproStr =
        'Please enter the steps to reproduce this error below:\n1. '
      const page = `${window.location.host}${window.location.pathname}${window.location.hash.replace(/\?.*$/, '')}`
      const errorStr = `Page: ${page}\nVersion: v${currentRelease.version} (build ${currentBuild})\nMessage: ${this.state.error.message}\nName: ${this.state.error.name}\nStack: ${this.state.error.stack}${this.state.componentStack ? `\nComponents: ${this.state.componentStack}` : ''}`
      const uploadStr = "**Don't forget to upload your JSON file!**"
      const textBoxVal = `${reproStr}\n\n${uploadStr}\n\n\`\`\`\n${errorStr}\n\`\`\``
      const onNuke = async () => {
        if (!window.confirm(t`confirmNuke`)) return
        // the data (IndexedDB, saved before going on) and this device's settings (localStorage)
        await clearAppStorage().catch(console.error)
        localStorage.clear()
        window.alert(t`finishNuke`)
        document.location.reload()
      }

      return (
        <Suspense>
          <StyledEngineProvider injectFirst>
            <ThemeProvider theme={theme}>
              <CssBaseline enableColorScheme />
              <Box
                display="flex"
                minWidth="100vw"
                minHeight="100vh"
                justifyContent="center"
                alignItems="center"
                p={2}
              >
                <CardThemed bgt="light">
                  <Box display="flex" flexDirection="column">
                    <CardContent
                      sx={{
                        display: 'flex',
                        gap: 2,
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <Typography variant="h6">{t`title`}</Typography>
                      <ErrorIcon color="error" />
                    </CardContent>
                    <Divider />
                    {newerBuild() && (
                      // an error from old code (served by the offline cache): the fix may be live
                      <CardContent sx={{ pb: 0 }}>
                        <Button
                          variant="contained"
                          color="success"
                          onClick={() => void applyUpdate()}
                        >
                          {t(
                            'oldVersion',
                            'This page runs an older version: reload to get the latest'
                          )}
                        </Button>
                      </CardContent>
                    )}
                    <Box display="flex">
                      <CardContent sx={{ flexGrow: 1, maxWidth: 600 }}>
                        <Typography>{t`p1.1`}</Typography>
                        <Typography>{t`p1.2`}</Typography>
                        <ul>
                          <Typography>
                            <li>{t`fixes.1`}</li>
                          </Typography>
                          <Typography>
                            <li>{t`fixes.2`}</li>
                          </Typography>
                          <Typography>
                            <li>{t`fixes.3`}</li>
                          </Typography>
                        </ul>
                        <Typography>{t`p2Save`}</Typography>
                        <ul>
                          <Typography>
                            <li>{t`report.1`}</li>
                          </Typography>
                          <Typography>
                            <li>{t`report.2`}</li>
                          </Typography>
                        </ul>
                      </CardContent>
                      <Stack p={1}>
                        <Box
                          component="img"
                          src={SpaghettiCode}
                          maxWidth={400}
                        />
                        <Typography fontStyle="italic">{t`caption`}</Typography>
                      </Stack>
                    </Box>
                    <CardContent sx={{ gap: 2, p: 0 }}>
                      <Box p={2} pb={0}>
                        <CrashReport
                          crash={{
                            name: this.state.error.name,
                            message: this.state.error.message,
                            stack: this.state.error.stack?.slice(0, 4000),
                            componentStack: this.state.componentStack,
                          }}
                        />
                      </Box>
                      <Box p={2}>
                        <ReadOnlyTextArea value={textBoxVal} />
                      </Box>
                      <DatabaseCard readOnly />
                    </CardContent>
                    <Divider />
                    <CardActions
                      sx={{ display: 'flex', justifyContent: 'space-between' }}
                    >
                      <Button
                        startIcon={<RefreshIcon />}
                        onClick={() => document.location.reload()}
                      >{t`refresh`}</Button>
                      <Button
                        color="error"
                        startIcon={<DeleteForeverIcon />}
                        onClick={onNuke}
                      >{t`nuke`}</Button>
                    </CardActions>
                  </Box>
                </CardThemed>
              </Box>
            </ThemeProvider>
          </StyledEngineProvider>
        </Suspense>
      )
    }

    return this.props.children
  }
}

export default withTranslation('page_error')(
  ErrorBoundary
) as React.ComponentType<{ children: ReactNode }>
