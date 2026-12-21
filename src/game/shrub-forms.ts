export const shrubForms = [
  { share: 0.4, tall: 1, spread: [1.05, 1.5], shade: 1 },
  { share: 0.35, tall: 0.5, spread: [2, 3], shade: 0.86 },
  { share: 0.25, tall: 1.3, spread: [0.5, 0.75], shade: 1.12 },
] as const

export function shrubFormAt(a: number, b: number) {
  const wave = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453
  return shrubForm(wave - Math.floor(wave))
}

export function shrubForm(roll: number) {
  let reach = 0
  for (const form of shrubForms) {
    reach += form.share
    if (roll < reach) return form
  }
  return shrubForms[0]
}
