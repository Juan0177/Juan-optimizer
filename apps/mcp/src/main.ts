import './node18'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { helpText, runCommand } from './cli'
import { packagedFile } from './packaged'
import { createServer } from './server'
import { createNodePool } from './threads'
import { createUsage } from './usage'

const pool = createNodePool({ script: packagedFile('engine.mjs') })
const args = process.argv.slice(2)
const usage = createUsage({ isCommand: !!args.length })

if (args.length)
  void runCommand(args, pool, usage).then((code) => {
    process.exitCode = code
  })
else if (process.stdin.isTTY) process.stdout.write(helpText())
else
  serveStdio(() => {
    const server = createServer(pool, usage)
    server.server.onclose = () => {
      void pool.close()
      void usage.tell()
    }
    return server
  })
