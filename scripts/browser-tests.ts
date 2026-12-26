import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { describeTimes, describeUnfinished, readMoments, timeTests } from './browser-report'

const lockWaitSeconds = 600
const runLimitSeconds = 360
const stopGraceSeconds = 5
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
    env: {
      ...process.env,
      BROWSER_TESTS_LOCKED: 'yes',
      BROWSER_TESTS_ASKED: String(Date.now()),
    },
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
  const began = Date.now()
  const deadline = began + runLimitSeconds * 1000
  const phases = [
    ['waiting for the lock', began - Number(process.env.BROWSER_TESTS_ASKED ?? began)],
  ]
  const run = async (
    phase: string,
    command: string[],
    env: Record<string, string> = {},
    beforeStop = () => {},
  ) => {
    const from = Date.now()
    const child = Bun.spawn(command, {
      env: { ...process.env, ...env },
      stdio: ['inherit', 'inherit', 'inherit'],
    })
    let stopped = false
    let force: ReturnType<typeof setTimeout> | undefined
    const timer = setTimeout(
      () => {
        stopped = true
        beforeStop()
        child.kill('SIGINT')
        force = setTimeout(() => child.kill('SIGKILL'), stopGraceSeconds * 1000)
      },
      Math.max(0, deadline - from),
    )
    const code = await child.exited
    clearTimeout(timer)
    clearTimeout(force)
    phases.push([phase, Date.now() - from])
    if (stopped)
      console.error(`Browser tests passed the ${runLimitSeconds} s limit and were stopped.`)
    return { code: stopped ? 1 : code }
  }
  const showPhases = () =>
    console.log(
      `Browser run: ${phases.map(([phase, time]) => `${phase} ${(Number(time) / 1000).toFixed(1)} s`).join(', ')}, limit ${runLimitSeconds} s`,
    )
  const built = await run('build', [process.execPath, 'run', 'build'], {
    VITE_EXPOSE_VOYAGE: 'yes',
  })
  if (built.code !== 0) {
    showPhases()
    return built.code
  }
  const root = resolve('.review/tmp')
  await mkdir(root, { recursive: true })
  const scratch = await mkdtemp(resolve(root, 'browser-tests-'))
  const log = resolve(scratch, 'times.jsonl')
  const readTests = () =>
    existsSync(log) ? timeTests(readMoments(readFileSync(log, 'utf8')), Date.now()) : []
  let atLimit: ReturnType<typeof readTests> | null = null
  const { code } = await run(
    'tests',
    [process.execPath, 'test', ...suites],
    { TMPDIR: scratch, TMP: scratch, TEMP: scratch, BROWSER_TESTS_LOG: log },
    () => {
      atLimit = readTests()
    },
  )
  console.log(describeTimes(atLimit ?? readTests()))
  if (atLimit) console.error(describeUnfinished(atLimit))
  showPhases()
  if (code === 0) await rm(scratch, { recursive: true, force: true })
  else console.error(`Browser scratch retained: ${relative(process.cwd(), scratch)}`)
  return code
}

process.exitCode =
  process.env.BROWSER_TESTS_LOCKED === 'yes' ? await runLocked() : await waitForLock()
