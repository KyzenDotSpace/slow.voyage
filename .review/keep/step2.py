def sub(p,pairs):
    s=open(p).read()
    for a,b in pairs:
        assert s.count(a)==1,(p,a[:80],s.count(a)); s=s.replace(a,b)
    open(p,'w').write(s)
sub('src/game/road-surface.ts',[
("varying float roadLevel;\\n${roadSlowVaryings}\\nuniform sampler2D fieldNoiseMap;","varying float roadLevel;\\n${roadSlowVaryings}\\nuniform sampler2D fieldNoiseMap;"),
("const roadSlowVaryings = `varying vec4 roadSlow;\nvarying vec4 roadSides;`","const roadSlowVaryings = `varying vec4 roadSlow;\nvarying vec4 roadSides;\nvarying float roadBroad;`"),
("const roadSlowVertex = `float slowAlong = -roadPosition.y;\n","const roadSlowVertex = `float slowAlong = -roadPosition.y;\nroadBroad = fieldBroadAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7));\n"),
("float roadPatchy = fieldVariationAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7));","float roadPatchy = roadBroad + fieldFineAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7));"),
("float roadMidJoint = roadLine(roadFrame.x + (roadPatchy - 0.5) * 0.12, 0.009) * roadAged * smoothstep(0.41,0.72,roadPatchy);",
"""float roadMidJoint = 0.0;
float roadMidOff = roadFrame.x + (roadPatchy - 0.5) * 0.12;
float roadMidWidth = fwidth(roadMidOff);
if (abs(roadMidOff) < max(0.009, roadMidWidth * 1.3)) roadMidJoint = roadLineOver(roadMidOff, 0.009, roadMidWidth) * roadAged * smoothstep(0.41,0.72,roadPatchy);"""),
("normal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(roadRelief), dFdy(roadRelief)), faceDirection);","""vec2 roadTilt = vec2(dFdx(roadRelief), dFdy(roadRelief));
if (abs(roadTilt.x) + abs(roadTilt.y) > ${roadTiltLeast.toFixed(4)}) normal = perturbNormalArb(-vViewPosition, normal, roadTilt, faceDirection);"""),
("float roadGlance = 0.05 + 0.95 * pow4(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0));","""bool roadDamp = roadPuddle > 0.0 || roadWetness > 0.0;
bool roadLit = false;
#if NUM_DIR_LIGHTS > 0
roadLit = directLight.color.r + directLight.color.g + directLight.color.b > 0.0;
#endif
float roadGlance = roadDamp || roadLit ? 0.05 + 0.95 * pow4(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0)) : 0.0;"""),
("if (roadSunLow > 0.0) {\nroadSunMirror = reflect(normalize(-vViewPosition), normal);\nvec3 roadMirrorFlat","if (roadSunLow > 0.0 && (roadDamp || roadLit)) {\nroadSunMirror = reflect(normalize(-vViewPosition), normal);\nif (roadDamp) {\nvec3 roadMirrorFlat"),
("roadSunLow * smoothstep(0.0, -0.8, roadSunward));\n","roadSunLow * smoothstep(0.0, -0.8, roadSunward));\n}\nif (roadLit) {\n"),
("gl_FragColor.rgb += directLight.color * roadDryGlow * ${fixed(drySheen.gain)};\n}","gl_FragColor.rgb += directLight.color * roadDryGlow * ${fixed(drySheen.gain)};\n}\n}"),
("if (roadPuddle > 0.0 || roadWetness > 0.0) {\ngl_FragColor.rgb +=","if (roadDamp) {\ngl_FragColor.rgb +="),
])
