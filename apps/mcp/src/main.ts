import './node18'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { helpText, runCommand } from './cli'
import { packagedFile } from './packaged'
import { createServer } from './server'
import { createNodePool } from './threads'

const pool = createNodePool({ script: packagedFile('engine.mjs') })
const args = process.argv.slice(2)

if (args.length)
  void runCommand(args, pool).then((code) => {
    process.exitCode = code
  })
else if (process.stdin.isTTY) process.stdout.write(helpText())
else
  serveStdio(() => {
    const server = createServer(pool)
    server.server.onclose = () => void pool.close()
    return server
  })
