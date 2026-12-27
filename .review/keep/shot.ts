import type { Page } from 'playwright-core'
export default async function shot(page: Page, args: { save: string }) {
  const data = await page.evaluate(() => { const v = (window as any).voyage; v.drawScene(); return v.renderer.domElement.toDataURL('image/png') as string })
  await Bun.write(args.save, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
  return args.save
}
