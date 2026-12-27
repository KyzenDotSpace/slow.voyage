export default async function pixels(page: any, args: any) {
  return await page.evaluate((ranks: any) => {
    const w = window as any; const { voyage } = w; const t = voyage.terrain
    w.wasRanks ??= {}
    for (const n of ['roadMaterial', 'edgeMaterial', 'grassMaterial', 'openMaterial']) { w.wasRanks[n] ??= t[n].userData.drawRank; t[n].userData.drawRank = ranks[n] ?? w.wasRanks[n] }
    const gl = voyage.renderer.getContext() as any, P = WebGL2RenderingContext.prototype as any
    gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_float_blend')
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight
    const oldTex = gl.getParameter(0x8069), oldRb = gl.getParameter(0x8ca7), oldD = gl.getParameter(0x8ca6), oldR = gl.getParameter(0x8caa)
    const own = gl.createFramebuffer(), tex = gl.createTexture(), depth = gl.createRenderbuffer()
    gl.bindTexture(0x0de1, tex); gl.texStorage2D(0x0de1, 1, 0x8814, W, H)
    gl.bindFramebuffer(0x8d40, own); gl.framebufferTexture2D(0x8d40, 0x8ce0, 0x0de1, tex, 0)
    gl.bindTexture(0x0de1, oldTex); gl.bindRenderbuffer(0x8d41, oldRb); gl.bindFramebuffer(0x8ca9, oldD); gl.bindFramebuffer(0x8ca8, oldR)
    const twins = (w.pixelTwins2 ??= new Map()); let ready = false; const rows: any = {}; const read = new Float32Array(W * H * 4); let current: any = null
    const set: any = { 0x1406: '1f', 0x8b50: '2fv', 0x8b51: '3fv', 0x8b52: '4fv', 0x8b53: '2iv', 0x8b54: '3iv', 0x8b55: '4iv', 0x8b5a: 'M2', 0x8b5b: 'M3', 0x8b5c: 'M4' }
    const twinOf = (program: any) => {
      if (twins.has(program)) return twins.get(program)
      const shaders = gl.getAttachedShaders(program); const f = shaders.find((s: any) => gl.getShaderParameter(s, 0x8b4f) === 0x8b30), v = shaders.find((s: any) => gl.getShaderParameter(s, 0x8b4f) === 0x8b31)
      let text = gl.getShaderSource(f) as string
      text = text.replace(/layout\s*\([^)]*\)\s*out\s+(highp|mediump|lowp)?\s*(vec4|vec3|float)\s+(\w+)\s*;/g, 'highp $2 $3;').replace(/void\s+main\s*\(\s*\)/, 'void mainHeld()')
      text += '\nlayout(location = 0) out highp vec4 pixelOut;\nvoid main() { mainHeld(); pixelOut = vec4(1.0); }\n'
      const fs = gl.createShader(0x8b30); gl.shaderSource(fs, text); gl.compileShader(fs)
      if (!gl.getShaderParameter(fs, 0x8b81)) { twins.set(program, null); rows[`failed ${gl.getShaderInfoLog(fs)?.slice(0, 90)}`] = 1; return null }
      const n = gl.createProgram(); gl.attachShader(n, v); gl.attachShader(n, fs)
      for (let i = 0; i < gl.getProgramParameter(program, 0x8b89); i++) { const a = gl.getActiveAttrib(program, i); if (!a.name.startsWith('gl_')) gl.bindAttribLocation(n, gl.getAttribLocation(program, a.name), a.name) }
      gl.linkProgram(n); const uniforms: any[] = []
      for (let i = 0; i < gl.getProgramParameter(n, 0x8b86); i++) { const u = gl.getActiveUniform(n, i), base = u.name.replace(/\[0\]$/, ''); for (let j = 0; j < u.size; j++) { const name = u.size > 1 || u.name.endsWith('[0]') ? `${base}[${j}]` : u.name; uniforms.push([u.type, gl.getUniformLocation(program, name), gl.getUniformLocation(n, name)]) } }
      const made = { n, uniforms }; twins.set(program, made); return made
    }
    let on = false
    const around = (draw: () => void, count: number) => {
      const program = gl.getParameter(0x8b8d), frame = gl.getParameter(0x8ca6), view = gl.getParameter(0x0ba2)
      if (!on || !frame || view[2] !== W || view[3] !== H || !gl.isEnabled(0x0b71)) return
      const was = gl.getParameter(0x8ca7)
      if (!ready) {
        const kind = gl.getFramebufferAttachmentParameter(0x8d40, 0x8d00, 0x8cd0), name = gl.getFramebufferAttachmentParameter(0x8d40, 0x8d00, 0x8cd1); let format = 0x81a6
        if (kind === 0x8d41) { gl.bindRenderbuffer(0x8d41, name); format = gl.getRenderbufferParameter(0x8d41, 0x8d44) }
        gl.bindRenderbuffer(0x8d41, depth); gl.renderbufferStorage(0x8d41, format, W, H); gl.bindRenderbuffer(0x8d41, was)
        gl.bindFramebuffer(0x8ca9, own); gl.framebufferRenderbuffer(0x8ca9, format === 0x88f0 || format === 0x8cad ? 0x821a : 0x8d00, 0x8d41, depth); gl.bindFramebuffer(0x8d40, frame); ready = true
      }
      const twin = twinOf(program); if (!twin) return
      gl.bindFramebuffer(0x8ca8, frame); gl.bindFramebuffer(0x8ca9, own)
      const scissor = gl.isEnabled(0x0c11), blend = gl.isEnabled(0x0be2), funcs = [0x80c9, 0x80c8, 0x80cb, 0x80ca].map((e) => gl.getParameter(e)), eq = [gl.getParameter(0x8009), gl.getParameter(0x883d)]
      gl.disable(0x0c11); gl.colorMask(true, true, true, true); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, 0x100, 0x2600); gl.bindFramebuffer(0x8d40, own); gl.clearBufferfv(0x1800, 0, new Float32Array(4))
      const values = twin.uniforms.map(([, from]: any) => (from ? gl.getUniform(program, from) : null)); gl.useProgram(twin.n)
      twin.uniforms.forEach(([type, , to]: any, i: number) => { const x = values[i]; if (x === null || !to) return; const k = set[type]; if (!k) gl.uniform1i(to, Number(x)); else if (k[0] === 'M') gl[`uniformMatrix${k[1]}fv`](to, false, x); else gl[`uniform${k}`](to, x) })
      gl.enable(0x0be2); gl.blendFunc(1, 1); gl.blendEquation(0x8006); draw()
      gl.readPixels(0, 0, W, H, 0x1908, 0x1406, read); let sum = 0; for (let p = 0; p < read.length; p += 4) sum += read[p]!
      const row = (rows[current ?? 'none'] ??= [0, 0, 0]); row[0] += (sum / (W * H)) * 100; row[1]++; row[2] += count / 3000
      if (!blend) gl.disable(0x0be2); gl.blendFuncSeparate(...(funcs as [any, any, any, any])); gl.blendEquationSeparate(eq[0], eq[1]); if (scissor) gl.enable(0x0c11); gl.useProgram(program); gl.bindFramebuffer(0x8d40, frame)
    }
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const base = P[name]; gl[name] = function (...a: any[]) { if (on) around(() => base.apply(gl, a), (name.startsWith('drawElements') ? a[1] : a[2]) * (name.endsWith('Instanced') ? a[a.length - 1] : 1)); return base.apply(gl, a) } }
    const multi = gl.getExtension('WEBGL_multi_draw'); if (multi) { const base = multi.multiDrawElementsWEBGL; multi.multiDrawElementsWEBGL = function (...a: any[]) { if (on) { let n = 0; for (let i = 0; i < a[6]; i++) n += a[1][i + a[2]]; around(() => base.apply(multi, a), n) } return base.apply(multi, a) } }
    const r = voyage.renderer, direct = r.renderBufferDirect
    r.renderBufferDirect = function (...a: any[]) { const m = a[3], o = a[4]; const rank = o.userData.drawRank ?? m.userData.drawRank ?? 'free'; current = `${rank} ${o.name || m.name || (o.isBatchedMesh ? 'batch' : o.isInstancedMesh ? 'instances' : 'mesh')} ${m.transparent ? 'clear' : ''}`; const out = direct.apply(this, a); current = null; return out }
    on = true; voyage.drawScene(); on = false; r.renderBufferDirect = direct
    return rows
  }, args.ranks ?? {}).then((rows: any) => Object.entries(rows).sort((a: any, b: any) => parseFloat(a[0]) - parseFloat(b[0])).map(([k, v]: any) => `${k}: ${Array.isArray(v) ? `${v[0].toFixed(2)}% ${v[1]} draws ${v[2].toFixed(0)}k` : v}`).join('\n'))
}
