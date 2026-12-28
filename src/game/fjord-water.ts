export const fjordSea = {
  sky: 0.1,
  probe: [1.4, 0.09, 0.06],
  glare: 0.05,
  body: [0.27, 0.66, 0.68],
  lanes: [14, 90],
  slick: 0.1,
  mirror: [0.72, 0.68],
} as const

const fixed = (value: number, digits = 2) => value.toFixed(digits)

function swapped(text: string, from: string, to: string) {
  if (text.split(from).length !== 2)
    throw new Error(`The fjord sea has no single place for: ${from}`)
  return text.replace(from, () => to)
}

export function fjordWater(text: string) {
  const { sky, probe, glare, body, lanes, slick, mirror } = fjordSea
  const changes: readonly (readonly [string, string])[] = [
    ['float raised = bounce.y + ', `float raised = bounce.y + ${fixed(sky)} + `],
    [
      'max(bounce.y + rough * 0.7, 0.02)',
      `max(bounce.y + rough * ${fixed(probe[0])} + ${fixed(probe[1])}, ${fixed(probe[2])})`,
    ],
    [
      'skyline = mix(skyline, skyColor, 0.18);',
      `skyline = mix(skyline, skyColor, ${fixed(glare)});`,
    ],
    ['* vec3(0.62, 0.80, 0.72) *', `* vec3(${body.map((part) => fixed(part)).join(', ')}) *`],
    [
      'smoothstep(4.0, 24.0, footprint)',
      `smoothstep(${fixed(lanes[0], 1)}, ${fixed(lanes[1], 1)}, footprint)`,
    ],
    ['gust = mix(0.16, 1.25,', `gust = mix(${fixed(slick)}, 1.25,`],
    ['fresnel * mix(1.0, 0.32,', `fresnel * mix(1.0, ${fixed(mirror[0])},`],
    ['mix(body, skyline, fresnel * ', `mix(body, skyline, fresnel * ${fixed(mirror[1])} * `],
  ]
  return changes.reduce((held, [from, to]) => swapped(held, from, to), text)
}
