exec(open('/tmp/step2.py').read().split("sub('src")[0])
s=open('src/game/ground.ts').read()
import re
print([l for l in s.split('\n') if 'perturbNormalArb' in l or 'vBumpMapUv' in l])
s=s.replace("vBumpMapUv","vMapUv"); open('src/game/ground.ts','w').write(s)
sub('src/game/ground.ts',[
("    shader.fragmentShader = plainLight(shader.fragmentShader, 'fieldPosition')\n","""    shader.fragmentShader = plainLight(
      shader.fragmentShader,
      this.open ? 'fieldPosition' : undefined,
    )
    if (!this.open) lightFromCorners(shader, 'fieldPosition')
"""),
("normal = perturbNormalArb(-vViewPosition, normal, bumpRise * bumpScale * bumpKept, faceDirection);","vec2 bumpTilt = bumpRise * bumpScale * bumpKept;\n  ${tiltedWhere('bumpTilt', groundTiltLeast)}"),
("const wideVariation = ","export const groundTiltLeast = 0.001\n\nconst wideVariation = "),
("import { type Landscape, landscapeProfiles, seasonLook } from './landscapes'","import { lightFromCorners } from './known-place'\nimport { type Landscape, landscapeProfiles, seasonLook } from './landscapes'"),
("import { slowClouds } from './slow-clouds'","import { tiltedWhere, tiltShader } from './slight-tilt'\nimport { slowClouds } from './slow-clouds'"),
("float farReliefAt(vec2 p,","${tiltShader}\nfloat farReliefAt(vec2 p,"),
])
