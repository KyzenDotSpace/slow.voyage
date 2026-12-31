export const shrubClumps = {
  grain: 11,
  core: 0.6,
  sway: 37,
  rim: [0.5, 1.05],
  notch: 0.9,
  solid: 0.3,
  fray: 0.4,
  leaf: 0.25,
  fade: [110, 220],
  leafed: 0.9,
  whole: { width: 2, lean: 0.2, mark: 0.25 },
  crease: { from: [-0.45, 0.35], shade: 0.45 },
  inside: { from: [0.35, 0.95], shade: 0.55 },
  below: { from: [-0.9, 0.3], shade: 0.75 },
  gain: 1.45,
  turn: 0.6,
} as const

const real = (value: number) => value.toFixed(3)

const shaded = ({ from, shade }: { from: readonly number[]; shade: number }, at: string) =>
  `mix(${real(shade)}, 1.0, smoothstep(${from.map(real).join(', ')}, ${at}))`

export const shrubWholeChunk = `if (crownScale.x < ${real(shrubClumps.whole.width)} && length(vec2(crownInstance[0].y / crownScale.x, crownInstance[2].y / crownScale.z)) > ${real(shrubClumps.whole.lean)}) foliageStand = max(foliageStand, ${real(shrubClumps.whole.mark)});`

export const shrubClumpChunk = `vec3 shrubTurn = vec3(0.0);
if (foliageStand < 0.5 && foliageKind > 1.5 && foliageKind < 3.5 && foliageFull > ${real(shrubClumps.leafed)}) {
vec3 shrubAt = foliageNormal * mat3(viewMatrix);
shrubAt.y /= foliageSquash + 1.0;
float shrubOuter = length(vec3(foliageUnit.x, max(foliageUnit.y, 0.0), foliageUnit.z));
vec3 shrubWave = shrubAt * (${real(shrubClumps.grain * shrubClumps.core)} / max(shrubOuter, ${real(shrubClumps.core)})) + vec3(foliagePhase, foliagePhase.x + foliagePhase.y) * ${real(shrubClumps.sway)};
vec3 shrubSin = sin(shrubWave);
vec3 shrubCos = cos(shrubWave);
float shrubClump = dot(shrubSin, shrubCos.yzx) * 0.5;
float shrubFar = smoothstep(${shrubClumps.fade.map(real).join(', ')}, foliageDistance);
float shrubCut = mix(smoothstep(${shrubClumps.rim.map(real).join(', ')}, shrubOuter) * ${real(shrubClumps.notch)} - ${real(shrubClumps.solid)}, -1.0, shrubFar);
if (foliageStand < ${real(shrubClumps.whole.mark / 2)} && shrubClump + min(sampledDiffuseColor.g * ${real(shrubClumps.fray / shrubClumps.leaf)}, ${real(shrubClumps.fray)}) < shrubCut) discard;
diffuseColor.rgb *= ${real(shrubClumps.gain)} * ${shaded(shrubClumps.crease, 'shrubClump')} * ${shaded(shrubClumps.inside, 'shrubOuter')} * ${shaded(shrubClumps.below, 'foliageUnit.y')};
shrubTurn = mat3(viewMatrix) * (shrubSin.zxy * shrubSin - shrubCos * shrubCos.yzx) * ${real(shrubClumps.turn)};
}`
