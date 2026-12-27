import type { Page } from 'playwright-core'
export default async function unif(page: Page) {
  return page.evaluate(() => { const v = (window as any).voyage; const out: any = {}; const seen = new Set<any>()
    const walk = (o: any, path: string, d: number) => { if (!o || typeof o !== 'object' || seen.has(o) || d > 5) return; seen.add(o)
      for (const k of Object.keys(o)) { const x = o[k]; if (/grain|time|frame|seed|jitter|phase|clock/i.test(k)) { const y = x && typeof x === 'object' && 'value' in x ? x.value : x; if (typeof y === 'number') out[`${path}.${k}`] = y } if (x && typeof x === 'object' && !(x instanceof Node) && !Array.isArray(x) && !ArrayBuffer.isView(x) && !/parent|scene|children/.test(k)) walk(x, `${path}.${k}`, d + 1) } }
    walk(v, 'v', 0); return out })
}
