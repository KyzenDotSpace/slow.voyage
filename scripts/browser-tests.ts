import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { relative, resolve } from 'node:path'

const lockWaitSeconds = 600
const runLimitSeconds = 360
const busy = 75
const suites = process.argv.slice(2)

function lockFile() {
  const configured = process.env.BROWSER_LOCK?.trim()
  if (configured) return resolve(configured)
  const common = Bun.spawnSync(['git', 'rev-parse', '--git-common-dir']).stdout.toString().trim()
  return resolve(common, 'browser.lock')
}

function underLock(path: string, command: string[]) {
  if (Bun.which('lockf')) return ['lockf', '-k', '-t', String(lockWaitSeconds), path, ...command]
  if (Bun.which('flock'))
    return ['flock', '-E', String(busy), '-w', String(lockWaitSeconds), path, ...command]
  throw new Error('Browser tests need lockf or flock to share the browser with other runs.')
}

async function waitForLock() {
  const path = lockFile()
  const child = Bun.spawn(underLock(path, [process.execPath, import.meta.path, ...suites]), {
    env: { ...process.env, BROWSER_TESTS_LOCKED: 'yes' },
    stdio: ['inherit', 'inherit', 'inherit'],
  })
  const code = await child.exited
  if (code === busy)
    console.error(
      `Browser tests waited ${lockWaitSeconds / 60} minutes for the browser lock at ${path} and gave up. Another browser run still holds it; commit again once it finishes.`,
    )
  return code
}

async function runLocked() {
  const deadline = Date.now() + runLimitSeconds * 1000
  const run = async (command: string[], env: Record<string, string> = {}) => {
    const child = Bun.spawn(command, {
      env: { ...process.env, ...env },
      stdio: ['inherit', 'inherit', 'inherit'],
    })
    const timer = setTimeout(() => child.kill('SIGINT'), Math.max(0, deadline - Date.now()))
    const code = await child.exited
    clearTimeout(timer)
    if (Date.now() >= deadline) {
      console.error(`Browser tests passed the ${runLimitSeconds} s limit and were stopped.`)
      return 1
    }
    return code
  }
  const built = await run([process.execPath, 'run', 'build'], { VITE_EXPOSE_VOYAGE: 'yes' })
  if (built !== 0) return built
  const root = resolve('.review/tmp')
  await mkdir(root, { recursive: true })
  const scratch = await mkdtemp(resolve(root, 'browser-tests-'))
  const code = await run([process.execPath, 'test', ...suites], {
    TMPDIR: scratch,
    TMP: scratch,
    TEMP: scratch,
  })
  if (code === 0) await rm(scratch, { recursive: true, force: true })
  else console.error(`Browser scratch retained: ${relative(process.cwd(), scratch)}`)
  return code
}

process.exitCode =
  process.env.BROWSER_TESTS_LOCKED === 'yes' ? await runLocked() : await waitForLock()
