import re
def ed(p,*rs):
    t=open(p).read()
    for a,b in rs:
        assert t.count(a)==1,(p,t.count(a),a[:80]); t=t.replace(a,b)
    open(p,'w').write(t)
def hunks(p): return re.findall(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',open(p).read(),flags=re.S)
g='src/game/ground.ts'
t=open(g).read()
a=t.index('const cragLineEdge'); b=t.index('const wideVaryings'); t=t[:a]+t[b:]
open(g,'w').write(t)
ed(g,("  drawn: 1.6,\n  widest: 3,\n",""),("  grainFrom: 1.6,\n",""),
 ("${this.crags ? cragStreaks.start : ''}",""),
 ("  ${this.crags ? cragStreaks.line : cragDashes.line}\n","  cragLine = smoothstep(${farCrag.line[0].toFixed(2)}, ${farCrag.line[1].toFixed(2)}, 1.0 - abs(cragRun - 0.5) * 3.2 + (cragGrain - 0.5) * 0.7);\n"),
 ("    ${this.crags ? cragStreaks.snow : cragDashes.snow}\n","""    float cragFlat = 1.0 - smoothstep(0.3, 0.7, fieldSlope + (0.5 - mix(cragRun, cragGrain, 0.5)) * ${farCrag.tear.toFixed(2)});
    float cragStreak = cragLine * smoothstep(0.42, 0.58, cragBroad);
    farSnow = mix(farSnow, smoothstep(0.35, 0.65, max(cragFlat, cragStreak) + (cragGrain - 0.5) * 0.6), cragFar);
"""),
 ("  get crags() {\n    return this.fieldUniforms.fieldCrag.value > 0\n  }\n",""))
def res(p,modes):
    t=open(p).read(); i=iter(modes)
    def f(m):
        k=next(i); return k(m[1],m[2]) if callable(k) else k
    t=re.sub(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',f,t,flags=re.S); assert not list(i); open(p,'w').write(t)
o=lambda a,b:a
both=lambda a,b:a+b
res(g,[o])
res('src/game/grass.ts',[lambda a,b:a.replace('varying vec4 grassTuft','centroid varying vec4 grassTuft').replace('varying float grassHeight','centroid varying float grassHeight'),
 lambda a,b:b.split('export const grassFragmentHead')[0].rstrip().removesuffix('`')+"\n${grassTuftColor}`\n\nexport const grassFragmentHead = `centroid varying float grassKeep;\ncentroid varying vec4 grassTuft;\nvarying vec3 fieldGrassNormal;\ncentroid varying float grassHeight;\nvarying float grassBlur;\n"])
mid=lambda a,b:a+"  }\n"+b.replace("        .replace('#include <opaque_fragment>', grassLighting)\n","        .replace('#include <opaque_fragment>', grassLighting)\n      lightGrass(shader)\n")
res('src/game/terrain.ts',[lambda a,b:b,mid,lambda a,b:"    this.roamingMaterial.color.copy(this.bladeMaterial.color)\n"+a])
res('src/game/grass.test.ts',[both,both,lambda a,b:a.replace('grassVertexBody(40, 60)','grassVertexBody')+"})\n\n"+b])
res('src/game/ground-reads.test.ts',[o,o])
res('src/game/roaming-meadow.test.ts',[lambda a,b:a+"})\n\n"+b])
ed('src/game/terrain.ts',("    const { crags } = this.grassMaterial\n",""),("import { restate } from './lod-fade'\n",""),
 ("  groundSpecimens() {\n    return [{ material: this.grassMaterial }, ...withFades([{ material: this.openMaterial }])]\n  }\n",""),
 ("    if (crags === this.grassMaterial.crags) return []\n    restate(this.grassMaterial)\n    restate(this.openMaterial)\n    return this.groundSpecimens()\n",""))
ed('src/game/engine.ts',("import { Crash, resetPlan","import { applyCoveredColours } from './covered-colour'\nimport { Crash, resetPlan"),
 ("import { farMurk, farThin, farVeil } from './ground'","import { farMurk, farThin, farVeil, nearestSight } from './ground'"),
 ("new THREE.PerspectiveCamera(68, 1, 0.1, 3600)","new THREE.PerspectiveCamera(68, 1, nearestSight, 3600)"),
 ("    keepBumpsFinite()\n","    keepBumpsFinite()\n    applyCoveredColours()\n"))
