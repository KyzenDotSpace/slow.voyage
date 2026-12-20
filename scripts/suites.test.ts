import { expect, test } from 'bun:test'
import { scripts } from '../package.json'

const commands: Record<string, string> = scripts
const runners = new Set(['test', 'scripts/browser-tests.ts'])

function filtersRunBy(name: string, seen = new Set<string>()): string[] {
  const command = commands[name]
  if (command === undefined || seen.has(name)) return []
  seen.add(name)
  return command.split('&&').flatMap((part) => {
    const [tool, verb = '', next = '', ...rest] = part.trim().split(/\s+/)
    if (tool !== 'bun') return []
    if (verb === 'run') return filtersRunBy(next, seen)
    if (!runners.has(verb)) return []
    return [next, ...rest].filter((word) => word && !word.startsWith('-') && !/^\d+$/.test(word))
  })
}

async function hookScripts() {
  const hook = await Bun.file('lefthook.yml').text()
  return Array.from(hook.matchAll(/run:\s*bun run (\S+)/g), (match) => match[1] ?? '')
}

function testFiles() {
  const listed = Bun.spawnSync([
    'git',
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    '*.test.ts',
    '*.test.tsx',
  ])
  return listed.stdout.toString().split('\n').filter(Boolean)
}

test('the pre-commit hook runs every test file in the repository', async () => {
  const filters = (await hookScripts()).flatMap((name) => filtersRunBy(name))
  expect(filters).toContain('src')
  const skipped = testFiles().filter((file) => !filters.some((filter) => file.includes(filter)))
  expect(skipped).toEqual([])
})
