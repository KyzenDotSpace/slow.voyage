import sys,subprocess
which,root=sys.argv[1],sys.argv[2]
def ed(p,*rs):
    p=root+'/'+p; t=open(p).read()
    for a,b in rs:
        assert t.count(a)==1,(p,t.count(a),a[:80]); t=t.replace(a,b)
    open(p,'w').write(t)
K='/home/user/keep/'
def added(old,new,start,end):
    t=open(new).read(); i=t.index(start); j=t.index(end,i) if end else len(t); return t[i:j]
if which=='foliage':
    ed('src/game/foliage.ts',
    ("  holeWide: [0.72, 0.85],\n","  holeWide: [0.72, 0.85],\n  fray: 0.4,\n  leaf: 0.2,\n"),
    ("vec2 lobeUv = fract(vMapUv * vec2(2.0, 3.0)) * ${crownRag.lobes.toFixed(1)} + foliagePhase * 6.2832;\n",
"""float crownOuter = length(vec3(foliageUnit.x, max(foliageUnit.y, 0.0), foliageUnit.z));
vec2 crownHeart = vec2(0.5, foliageKind < 0.5 ? ${crownForms.broad[0].toFixed(2)} : ${crownForms.spreading[0].toFixed(2)});
vec2 crownRay = crownHeart + (fract(vMapUv * vec2(2.0, 3.0)) - crownHeart) * min(1.0, ${crownRag.edge[0].toFixed(2)} / max(crownOuter, 0.001));
vec2 lobeUv = crownRay * ${crownRag.lobes.toFixed(1)} + foliagePhase * 6.2832;
"""),
    ("foliageWide);\nfloat crownOuter = length(vec3(foliageUnit.x, max(foliageUnit.y, 0.0), foliageUnit.z));\n","foliageWide);\nfloat crownFray = (min(foliageLevel * ${(1 / crownRag.leaf).toFixed(1)}, 1.0) - 0.5) * ${crownRag.fray.toFixed(2)};\n"),
    ("toFixed(2)}, fract(vMapUv.y * 3.0));\nif (crownLobe < (","toFixed(2)}, crownRay.y);\nif (crownLobe + crownFray < ("))
    t=added(None,K+'foliage.test.ts',"test('the lobes at the rim of a crown","test('far stand stems fill")
    ed('src/game/foliage.test.ts',("  crownClusters,\n","  crownClusters,\n  crownForms,\n"),("import { landscapeIds, landscapeProfiles } from './landscapes'\n","import { landscapeIds, landscapeProfiles } from './landscapes'\nimport { shaderProbe } from './shader-probe'\n"),("test('far stand stems fill",t+"test('far stand stems fill"))
else:
    ed('src/game/road-surface.ts',("    trace: 0.1,\n","    trace: 0.1,\n    least: 0.01,\n"),
    ("gl_FragColor.a = 1.0 + clamp((roadGlance","float roadMirrored = clamp((roadGlance"),
    ("* roadProbeLive, 0.0, 1.0);\n","* roadProbeLive, 0.0, 1.0);\ngl_FragColor.a = 1.0 + roadMirrored * step(${fixed(wetLook.puddleImage.least, 2)}, roadMirrored);\n"))
    t=added(None,K+'road-surface.test.ts',"test('no strength of a wet reflection",None)
    p='src/game/road-surface.test.ts'
    ed(p,("import { fieldNoisePixels }","import { unshaded } from './cinema'\nimport { fieldNoisePixels }"))
    q=root+'/'+p; s=open(q).read()
    if "from './shader-probe'" not in s: s=s.replace("} from './road-surface'\n","} from './road-surface'\nimport { shaderProbe } from './shader-probe'\n",1)
    open(q,'w').write(s.rstrip('\n')+'\n\n'+t)
