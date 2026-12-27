exec(open('/tmp/step2.py').read().split("sub('src")[0])
open('src/game/slight-tilt.ts','w').write("""export const tiltShader = `vec3 tiltedNormal(vec3 across, vec3 down, vec3 facing, vec2 rise, float side) {
  vec3 right = normalize(across);
  vec3 up = normalize(down);
  vec3 one = cross(up, facing);
  vec3 two = cross(facing, right);
  float seen = dot(right, one) * side;
  return normalize(abs(seen) * facing - sign(seen) * (rise.x * one + rise.y * two));
}`

export function tiltedWhere(rise: string, least: number) {
  return `vec3 tiltAcross = dFdx(-vViewPosition);
vec3 tiltDown = dFdy(-vViewPosition);
if (abs(${rise}.x) + abs(${rise}.y) > ${least.toFixed(4)}) normal = tiltedNormal(tiltAcross, tiltDown, normal, ${rise}, faceDirection);`
}
""")
sub('src/game/road-surface.ts',[
("if (abs(roadTilt.x) + abs(roadTilt.y) > ${roadTiltLeast.toFixed(4)}) normal = perturbNormalArb(-vViewPosition, normal, roadTilt, faceDirection);`,","${tiltedWhere('roadTilt', roadTiltLeast)}`,"),
("varying float roadBroad;`","varying vec2 roadBroad;`"),
("roadBroad = fieldBroadAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7));\n","roadBroad = vec2(fieldBroadAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7)), fieldCoarseAt(roadPosition * 25.0, vec2(0.0, 25.0)));\n"),
("float roadPatchy = roadBroad + ","float roadPatchy = roadBroad.x + "),
("float roadVariation = fieldVariationAt(roadPosition * 25.0, vec2(0.0, 25.0));","float roadVariation = roadBroad.y + fieldMiddleAt(roadPosition * 25.0, vec2(0.0, 25.0)) + fieldFineAt(roadPosition * 25.0, vec2(0.0, 25.0));"),
("${software ? '' : `${cells}${ripples}`}`,","${tiltShader}\n${software ? '' : `${cells}${ripples}`}`,"),
])
s=open('src/game/road-surface.ts').read()
import re
i=[m.start() for m in re.finditer(r"^import .* from '\./s[a-z-]*'$",s,re.M)]
s=s[:i[-1]]+"import { tiltedWhere, tiltShader } from './slight-tilt'\n"+s[i[-1]:]
open('src/game/road-surface.ts','w').write(s)
