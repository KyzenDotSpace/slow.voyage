import { expect, test } from 'bun:test'
import { join, relative } from 'node:path'

const root = import.meta.dir
const banned = /offline|adventure|memor(y|ies)|wander|nowhere|take your time/i
const screens = /^(components\/|routes\/|Drive\.tsx|useDrive\.ts|drive-state\.ts|seo\.ts)/
const quoted = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\\n]|\\.)*)`/g
const readable = (text: string) => /^[A-Z]/.test(text) || /\w \w/.test(text)

function said(path: string, source: string) {
  if (screens.test(path)) return source.split('\n')
  return source
    .split('\n')
    .flatMap((line) =>
      [...line.matchAll(quoted)]
        .map((match) => match[1] ?? match[2] ?? match[3] ?? '')
        .filter(readable),
    )
}

test('the text scan reads screens whole and picks sentences and names out of game data', () => {
  expect(
    said('components/Card.tsx', '<p>\n  An adventure\n</p>').some((line) => banned.test(line)),
  ).toBe(true)
  expect(said('game/bikes.ts', "  name: 'Wanderer',")).toEqual(['Wanderer'])
  expect(said('game/bikes.ts', "  bars: 'adventure',")).toEqual([])
})

test('nothing on screen talks about the game itself or makes small talk', async () => {
  const found: string[] = []
  for (const file of new Bun.Glob('**/*.{ts,tsx,json}').scanSync(root)) {
    const path = relative(root, join(root, file))
    if (/\.test\.tsx?$/.test(path)) continue
    for (const line of said(path, await Bun.file(join(root, path)).text()))
      if (banned.test(line)) found.push(`${path}: ${line.trim()}`)
  }
  const manifest = await Bun.file(join(root, '../public/manifest.webmanifest')).text()
  expect(manifest).not.toMatch(banned)
  expect(found).toEqual([])
})
