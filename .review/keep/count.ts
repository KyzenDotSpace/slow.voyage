import type { Page } from 'playwright-core'
import { counted } from './instrument'
export const groundSections: [string, RegExp][] = [
  ['cut', /^float cutFace/], ['tint', /^float dryBlend/], ['folds', /^bool fieldFolded/], ['worn', /^float fieldWorn/],
  ['rock', /^vec3 rockAxes/], ['verge', /^if \( fieldRoadDistance|^float gravelAlong/], ['snow', /^if \( fieldSnowy|^float farFace/], ['grove', /^float groveFloor/], ['sward', /^float fieldSwardFar/],
  ['normal', /^float roughnessFactor/], ['lamps', /^PhysicalMaterial material/], ['sun', /^DirectionalLight directionalLight/], ['sky', /^vec3 iblIrradiance/], ['end', /^vec3 totalDiffuse/],
]
export const roadSections: [string, RegExp][] = [
  ['state', /^roadOpen =/], ['patch', /^float roadPatchCarry/], ['joints', /^float roadSectionCarry/], ['tracks', /^float roadPatchy/], ['seal', /^float roadMidJoint/],
  ['crack', /^float roadRepair/], ['grit', /^float roadHole/], ['edge', /^float roadCrumble/], ['wet', /^float roadPuddleAt/], ['rough', /^float roughnessFactor/],
  ['lamps', /^PhysicalMaterial material/], ['sun', /^DirectionalLight directionalLight/], ['sky', /^vec3 iblIrradiance/], ['end', /^vec3 totalDiffuse/],
]

export default async function count(page: Page, args: { width: number; landscape: string; camera: string; km: string; log?: boolean; save?: string; ranks?: Record<string, number>; kind?: string; slice?: number }) {
  await page.evaluate((ranks) => { const t = (window as any).voyage.terrain; const w = window as any; w.wasRanks ??= {}; for (const n of ['roadMaterial', 'edgeMaterial', 'grassMaterial', 'openMaterial']) { w.wasRanks[n] ??= t[n].userData.drawRank; t[n].userData.drawRank = ranks[n] ?? w.wasRanks[n] } }, args.ranks ?? {})
  const from = await page.evaluate(() => {
    const { voyage } = window as any
    const gl = voyage.renderer.getContext()
    const found = new Set<string>()
    for (const entry of voyage.renderer.info.programs) for (const s of gl.getAttachedShaders(entry.program)) if (gl.getShaderParameter(s, 0x8b4f) === 0x8b30) { const t = gl.getShaderSource(s); if (/fieldWideNear|roadConditionMap/.test(t)) found.add(t) }
    return [...found]
  })
  const scale = args.width / 2937
  const kindOf = (fragment: string) => /roadConditionMap/.test(fragment) ? 'road' : !/fieldWideFace/.test(fragment) ? 'far' : /define FIELD_OPEN/.test(fragment) ? (/uniform float lodFade/.test(fragment) ? 'open fading' : 'open') : 'corridor'
  if (args.kind) from.splice(0, from.length, ...from.filter((f) => kindOf(f) === args.kind))
  const made = from.map((fragment) => {
    const road = /roadConditionMap/.test(fragment)
    const r = counted(fragment, road ? roadSections : groundSections, args.slice ?? -1)
    const text = r.text.replace(/\bd(Fdx|Fdy)\(/g, `${scale.toFixed(5)} * d$1(`).replace(/\bfwidth\(/g, `${scale.toFixed(5)} * fwidth(`)
    return { text, sections: r.sections, kind: road ? 'road' : !/fieldWideFace/.test(fragment) ? 'far' : /define FIELD_OPEN/.test(fragment) ? (/uniform float lodFade/.test(fragment) ? 'open fading' : 'open') : 'corridor' }
  })
  const result = await page.evaluate(async ({ made, from }) => {
      const w = window as any
      const { voyage } = w
      const gl = voyage.renderer.getContext() as any
      const P = WebGL2RenderingContext.prototype as any
      const size = [gl.drawingBufferWidth, gl.drawingBufferHeight]
      const twins = new Map<any, any>()
      const list = voyage.renderer.info.programs
      for (const entry of list) {
        const program = entry.program
        const shaders = gl.getAttachedShaders(program) as any[]
        const f = shaders.find((s) => gl.getShaderParameter(s, 0x8b4f) === 0x8b30), v = shaders.find((s) => gl.getShaderParameter(s, 0x8b4f) === 0x8b31)
        const text = gl.getShaderSource(f) as string
        const at = from.indexOf(text)
        if (at < 0) continue
        const own_ = made[at]
        const fs = gl.createShader(0x8b30); gl.shaderSource(fs, own_.text); gl.compileShader(fs)
        if (!gl.getShaderParameter(fs, 0x8b81)) throw new Error(gl.getShaderInfoLog(fs) + own_.text.slice(0, 300))
        const t = gl.createProgram(); gl.attachShader(t, v); gl.attachShader(t, fs)
        for (let i = 0; i < gl.getProgramParameter(program, 0x8b89); i++) { const a = gl.getActiveAttrib(program, i); if (!a.name.startsWith('gl_')) gl.bindAttribLocation(t, gl.getAttribLocation(program, a.name), a.name) }
        gl.linkProgram(t)
        if (!gl.getProgramParameter(t, 0x8b82)) throw new Error(gl.getProgramInfoLog(t))
        const uniforms: any[] = []
        for (let i = 0; i < gl.getProgramParameter(t, 0x8b86); i++) {
          const u = gl.getActiveUniform(t, i); const base = u.name.replace(/\[0\]$/, '')
          for (let j = 0; j < u.size; j++) { const n = u.size > 1 || u.name.endsWith('[0]') ? `${base}[${j}]` : u.name; uniforms.push([u.type, gl.getUniformLocation(program, n), gl.getUniformLocation(t, n)]) }
        }
        twins.set(program, { t, uniforms, ...own_ })
      }
      gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); const fb = gl.getExtension('EXT_float_blend')
      const own = gl.createFramebuffer()
      const tex: any[] = []
      const [W, H] = size
      const oldTex = gl.getParameter(0x8069), oldRb = gl.getParameter(0x8ca7), oldD = gl.getParameter(0x8ca6), oldR = gl.getParameter(0x8caa), oldA = gl.getParameter(0x84e0)
      gl.bindFramebuffer(0x8d40, own)
      for (let i = 0; i < 8; i++) { const t = gl.createTexture(); gl.bindTexture(0x0de1, t); gl.texStorage2D(0x0de1, 1, 0x8814, W, H); gl.framebufferTexture2D(0x8d40, 0x8ce0 + i, 0x0de1, t, 0); tex.push(t) }
      const zero = new Float32Array(4)
      gl.drawBuffers([0, 1, 2, 3, 4, 5, 6, 7].map((i) => 0x8ce0 + i))
      const depth = gl.createRenderbuffer(); gl.bindRenderbuffer(0x8d41, depth)
      let depthFormat = 0
      gl.bindTexture(0x0de1, oldTex); gl.bindRenderbuffer(0x8d41, oldRb); gl.bindFramebuffer(0x8ca9, oldD); gl.bindFramebuffer(0x8ca8, oldR); gl.activeTexture(oldA)
      const rows: any = {}
      let on = false
      const setUniform = (type: number, to: any, value: any) => {
        if (value === null || to === null) return
        switch (type) {
          case 0x1406: gl.uniform1f(to, value); break
          case 0x8b50: gl.uniform2fv(to, value); break
          case 0x8b51: gl.uniform3fv(to, value); break
          case 0x8b52: gl.uniform4fv(to, value); break
          case 0x8b5a: gl.uniformMatrix2fv(to, false, value); break
          case 0x8b5b: gl.uniformMatrix3fv(to, false, value); break
          case 0x8b5c: gl.uniformMatrix4fv(to, false, value); break
          case 0x8b53: gl.uniform2iv(to, value); break
          case 0x8b54: gl.uniform3iv(to, value); break
          case 0x8b55: gl.uniform4iv(to, value); break
          default: gl.uniform1i(to, Number(value))
        }
      }
      const log: any[] = []
      const read = new Float32Array(W * H * 4)
      const around = (draw: () => void, count: number) => {
        const program = gl.getParameter(0x8b8d); const twin = twins.get(program)
        const frame = gl.getParameter(0x8ca6)
        const view = gl.getParameter(0x0ba2)
        if (!on || !twin || !frame || view[2] !== W || view[3] !== H) return
        const colour = gl.getFramebufferAttachmentParameter(0x8d40, 0x8ce0, 0x8cd0)
        void colour
        if (!depthFormat) {
          const kind = gl.getFramebufferAttachmentParameter(0x8d40, 0x8d00, 0x8cd0)
          const name = gl.getFramebufferAttachmentParameter(0x8d40, 0x8d00, 0x8cd1)
          if (kind === 0x8d41) { const was = gl.getParameter(0x8ca7); gl.bindRenderbuffer(0x8d41, name); depthFormat = gl.getRenderbufferParameter(0x8d41, 0x8d44); gl.bindRenderbuffer(0x8d41, was) } else depthFormat = 0x81a6
          const was = gl.getParameter(0x8ca7); gl.bindRenderbuffer(0x8d41, depth); gl.renderbufferStorage(0x8d41, depthFormat, W, H); gl.bindRenderbuffer(0x8d41, was)
          gl.bindFramebuffer(0x8ca9, own); gl.framebufferRenderbuffer(0x8ca9, depthFormat === 0x88f0 || depthFormat === 0x8cad ? 0x821a : 0x8d00, 0x8d41, depth)
        }
        gl.bindFramebuffer(0x8ca8, frame); gl.bindFramebuffer(0x8ca9, own)
        const scissor = gl.isEnabled(0x0c11)
        gl.disable(0x0c11); gl.colorMask(true, true, true, true)
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, 0x100, 0x2600)
        gl.bindFramebuffer(0x8d40, own)
        for (let i = 0; i < 8; i++) gl.clearBufferfv(0x1800, i, zero)
        const values = twin.uniforms.map(([type, from]: any) => [type, from ? gl.getUniform(program, from) : null])
        gl.useProgram(twin.t)
        twin.uniforms.forEach(([type, , to]: any, i: number) => setUniform(type, to, values[i][1]))
        const blend = gl.isEnabled(0x0be2), mask = gl.getParameter(0x0b72), off = gl.isEnabled(0x8037)
        void off
        gl.disable(0x0be2); gl.depthMask(false)
        draw()
        const e = gl.getError(); if (e) throw new Error(`gl ${e}`)
        const sum = Array.from({ length: 16 }, () => [0, 0])
        for (let i = 0; i < 8; i++) {
          gl.readBuffer(0x8ce0 + i); gl.readPixels(0, 0, W, H, 0x1908, 0x1406, read)
          for (let p = 0; p < read.length; p += 4) { sum[i * 2]![0]! += read[p]!; sum[i * 2]![1]! += read[p + 1]!; sum[i * 2 + 1]![0]! += read[p + 2]!; sum[i * 2 + 1]![1]! += read[p + 3]! }
        }
        const row = (rows[twin.kind] ??= { drawn: 0, seen: 0, work: 0, reads: 0, parts: {}, vertices: 0, draws: 0 })
        row.draws++; row.vertices += count
        const shaded = Math.round(sum[15]![0]!)
        log.push([twin.kind, count / 3, shaded, Math.round(sum[1]![0]! / (shaded || 1)), depthFormat, gl.getParameter(0x0b74), gl.isEnabled(0x0b71)])
        // count sits in slot 15 beside at most 15 sections (0..14)
        row.drawn += shaded
        twin.sections.forEach((name: string, i: number) => { const part = (row.parts[name] ??= [0, 0]); part[0] += sum[i]![0]!; part[1] += sum[i]![1]!; row.work += sum[i]![0]!; row.reads += sum[i]![1]! })
        if (scissor) gl.enable(0x0c11); gl.useProgram(program); if (blend) gl.enable(0x0be2); gl.depthMask(mask); gl.bindFramebuffer(0x8d40, frame)
      }
      for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
        const base = P[name]
        gl[name] = function (...a: any[]) { if (on) around(() => base.apply(gl, a), (name.startsWith('drawElements') ? a[1] : a[2])); return base.apply(gl, a) }
      }
      const multi = gl.getExtension('WEBGL_multi_draw')
      if (multi) { const base = multi.multiDrawElementsWEBGL; multi.multiDrawElementsWEBGL = function (...a: any[]) { if (on) { let n = 0; for (let i = 0; i < a[6]; i++) n += a[1][i + a[2]]; around(() => base.apply(multi, a), n) } return base.apply(multi, a) } }
      on = true
      voyage.drawScene()
      on = false
      const total = W * H
      return { rows, total, programs: list.length, twins: [...twins.values()].map((t) => t.kind), depthFormat, log }
  }, { made, from })
  if (args.slice !== undefined) return (Object.values(result.rows) as any[]).map((r) => ({ drawn: r.drawn, parts: r.parts, sections: made[0]!.sections }))
  const total = (result as any).total
  const lines = [`== ${args.landscape} ${args.camera} km ${args.km} programs ${result.programs} twins ${result.twins.join(' ')}`]
  let all = 0
  for (const [kind, r] of Object.entries<any>(result.rows)) {
    all += (r.work + 16 * r.reads) / total
    lines.push(`${kind}: ${((r.drawn / total) * 100).toFixed(1)}% of the picture, ${r.draws} draws ${(r.vertices / 3000).toFixed(0)}k tris, per px work ${(r.work / r.drawn).toFixed(0)} reads ${(r.reads / r.drawn).toFixed(1)}, weighted ${((r.work + 16 * r.reads) / r.drawn).toFixed(0)}, frame ${((r.work + 16 * r.reads) / total).toFixed(0)}/px`)
    lines.push('   ' + Object.entries<any>(r.parts).map(([n, [w, k]]) => `${n} ${(w / r.drawn).toFixed(0)}+${(k / r.drawn).toFixed(1)}`).join(', '))
  }
  lines.push(`all ${all.toFixed(0)}/px`)
  if (args.log) for (const l of (result as any).log) lines.push(l.join(' '))
  if (args.save) await Bun.write(args.save, JSON.stringify(result))
  return lines.join('\n')
}
