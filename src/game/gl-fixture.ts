function answers(known: Record<string, unknown> = {}) {
  const blank: unknown = new Proxy(() => blank, {
    get: (_, name) => {
      if (typeof name === 'string' && name in known) return known[name]
      if (typeof name === 'string' && /^[A-Z][A-Z0-9_]+$/.test(name)) return name
      return name === Symbol.toPrimitive ? () => 0 : blank
    },
    set: () => true,
    apply: () => blank,
  })
  return blank
}

const limits: Record<string, unknown> = {
  VERSION: 'WebGL 2.0',
  SCISSOR_BOX: new Int32Array(4),
  VIEWPORT: new Int32Array(4),
}

export function glContext(watched: Record<string, unknown> = {}) {
  return answers({
    getContextAttributes: () => ({ alpha: true }),
    getParameter: (name: string) => limits[name] ?? 4096,
    getExtension: () => answers(),
    getSupportedExtensions: () => [],
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    createProgram: () => ({}),
    createShader: () => ({}),
    createTexture: () => ({}),
    createBuffer: () => ({}),
    createFramebuffer: () => ({}),
    createVertexArray: () => ({}),
    isContextLost: () => false,
    ...watched,
  }) as WebGL2RenderingContext
}

export function paper() {
  const idle = () => {}
  return {
    width: 0,
    height: 0,
    style: {},
    getContext: () => answers(),
    addEventListener: idle,
    removeEventListener: idle,
  }
}
