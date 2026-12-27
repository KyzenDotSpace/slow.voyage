export default async function peek(page: any) {
  return await page.evaluate(async () => { const v = (window as any).voyage; const gl = v.renderer.getContext(); const p = v.ultra ?? v.cinema
    const out: any = {}
    const look = (name: string, t: any) => { try { const T = t.texture?.type; const b = T === 1015 || T === 1016 ? new Float32Array(4) : new Uint8Array(4); const half = T === 1016 ? new Uint16Array(4) : b; v.renderer.readRenderTargetPixels(t, Math.floor(t.width / 2), Math.floor(t.height / 3), 1, 1, half); out[name] = [t.width, t.height, T, ...half] } catch (e) { out[name] = String(e).slice(0, 80) } }
    v.drawScene()
    for (const [k, t] of Object.entries<any>(p)) { if (t?.isWebGLRenderTarget) look(k, t); else if (t && typeof t === 'object' && !Array.isArray(t)) for (const [j, u] of Object.entries<any>(t)) if (u?.isWebGLRenderTarget) look(`${k}.${j}`, u) }
    return out })
}
