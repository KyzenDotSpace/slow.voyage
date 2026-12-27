export const middleStep = {
  names: ['broad', 'spreading', 'bush', 'fern', 'conifer', 'slender'],
  from: [250, 300, 150, 150, 100, 100],
} as const

export function stepFrom(variant: number, winter = false): number | undefined {
  const shrub = variant === 2 || variant === 3
  return shrub && winter ? undefined : middleStep.from[variant]
}

export function takesStep(variant: number) {
  return variant !== 2 && variant !== 3
}
