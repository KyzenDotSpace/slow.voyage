varying vec2 fieldPosition;
varying vec3 fieldNormal;
varying float fieldHeight;
varying float fieldBankHeight;
varying float fieldRoadDistance;
varying float fieldGroveCover;
varying float fieldSlope;
#ifdef FIELD_OPEN
varying float fieldCorridorOffset;
uniform vec2 corridorSpan;
#endif
uniform vec3 fieldDryGrass;
uniform float fieldDryness;
uniform float fieldPatchwork;
uniform float fieldPatchGrit;
uniform vec3 fieldMeadowShade;
uniform float fieldUndergrowth;
uniform vec3 fieldRock;
uniform vec3 fieldSoil;
uniform vec3 fieldGravel;
uniform vec3 fieldScrubTint;
uniform float fieldBreakup;
uniform float fieldSand;
uniform float fieldSheer;
uniform float fieldFrost;
uniform float fieldVeil;
uniform float fieldThin;
uniform float fieldMurk;
uniform float fieldNight;
uniform float fieldCrag;
uniform float fieldSnowLine;
uniform vec3 fieldThaw;
uniform float fieldFoam;
uniform sampler2D fieldRockMap;
uniform sampler2D fieldRockColorMap;
uniform float fieldRockLayers;

uniform sampler2D fieldNoiseMap;
uniform sampler2D fieldDetailMap;
uniform float fieldDetail;
uniform float fieldFarBump;

uniform float originSteps;
float originCarry(float perMetre) {
  return fract(-originSteps * fract(perMetre * 1024.0));
}
vec2 originCarry(vec2 perMetre) {
  return fract(-originSteps * fract(perMetre * 1024.0));
}
float originWhole(float perMetre, float carry) {
  return floor(-perMetre * originSteps * 1024.0 - carry + 0.5);
}
float originPhase(float radiansPerMetre) {
  return 6.2831853 * originCarry(radiansPerMetre / 6.2831853);
}

const mat2 fieldTurn = mat2(0.850651, 0.525731, -0.525731, 0.850651);
float fieldGrainAt(vec2 p, vec2 perMetre) {
  return texture2D(fieldNoiseMap, (fieldTurn * p + 0.5) / 128.0 + originCarry(fieldTurn * perMetre / 128.0)).r;
}
float fieldVariationAt(vec2 p, vec2 perMetre) {
  vec2 turned = fieldTurn * p;
  vec2 drift = fieldTurn * perMetre / 128.0;
  return texture2D(fieldNoiseMap, (turned * 0.007 + 0.5) / 128.0 + originCarry(drift * 0.007)).r * 0.6
    + texture2D(fieldNoiseMap, (turned * 0.037 + 0.5) / 128.0 + originCarry(drift * 0.037)).r * 0.28
    + texture2D(fieldNoiseMap, (turned * 0.17 + 0.5) / 128.0 + originCarry(drift * 0.17)).r * 0.12;
}

float fieldMeadowAt(vec2 p, vec2 perMetre) {
  return smoothstep(0.28, 0.68, fieldVariationAt(p * 0.35 + vec2(41.7, 93.2), perMetre * 0.35));
}

float sheerAt(vec2 q, vec2 perMetre) {
  return texture2D(fieldNoiseMap, q / 128.0 + originCarry(perMetre / 128.0)).r;
}
float sheerOn(vec3 point, vec2 scale, vec2 offset, float side) {
  float value = 0.0;
  if (side > 0.002) value += sheerAt(point.zy * scale + offset, vec2(scale.x, 0.0)) * side;
  if (side < 0.998) value += sheerAt(point.xy * scale + offset, vec2(0.0)) * (1.0 - side);
  return value;
}
uniform sampler2D fieldStoneMap;
float stoneAt(vec2 uv) {
  return clamp(texture2D(fieldStoneMap, uv).g * 2.000, 0.0, 1.0);
}
float fieldRockFar = 0.0;
vec3 rockMapAt(sampler2D surfaceMap, vec2 uv, vec2 perMetre) {
  vec3 surface = texture2D(surfaceMap, uv + originCarry(perMetre)).rgb;
  if (fieldRockLayers > 1.0) {
    if (fieldRockFar < 1.0) surface = mix(surface, texture2D(surfaceMap, uv * 2.13 + vec2(0.27, 0.69) + originCarry(perMetre * 2.13)).rgb, 0.35 * (1.0 - fieldRockFar));
    if (fieldRockFar > 0.0) surface = mix(surface, texture2D(surfaceMap, uv * 0.17 + vec2(0.61, 0.13) + originCarry(perMetre * 0.17)).rgb, 0.80 * fieldRockFar);
  }
  return surface;
}
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
void main() {
#include <map_fragment>
#ifdef FIELD_OPEN
if (abs(fieldCorridorOffset) < 23.0 && -fieldPosition.y > corridorSpan.x && -fieldPosition.y < corridorSpan.y) discard;
#endif
float fieldVariation = fieldVariationAt(fieldPosition, vec2(0.0, 1.0));
float dryBlend = smoothstep(0.35, 0.7, fieldVariation) * fieldDryness;
diffuseColor.rgb = mix(diffuseColor.rgb, fieldDryGrass * sampledDiffuseColor.rgb, dryBlend);
diffuseColor.rgb *= mix(vec3(1.0), fieldMeadowShade, fieldMeadowAt(fieldPosition, vec2(0.0, 1.0)));
diffuseColor.rgb *= 0.78 + fieldVariation * 0.4;
float fieldReach = length(vViewPosition);
float fieldClose = (1.0 - smoothstep(18.0, 80.0, fieldReach)) * fieldDetail;
float fieldFar = smoothstep(30.0, 90.0, fieldReach) * (1.0 - smoothstep(260.0, 520.0, fieldReach)) * fieldDetail;
#ifndef FIELD_PLAIN
float fieldGrain = 0.6129;
if (fieldClose > 0.0) {
  fieldGrain = texture2D(fieldDetailMap, fieldPosition * 0.42 + originCarry(vec2(0.0, 0.42))).g * 0.6 + texture2D(fieldDetailMap, fieldPosition * 0.11 + vec2(0.37, 0.61) + originCarry(vec2(0.0, 0.11))).g * 0.4;
  diffuseColor.rgb *= mix(1.0, 0.45 + fieldGrain * 1.1, fieldClose * 0.75);
}
if (fieldFar > 0.0) {
  diffuseColor.rgb *= mix(1.0, 0.62 + texture2D(fieldDetailMap, fieldPosition * 0.031 + vec2(0.13, 0.71) + originCarry(vec2(0.0, 0.031))).g * 0.76, fieldFar * 0.6);
}
#endif
float fieldDrift = fieldVariationAt(fieldPosition * 0.13 + vec2(17.3, 61.9), vec2(0.0, 0.13));
diffuseColor.rgb *= mix(vec3(0.84, 0.9, 0.8), vec3(1.12, 1.07, 0.94), fieldDrift);
diffuseColor.rgb *= 0.93 + fieldVariationAt(fieldPosition * 11.0 + vec2(3.1, 8.7), vec2(0.0, 11.0)) * 0.14;
float fieldLush = smoothstep(0.3, 0.7, fieldVariationAt(fieldPosition * 0.021 + vec2(140.2, 9.4), vec2(0.0, 0.021)));
diffuseColor.rgb *= mix(vec3(1.08, 0.98, 0.8), vec3(0.9, 1.0, 0.93), fieldLush);
float fieldAfar = smoothstep(140.0, 900.0, fieldReach);
float fieldHill = smoothstep(0.06, 0.34, fieldSlope) * 0.7 + smoothstep(25.0, 160.0, fieldHeight) * 0.3;
float fieldMacro = fieldVariationAt(fieldPosition * 0.36 + vec2(63.1, 27.7), vec2(0.0, 0.36));
diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.870, 0.930, 0.900), vec3(1.100, 1.050, 0.880), fieldMacro), 0.30 + fieldAfar * 0.45);
diffuseColor.rgb *= mix(vec3(1.0), vec3(1.060, 1.000, 0.840), fieldHill * 0.55 * (1.0 - fieldFrost) * (1.0 - fieldSand));
float fieldSward = 1.0 - fieldFrost;
float fieldScree = 0.0;
float sandRelief = 0.0;
#ifndef FIELD_PLAIN
float fieldPatch = 1.0 - fieldDrift;
float fieldClump = fieldGrainAt(fieldPosition * 0.011, vec2(0.0, 0.011)) * 0.6
  + fieldGrainAt(fieldPosition * 0.23 + vec2(31.0, 7.0), vec2(0.0, 0.23)) * 0.4;
float fieldHearth = fieldGrainAt(fieldPosition*0.052+vec2(17.0,63.0),vec2(0.0,0.052));
float fieldFold = fieldGrainAt(fieldPosition*0.47+fieldHearth*1.7,vec2(0.0,0.47));
float fieldRough = smoothstep(0.38,0.74,fieldHearth*0.51+fieldClump*0.24+fieldFold*0.25);
float middleGround=smoothstep(30.0,105.0,fieldReach)*(1.0-smoothstep(520.0,1100.0,fieldReach));
diffuseColor.rgb *= mix(vec3(1.0),mix(vec3(0.64,0.67,0.61),vec3(1.21,1.14,1.03),fieldRough),middleGround);
float fieldTuft = fieldVariation;
float fieldScrub = smoothstep(0.5, 0.6, fieldPatch * 0.5 + fieldClump * 0.4 + fieldTuft * 0.1);
diffuseColor.rgb *= mix(vec3(1.0), fieldScrubTint, fieldScrub * fieldBreakup);
float fieldStraw = smoothstep(0.52, 0.64, (1.0 - fieldPatch) * 0.45 + fieldClump * 0.4 + (1.0 - fieldTuft) * 0.15);
diffuseColor.rgb = mix(diffuseColor.rgb, fieldDryGrass * sampledDiffuseColor.rgb * 0.92, fieldStraw * (0.2 + fieldDryness * 0.5) * fieldBreakup);
float fieldAltitude = smoothstep(30.0, 150.0, fieldHeight + (fieldPatch - 0.5) * 60.0);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(fieldDryGrass, fieldSoil, 0.35) * sampledDiffuseColor.rgb * 0.85, fieldAltitude * 0.4 * fieldBreakup);
float fieldStep = fieldHeight * 5.5 + fieldClump * 7.0;
float fieldTerrace = smoothstep(0.55, 0.95, sin(fieldStep) * 0.5 + 0.5)
  * smoothstep(0.1, 0.22, fieldSlope) * (1.0 - smoothstep(0.45, 0.6, fieldSlope))
  * (1.0 - smoothstep(0.6, 1.6, fwidth(fieldStep))) * smoothstep(0.5, 0.64, fieldPatch);
diffuseColor.rgb *= 1.0 - fieldTerrace * 0.12 * fieldBreakup;
float fieldLoose = clamp((fieldClump * 0.6 + fieldPatch * 0.4 - 0.5) * 2.4 + 0.5, 0.0, 1.0);
fieldScree = smoothstep(0.0, 0.12, fieldSlope - mix(0.56, 0.2, fieldLoose)) * fieldBreakup;
#endif
float fieldWorn = fieldVariationAt(fieldPosition * 0.046 + vec2(71.3, 12.9), vec2(0.0, 0.046)) * 0.72
  + fieldVariationAt(fieldPosition * 0.83 + vec2(5.1, 33.7), vec2(0.0, 0.83)) * 0.28;
float fieldBare = smoothstep(0.6, 0.74, fieldWorn) * (1.0 - smoothstep(0.18, 0.42, fieldSlope)) * (1.0 - fieldLush * 0.6);
diffuseColor.rgb = mix(diffuseColor.rgb, fieldSoil * sampledDiffuseColor.rgb * 1.15, fieldBare * 0.72);
if (fieldPatchwork > 0.0) {
  vec2 fineTurned = fieldTurn * fieldPosition;
  vec2 fineDrift = fieldTurn * vec2(0.0, 1.0) / 128.0;
  float patchFine = fieldGrainAt(fieldPosition * 0.011, vec2(0.0, 0.011)) * 0.6
    + texture2D(fieldNoiseMap, (fineTurned * 0.17 + 0.5) / 128.0 + originCarry(fineDrift * 0.17)).r * 0.3046 + 0.0477;
  float patchMix = fieldMacro * 0.4 + fieldDrift * 0.2 + patchFine * 0.4;
  float patchDry = smoothstep(0.51, 0.64, patchMix) * (1.0 - fieldFrost);
  float patchLush = 1.0 - smoothstep(0.39, 0.48, patchMix);
  float patchEarth = smoothstep(0.60, 0.74, patchFine + (fieldWorn - 0.5) * 0.5) * (1.0 - smoothstep(0.25, 0.5, fieldSlope)) * (1.0 - fieldFrost);
  vec3 patchTone = mix(fieldDryGrass, fieldSoil, patchEarth) * sampledDiffuseColor.rgb * (0.78 + patchFine * 0.44);
  diffuseColor.rgb = mix(diffuseColor.rgb, patchTone, max(patchDry, patchEarth) * fieldPatchwork);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.740, 0.800, 0.760), patchLush * fieldPatchwork);
  fieldSward *= 1.0 - patchEarth * fieldPatchwork;
#ifndef FIELD_PLAIN
  if (fieldClose * fieldPatchGrit > 0.0) {
    float patchGrit = clamp(0.5 + (fieldGrain - 0.6129) * 2.50, 0.0, 1.0);
    float patchGritShare = fieldClose * fieldPatchwork * fieldPatchGrit;
    diffuseColor.rgb *= mix(1.0, 0.70 + patchGrit * 0.60, patchGritShare);
    sandRelief += patchGrit * patchGritShare * 0.60;
  }
#endif
}
#ifndef FIELD_PLAIN
if (fieldSand > 0.0) {
  float sandNear = 1.0 - smoothstep(14.0, 48.0, fieldReach);
  float sandPhase = dot(fieldPosition, vec2(0.8, 0.6)) * 44.0 + originPhase(0.6 * 44.0)
    + fieldVariationAt(fieldPosition * 9.0 + vec2(3.0, 77.0), vec2(0.0, 9.0)) * 6.0 + fieldClump * 9.0;
  float sandOpen = sandNear * (1.0 - fieldScrub) * (1.0 - smoothstep(0.2, 0.45, fieldSlope))
    * (1.0 - smoothstep(0.5, 1.8, fwidth(sandPhase))) * fieldSand;
  float sandCrest = sin(sandPhase) * 0.5 + 0.5;
  sandRelief = sandCrest * sandCrest * sandOpen;
  diffuseColor.rgb *= 1.0 - (1.0 - sandCrest) * sandOpen * 0.09;
  float sandLee = dot(normalize(fieldNormal.xz + vec2(1e-4)), vec2(0.8, 0.6)) * smoothstep(0.02, 0.2, fieldSlope);
  diffuseColor.rgb *= 1.0 + sandLee * 0.07 * fieldSand;
  float sandLitter = fieldScrub * (1.0 - smoothstep(60.0, 240.0, fieldReach)) * fieldSand;
  if (sandLitter > 0.0) diffuseColor.rgb *= mix(1.0, 0.55 + stoneAt(fieldPosition * 0.13 + originCarry(vec2(0.0, 0.13))) * 0.9, sandLitter * 0.85);
  float sandDrift = smoothstep(0.42, 0.68, fieldVariationAt(fieldPosition * 0.19 + vec2(91.0, 12.0), vec2(0.0, 0.19)));
  diffuseColor.rgb *= mix(vec3(0.93, 0.91, 0.88), vec3(1.07, 1.05, 1.0), sandDrift) * fieldSand + (1.0 - fieldSand);
}
if (fieldScree > 0.0) {
  float screeGrain = texture2D(fieldDetailMap, fieldPosition * 0.19 + vec2(0.71, 0.23) + originCarry(vec2(0.0, 0.19))).g;
  float screeStone = fieldGrainAt(fieldPosition * 2.9 + vec2(3.0, 41.0), vec2(0.0, 2.9));
  float screeRubble = fieldReach < 220.0 ? stoneAt(fieldPosition * 0.07 + originCarry(vec2(0.0, 0.07))) : 0.5;
  vec3 screeTone = mix(fieldSoil, fieldRock, smoothstep(0.35, 0.75, screeStone) * 0.6) * sampledDiffuseColor.rgb * (0.5 + screeGrain * 0.45 + screeRubble * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, screeTone, fieldScree * (0.45 + screeGrain * 0.5));
}
#endif
diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), diffuseColor.rgb, 0.87 - fieldHill * 0.12 - fieldAfar * 0.06);
fieldSward *= (1.0 - fieldBare * 0.72) * (1.0 - fieldScree) * (1.0 - fieldSand);
float rockBlend = smoothstep(0.15, 0.54, fieldSlope + (fieldDrift - 0.5)*0.18) * smoothstep(0.14, 0.56, fieldVariation);
rockBlend = max(rockBlend,smoothstep(0.37,0.69,fieldSlope));
float cutFace = smoothstep(0.06, 0.32, fieldSlope)
  * (1.0 - smoothstep(6.0, 13.0, fieldRoadDistance))
  * smoothstep(0.15, 1.8, fieldBankHeight);
float bankPatch = 0.0;
float grassPocket = 0.0;
if (cutFace > 0.0) {
  bankPatch = fieldVariationAt(fieldPosition * 2.4 + vec2(19.1, 3.7) + vec2(fieldHeight * 1.5), vec2(0.0, 2.4));
  grassPocket = (1.0 - smoothstep(0.3, 0.75, fieldSlope)) * smoothstep(0.25, 0.55, bankPatch);
  cutFace *= 1.0 - grassPocket * 0.88;
}
rockBlend = max(rockBlend, cutFace);
float sheerFace = 0.0;
float sheerFar = 0.0;
vec3 sheerGround = diffuseColor.rgb;
if (fieldSheer < 1.0) {
  float sheerDistant = smoothstep(120.0, 450.0, fieldReach);
  float sheerEdge = fieldSheer - 0.18 * sheerDistant;
  float sheerRag = fieldVariationAt(fieldPosition * 0.90 + vec2(fieldHeight * 0.7, 5.3), vec2(0.0, 0.90)) - 0.5;
  sheerFace = smoothstep(sheerEdge - 0.42, sheerEdge, fieldSlope + sheerRag * 0.36 * (1.0 - sheerDistant));
  sheerFar = sheerFace * sheerDistant;
}
rockBlend = max(rockBlend, sheerFace);
vec3 rockWeights = pow(abs(normalize(fieldNormal)), vec3(12.0));
rockWeights /= dot(rockWeights, vec3(1.0));
vec2 rockUvX = vec2(0.0);
vec2 rockUvY = vec2(0.0);
vec2 rockUvZ = vec2(0.0);
vec2 rockRateX = vec2(1.0 / 3.6, 0.0);
const vec2 rockRateY = vec2(0.0, 1.0 / 3.6);
const vec2 rockRateZ = vec2(0.0);
if (rockBlend > 0.0) {
  fieldRockFar = smoothstep(25.0, 140.0, fieldReach);
  float rockGrain = fieldVariationAt(fieldPosition * 80.0, vec2(0.0, 80.0));
  float rockWarp = (fieldVariationAt(fieldPosition * 4.0, vec2(0.0, 4.0)) - 0.5) * 0.2;
  rockUvX = vec2(fieldPosition.y, fieldHeight) / 3.6 + rockWarp;
  rockUvY = fieldPosition / 3.6 + rockWarp;
  rockUvZ = vec2(fieldPosition.x, fieldHeight) / 3.6 + rockWarp;
  vec3 sheerPoint = vec3(fieldPosition.x, fieldHeight, fieldPosition.y);
  if (fieldSheer < 1.0) {
    float sheerDip = fieldHeight * 0.17;
    float sheerFoldX = (sheerAt(sheerPoint.zy * 0.02 + vec2(91.0, 7.0), vec2(0.02, 0.0)) - 0.5) * 14.0 + sheerDip;
    float sheerFoldZ = (sheerAt(sheerPoint.xy * 0.02 + vec2(91.0, 7.0), vec2(0.0)) - 0.5) * 14.0 + sheerDip;
    rockUvX = vec2(fieldHeight, fieldPosition.y + sheerFoldX) / 3.6 + rockWarp;
    rockRateX = vec2(0.0, 1.0 / 3.6);
    rockUvZ = vec2(fieldHeight, fieldPosition.x + sheerFoldZ) / 3.6 + rockWarp;
  }
  vec3 rockAlbedo = vec3(0.2314, 0.1465, 0.0838);
  if (sheerFar < 0.999) {
    vec3 rockTexture = rockMapAt(fieldRockColorMap, rockUvX, rockRateX) * rockWeights.x
      + rockMapAt(fieldRockColorMap, rockUvY, rockRateY) * rockWeights.y
      + rockMapAt(fieldRockColorMap, rockUvZ, rockRateZ) * rockWeights.z;
    rockAlbedo = mix(rockTexture, rockAlbedo, sheerFar);
  }
  float earthBlend = cutFace * (1.0 - smoothstep(0.3, 0.75, fieldSlope)) * bankPatch;
  vec3 rockColor = mix(fieldRock, fieldSoil, earthBlend) * rockAlbedo / vec3(0.2314, 0.1465, 0.0838) * (0.8 + rockGrain * 0.2);
  float fault=fieldGrainAt(fieldPosition*0.036+vec2(fieldHeight*0.004,3.7),vec2(0.0,0.036));
  float bedding = fieldHeight * 0.26 + fieldPosition.x * 0.052 + fieldPosition.y * 0.036 + originPhase(0.036) + fieldVariation * 4.0 + rockGrain * 0.7 + fault*6.3;
  float shale = smoothstep(0.38,0.91,sin(bedding)+0.18*sin(bedding*3.0))*(1.0-smoothstep(0.35,1.55,fwidth(bedding)));
  rockColor *= mix(vec3(0.72,0.77,0.81), vec3(1.14,1.07,0.97),fieldDrift) * (0.78+mix(fault,0.5,sheerFace)*0.44-0.11*shale);
#ifndef FIELD_PLAIN
  float cleft = abs(fieldGrainAt(fieldPosition*vec2(0.063,0.048)+vec2(fieldHeight*0.008+fault,fieldHeight*0.003),vec2(0.0,0.048))-0.49);
  float rib = smoothstep(0.02,0.21,cleft + (fieldFold-0.5)*0.08);
  float faceWeight=fieldRockFar*smoothstep(0.08,0.48,fieldSlope)*(1.0-sheerFace);
  float spine=fieldGrainAt(fieldPosition*0.014+vec2(fieldHeight*0.006+fieldClump*0.36,fieldHeight*0.0017),vec2(0.0,0.014));
  float seam=abs(spine-0.48+(fault-0.5)*0.27);
  float fissure=1.0-smoothstep(0.018,0.14,seam);
  rockColor *= mix(1.0,(0.68+0.50*rib)*(1.16-0.44*fissure),faceWeight);
#endif
  float cutRock = cutFace * (1.0 - sheerFace) * (1.0 - earthBlend) * (1.0 - smoothstep(60.0, 90.0, fieldReach));
  if (cutRock > 0.0) {
    float cutMossNoise = fieldVariationAt(fieldPosition * 0.45 + vec2(11.0, 43.0), vec2(0.0, 0.45));
    float cutUp = smoothstep(0.50, 0.85, normalize(fieldNormal).y);
    float cutMossy = cutMossNoise * 0.7 + cutUp * 0.45;
    float cutGreen = smoothstep(0.02, 0.10, 1.0 - max(fieldRock.r * 0.8, fieldRock.b * 1.2) / max(fieldRock.g, 0.001));
    float cutBare = 1.0 - max(max(cutGreen, grassPocket), max(smoothstep(0.0, 0.40, earthBlend), smoothstep(0.55, 0.75, cutMossy)));
    float cutLift = fieldHeight + (fieldVariationAt(fieldPosition * 0.06 + vec2(7.0, 29.0), vec2(0.0, 0.06)) - 0.5) * 1.20 + fieldPosition.x * 0.050;
    float cutCourse = cutLift / 0.55;
    float cutIndex = floor(cutCourse);
    float cutInside = fract(cutCourse);
    float cutHash = fract(sin(cutIndex * 12.9898 + 4.1) * 43758.5453);
    float cutFade = 1.0 - smoothstep(0.25, 0.8, fwidth(cutCourse));
    float cutParting = 1.0 - smoothstep(0.0, 0.22, cutInside);
    float cutLip = smoothstep(1.0 - 0.18, 1.0, cutInside);
    vec2 cutAlong = vec2((fieldPosition.x + fieldPosition.y) * 0.55, cutIndex * 1.37 + cutHash * 5.0);
    float cutJointNoise = fieldVariationAt(cutAlong, vec2(0.55, 0.0));
    float cutJoint = (1.0 - smoothstep(0.0, 0.045, abs(cutJointNoise - 0.5))) * step(0.35, cutHash) * cutFade;
    vec3 cutTint = mix(vec3(0.8, 0.86, 0.95), vec3(1.3, 1.1, 0.86), cutHash * 0.6 + fieldDrift * 0.4) * (0.9 + cutHash * 0.2);
    vec3 cutShade = cutTint * (1.0 - 0.50 * cutParting) * (1.0 - 0.60 * cutJoint) * (1.0 + 0.32 * cutLip);
    rockColor *= mix(vec3(1.0), cutShade, cutRock * cutFade * cutBare);
    float cutMoss = smoothstep(0.55, 0.75, cutMossy + (cutParting + cutJoint) * cutBare * 0.2) * (1.0 - fieldFrost);
    rockColor = mix(rockColor, sheerGround * 0.85 / max(sampledDiffuseColor.rgb, vec3(0.05)), cutMoss * cutRock);
  }
  if (sheerFace > 0.0) {
    float sheerSide = rockWeights.x;
    float sheerFine = 1.0 - smoothstep(160.0, 420.0, fieldReach);
    float sheerSlab = sheerOn(sheerPoint, vec2(0.035), vec2(11.0, 5.0), sheerSide) * 0.55
      + sheerOn(sheerPoint, vec2(0.12), vec2(37.0, 61.0), sheerSide) * 0.3
      + (sheerFine > 0.0 ? mix(0.5, sheerOn(sheerPoint, vec2(0.45), vec2(83.0, 19.0), sheerSide), sheerFine) : 0.5) * 0.15;
    float sheerSeep = sheerFine > 0.0 ? sheerOn(sheerPoint, vec2(0.07, 0.006), vec2(57.0, 23.0), sheerSide) : 0.5;
    float sheerChannel = sheerOn(sheerPoint, vec2(0.0110, 0.0016), vec2(29.0, 47.0), sheerSide);
    float sheerGully = max(smoothstep(0.56, 0.78, sheerSeep) * sheerFine, smoothstep(0.5, 0.74, sheerChannel) * 0.85);
    float sheerStreak = sheerFine > 0.0 ? mix(0.5, sheerOn(sheerPoint, vec2(0.45, 0.035), vec2(13.0, 71.0), sheerSide), sheerFine) : 0.5;
    float sheerBroad = sheerOn(sheerPoint, vec2(0.0045), vec2(5.0, 33.0), sheerSide) * 0.6 + sheerOn(sheerPoint, vec2(0.0160), vec2(61.0, 2.0), sheerSide) * 0.4;
    rockColor *= mix(1.0, (0.7 + sheerSlab * 0.6) * (0.9 + sheerStreak * 0.2) * (1.0 - sheerGully * 0.40) * (0.70 + sheerBroad * 0.60), sheerFace);
    rockColor *= mix(vec3(1.0), vec3(0.9, 0.95, 1.04), sheerGully * sheerFar);
    float strataLift = fieldHeight + (fieldVariationAt(fieldPosition * 0.017 + vec2(41.0, 3.0), vec2(0.0, 0.017)) - 0.5) * 9.0 + fieldPosition.x * 0.060;
    float strataCourse = strataLift / 1.70 + (fieldVariationAt(vec2(strataLift * 0.045, 13.0), vec2(0.0)) - 0.5) * 3.0;
    float strataPackage = fract(sin(floor(strataLift / 6.5 + 0.3) * 31.7) * 43758.5453);
    float strataIndex = floor(strataCourse);
    float strataHash = fract(sin(strataIndex * 12.9898 + 4.1) * 43758.5453);
    float strataHashNext = fract(sin(strataIndex * 78.233 + 1.7) * 43758.5453);
    float strataInside = fract(strataCourse);
    float strataParting = (1.0 - smoothstep(0.0, 0.08 + strataHashNext * 0.1, min(strataInside, 1.0 - strataInside))) * (0.3 + 0.7 * step(0.6, strataHashNext));
    float strataFade = 1.0 - smoothstep(0.2, 0.7, fwidth(strataCourse));
    vec3 strataTint = mix(vec3(0.8, 0.86, 0.95), vec3(1.3, 1.1, 0.86), mix(strataHash, strataPackage, 0.65)) * (0.86 + mix(strataHashNext, strataPackage, 0.5) * 0.28);
    rockColor *= mix(vec3(1.0), strataTint * (1.0 - 0.24 * strataParting), sheerFace * strataFade);
    float sheerTuft = sheerOn(sheerPoint, vec2(0.09), vec2(71.0, 5.0), sheerSide) * 0.7 + (sheerFine > 0.0 ? mix(0.5, sheerOn(sheerPoint, vec2(0.4), vec2(3.0, 41.0), sheerSide), sheerFine) : 0.5) * 0.3;
    float sheerGreen = smoothstep(0.52, 0.64, sheerTuft + sheerGully * 0.25) * mix(0.50, 1.0, 1.0 - smoothstep(0.86, 1.0, fieldSlope))
      * (1.0 - smoothstep(160.0, 240.0, fieldHeight));
    rockColor = mix(rockColor, sheerGround * 0.80 / max(sampledDiffuseColor.rgb, vec3(0.05)), sheerGreen * (1.0 - fieldFrost));
    if (sheerFar > 0.0) {
      float sheerHue = fieldVariationAt(fieldPosition * 0.004 + vec2(27.0, fieldHeight * 0.003), vec2(0.0, 0.004));
      rockColor *= mix(vec3(1.0), mix(vec3(0.96, 0.99, 1.03), vec3(1.03, 1.0, 0.95), sheerHue), sheerFar);
    }
    rockColor *= mix(1.0, 1.05, sheerFace);
    if (fieldFrost > 0.0) {
      float sheerHigh = smoothstep(140.0, 230.0, fieldHeight + (sheerSlab - 0.5) * 160.0);
      float sheerHold = 1.0 - smoothstep(0.75, 1.0, fieldSlope - sheerTuft * 0.2);
      float sheerCling = smoothstep(0.5, 0.66, sheerTuft + sheerStreak * 0.2 - sheerGully * 0.3) * 0.70;
      float sheerSnow = max(sheerHigh * max(sheerHold, sheerCling * 1.4), smoothstep(49.0, 140.0, fieldHeight) * sheerCling) * fieldFrost;
      rockColor = mix(rockColor, fieldDryGrass, clamp(sheerSnow, 0.0, 1.0) * sheerFace);
    }
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, rockColor * sampledDiffuseColor.rgb, rockBlend);
}
fieldSward *= 1.0 - rockBlend;
if (fieldRoadDistance < 3.45) {
#ifdef FIELD_PLAIN
  float gravelBlend = 1.0 - smoothstep(0.05, 0.85, fieldRoadDistance + (fieldVariation - 0.5) * 0.35);
  vec3 gravelTone = fieldGravel * sampledDiffuseColor.rgb * 0.74;
#else
  float gravelAlong = -fieldPosition.y;
  float gravelWidth = 0.50 + 0.80 * (0.5 + 0.5 * sin(gravelAlong * 0.9 + originPhase(-0.9) + sin(gravelAlong * 0.23 + originPhase(-0.23)) * 2.0));
  float gravelRag = fieldGrainAt(fieldPosition * 0.85, vec2(0.0, 0.85)) - 0.5;
  float gravelFray = fieldGrainAt(fieldPosition * 3.70, vec2(0.0, 3.70)) - 0.5;
  float gravelTuft = fieldGrainAt(fieldPosition * 13.0, vec2(0.0, 13.0)) - 0.5;
  float gravelEdge = fieldRoadDistance + gravelRag * 0.70 + gravelFray * 0.30 + gravelTuft * 0.12 - gravelWidth;
  float gravelBlend = 1.0 - smoothstep(-0.07, 0.09, gravelEdge);
  float gravelGrain = texture2D(fieldDetailMap, fieldPosition * 1.90 + originCarry(vec2(0.0, 1.90))).g;
  float gravelStone = fieldGrainAt(fieldPosition * 9.0, vec2(0.0, 9.0));
  float gravelPebble = stoneAt(fieldPosition * 0.42 + originCarry(vec2(0.0, 0.42)));
  float gravelDirt = smoothstep(0.35, 0.7, fieldVariationAt(fieldPosition * 3.1 + vec2(23.0, 5.0), vec2(0.0, 3.1)));
  vec3 gravelTone = mix(fieldGravel * 0.74, fieldSoil * 0.8, 0.12 + gravelDirt * 0.55) * (1.0 + fieldSand * 0.30) * sampledDiffuseColor.rgb
    * (0.70 + gravelGrain * 0.60)
    * (0.83 + gravelStone * 0.34)
    * (0.55 + gravelPebble * 0.90);
  float gravelApron = (1.0 - smoothstep(0.0, 1.50, gravelEdge))
    * smoothstep(0.32, 0.6, fieldVariationAt(fieldPosition * 5.3 + vec2(61.0, 17.0), vec2(0.0, 5.3)) + gravelFray * 0.35);
  diffuseColor.rgb = mix(diffuseColor.rgb, fieldSoil * sampledDiffuseColor.rgb * (0.62 + gravelGrain * 0.55), gravelApron * 0.6);
#endif
  diffuseColor.rgb = mix(diffuseColor.rgb, gravelTone, gravelBlend);
  fieldSward *= 1.0 - gravelBlend;
}
float cragFar = 0.0;
float crag = 0.0;
float cragValue = 0.5;
float cragBroad = 0.5;
float cragFine = 0.5;
float cragStep = 0.5;
float cragPatch = 0.0;
float cragLine = 0.0;
float cragRun = 0.5;
float cragGrain = 0.5;
float fieldPack = 0.0;
#ifndef FIELD_PLAIN
cragFar = fieldCrag * smoothstep(620.0, 780.0, fieldReach) * (1.0 - smoothstep(1400.0, 2200.0, fieldReach));
if (cragFar > 0.0) {
  float cragSide = smoothstep(-0.20, 0.20, abs(fieldNormal.x) - abs(fieldNormal.z));
  vec2 cragFront = vec2(fieldPosition.x, fieldHeight / 3.5);
  vec2 cragFlank = vec2(fieldPosition.y, fieldHeight / 3.5);
  cragBroad = mix(sheerAt(cragFront / 40.0 + vec2(3.7, 11.3), vec2(0.0)), sheerAt(cragFlank / 40.0 + vec2(3.7, 11.3), vec2(0.02500, 0.0)), cragSide);
  cragFine = mix(sheerAt(cragFront / 10.0 + vec2(17.1, 2.9), vec2(0.0)), sheerAt(cragFlank / 10.0 + vec2(17.1, 2.9), vec2(0.10000, 0.0)), cragSide);
  cragValue = cragBroad * 0.7 + cragFine * 0.3;
  vec2 cragSpots = vec2(0.38462, 0.0);
  cragGrain = mix(sheerAt(cragFront / 2.6 + vec2(29.3, 7.7), vec2(0.0)), sheerAt(cragFlank / 2.6 + vec2(29.3, 7.7), cragSpots), cragSide);
  vec2 cragFall = vec2(0.18182, 0.04895);
  cragRun = mix(sheerAt(cragFront * cragFall + vec2(5.9, 21.3), vec2(0.0)), sheerAt(cragFlank * cragFall + vec2(5.9, 21.3), vec2(0.18182, 0.0)), cragSide);
  cragLine = smoothstep(0.72, 0.90, 1.0 - abs(cragRun - 0.5) * 3.2 + (cragGrain - 0.5) * 0.7);
  crag = cragFar * smoothstep(0.40, 0.75, fieldSlope);
  float cragPhase = fieldHeight / 26.0 + cragBroad * 1.6;
  cragStep = fract(cragPhase);
  cragPatch = smoothstep(0.56, 0.68, cragFine) * smoothstep(0.45, 0.6, cragBroad) * (1.0 - smoothstep(0.35, 0.7, fwidth(cragPhase)));
}
#endif
if (fieldFrost > 0.0 || fieldHeight > fieldSnowLine - 70.0) {
  float scour = fieldVariationAt(fieldPosition*0.0120 + vec2(5.1,33.7),vec2(0.0,0.0120));
  vec2 scudWarp = (vec2(fieldVariationAt(fieldPosition*0.031 + vec2(9.7,2.3),vec2(0.0,0.031)),fieldWorn)-0.5)*18.0;
  float scud = fieldGrainAt((fieldPosition+scudWarp)*0.089 + vec2(13.0,41.0),vec2(0.0,0.089));
  float crust = fieldGrainAt(fieldPosition*0.92,vec2(0.0,0.92));
  float windblown = mix(0.40,1.40,smoothstep(0.2,0.8,scour));
  float drift = ((fieldDrift-0.5)*0.46 + (scud-0.5)*0.48)*windblown + (crust-0.5)*0.22 + (fieldWorn-0.5)*0.38;
  float lee = dot(fieldNormal.xz,vec2(-0.84,0.34));
  float shelter = fieldGroveCover*0.13 + lee*0.23;
  float retention = 1.0 - smoothstep(0.16,0.61,fieldSlope - drift*0.38 - shelter*0.26);
  float alpine = smoothstep(fieldSnowLine-30.0,fieldSnowLine+78.0,fieldHeight);
  float cover = max(alpine,fieldFrost*0.66 + 0.15*smoothstep(5.0,165.0,fieldHeight));
  float plow=(1.0-smoothstep(0.1,2.4,fieldRoadDistance))*fieldFrost;
  float pack = smoothstep(0.29,0.56,cover+drift+shelter-fieldSlope*0.68-0.14*fieldBare+plow*0.25) * retention * smoothstep(0.10,0.30,cover);
  float bankSnow=fieldFrost*(1.0-smoothstep(4.0,18.0,fieldRoadDistance))*smoothstep(0.1,1.5,fieldBankHeight);
  float pockets=0.54*scud+0.28*fieldDrift+0.18*crust;
  float shelves=fieldGrainAt(fieldPosition*0.16+vec2(fieldHeight*0.85,fieldHeight*0.21),vec2(0.0,0.16));
  float ledge=smoothstep(0.26,0.68,pockets*0.61+shelves*0.39+0.12*lee);
  float resting=smoothstep(0.16,0.82,fieldNormal.y+0.27*(shelves-0.5));
  pack=max(pack,bankSnow*ledge*(0.15+0.82*resting));
  float cragLedgeSnow = smoothstep(0.86, 0.97, cragStep) * cragPatch;
  pack = max(pack, alpine * crag * cragLedgeSnow * 0.6);
  pack *= smoothstep(0.25,2.3,fieldHeight);
  fieldPack = pack;
  vec3 bare = fieldThaw * sampledDiffuseColor.rgb * (0.48+fieldLush*0.55+scud*0.48+crust*0.26);
  bare = mix(bare,fieldRock * sampledDiffuseColor.rgb * (0.55+fieldVariation),rockBlend);
  vec3 snow = mix(vec3(0.37,0.45,0.54),vec3(0.76,0.81,0.85),clamp(cover+drift,0.0,1.0));
  snow *= (0.82+crust*0.17+fieldVariation*0.09) * (1.0-0.16*fieldSlope) * (1.0-plow*(0.13+0.24*crust));
  float substrate = max(step(0.001,fieldFrost),alpine);
  diffuseColor.rgb = mix(mix(diffuseColor.rgb,bare,substrate*(1.0-rockBlend*0.86)),snow,pack);
  fieldSward *= 1.0 - pack;
}
float farFace = 0.0;
float farSnowCover = 0.0;
float farRidge = 0.5;
#ifndef FIELD_PLAIN
farFace = smoothstep(320.0, 900.0, fieldReach) * smoothstep(0.22, 0.50, fieldSlope);
if (farFace > 0.0) {
  float farSideShare = smoothstep(-0.20, 0.20, abs(fieldNormal.x) - abs(fieldNormal.z));
  vec2 farFront = vec2(fieldPosition.x, fieldHeight * 0.25);
  vec2 farFlank = vec2(fieldPosition.y, fieldHeight * 0.25);
  const vec2 farFrontRate = vec2(0.0);
  const vec2 farFlankRate = vec2(1.0, 0.0);
  float farBroad = mix(
    fieldVariationAt(farFront * 0.45 + vec2(7.3, 19.1), farFrontRate),
    fieldVariationAt(farFlank * 0.45 + vec2(7.3, 19.1), farFlankRate * 0.45),
    farSideShare);
  vec2 farBend = vec2((farBroad - 0.5) * 60.0, fieldHeight * 0.30);
  float farFine = mix(
    fieldVariationAt((farFront + farBend) * 1.40 + vec2(31.7, 5.9), farFrontRate),
    fieldVariationAt((farFlank + farBend) * 1.40 + vec2(31.7, 5.9), farFlankRate * 1.40),
    farSideShare);
  farRidge = smoothstep(0.34, 0.66, farBroad * 0.6 + farFine * 0.4);
  float farGully = 1.0 - smoothstep(0.25, 0.6, farRidge);
  diffuseColor.rgb *= mix(1.0, (1.0 - farGully * 0.45) * (1.0 + smoothstep(0.6, 0.9, farRidge) * 0.14), farFace);
  float farAbove = smoothstep(fieldSnowLine, fieldSnowLine + 45.0, fieldHeight + (farBroad - 0.5) * 50.0);
  float farSnow = smoothstep(0.35, 0.55, max(farGully * 0.85, 1.0 - smoothstep(0.45, 0.75, fieldSlope)) + (farFine - 0.5) * 0.6);
  if (cragFar > 0.0) {
    float cragFlat = 1.0 - smoothstep(0.3, 0.7, fieldSlope + (0.5 - mix(cragRun, cragGrain, 0.5)) * 0.80);
    float cragStreak = cragLine * smoothstep(0.42, 0.58, cragBroad);
    farSnow = mix(farSnow, smoothstep(0.35, 0.65, max(cragFlat, cragStreak) + (cragGrain - 0.5) * 0.6), cragFar);
  }
  farSnow *= farAbove * farFace;
  farSnowCover = farSnow;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.81, 0.85) * (0.9 + farFine * 0.1), farSnow);
}
#endif
float farVeiled = smoothstep(450.0, 1100.0, fieldReach) * fieldVeil;
float farHollow = mix(farFace * (1.0 - smoothstep(0.25, 0.6, farRidge)), smoothstep(0.48, 0.62, cragValue), crag);
float farRib = smoothstep(0.35, 0.65, fieldSlope) * smoothstep(0.56, 0.80, farRidge) * farFace;
float farWhite = smoothstep(0.50, 0.72, dot(diffuseColor.rgb, vec3(0.3333)));
diffuseColor.rgb = mix(diffuseColor.rgb, fieldRock * 0.42, farRib * farWhite * farVeiled * 0.90);
float farSteep = smoothstep(0.30, 0.65, fieldSlope) * farVeiled;
diffuseColor.rgb = mix(diffuseColor.rgb, fieldRock * 0.42, farSteep * farWhite * (1.0 - farHollow) * 1.00);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.320, 0.380, 0.500), farSteep);
if (crag > 0.0) {
  float cragTop = smoothstep(0.0, 0.06, cragStep) * (1.0 - smoothstep(0.1, 0.22, cragStep));
  float cragUnder = smoothstep(0.7, 0.97, cragStep);
  float cragTone = clamp(1.0 + (0.5 - cragBroad) * 0.90 * 2.0, 0.4, 1.6) * (1.0 + (0.5 - cragFine) * 0.50 * 2.0) * (1.0 + (cragTop * 0.6 - cragUnder) * 0.35 * cragPatch);
  diffuseColor.rgb *= mix(1.0, cragTone, crag * (1.0 - max(fieldPack, farSnowCover)));
}
diffuseColor.rgb *= mix(1.0, 0.40, fieldCrag * fieldNight * max(fieldPack, farSnowCover) * smoothstep(260.0, 650.0, fieldReach));
float farSky = mix(1.0, mix(0.50, 1.30, smoothstep(0.30, 0.95, fieldNormal.y)) * (1.0 - farHollow * 0.45), farVeiled);
#ifdef FOG_EXP2
if (fieldMurk > 0.0) {
  float snowAloft = smoothstep(fieldSnowLine - 20.0, fieldSnowLine, fieldHeight);
  float snowBright = smoothstep(0.16, 0.32, dot(diffuseColor.rgb, vec3(0.3333)));
  float snowHazed = smoothstep(0.42, 0.55, 1.0 - exp(-fogDensity * fogDensity * fieldReach * fieldReach));
  diffuseColor.rgb = mix(diffuseColor.rgb, fieldRock * 0.42, snowAloft * snowBright * snowHazed * fieldMurk * (1.0 - smoothstep(1000.0, 1600.0, fieldReach)));
}
#endif
float groveFloor = fieldGroveCover * (1.0 - smoothstep(0.4, 0.65, fieldSlope));
diffuseColor.rgb *= 1.0 - groveFloor * 0.32;
if (fieldUndergrowth > 0.0) {
  float growthPatch = fieldVariationAt(fieldPosition * 0.090 + vec2(41.3, 7.9), vec2(0.0, 0.090));
  float growthFleck = fieldVariationAt(fieldPosition * 0.600 + vec2(3.1, 52.7), vec2(0.0, 0.600));
  float growth = smoothstep(0.42, 0.68, growthPatch * 0.7 + growthFleck * 0.3);
  vec3 growthTint = mix(vec3(0.72, 0.66, 0.56), vec3(0.92, 1.12, 0.82), growth);
  diffuseColor.rgb *= mix(vec3(1.0), growthTint, groveFloor * fieldUndergrowth * (1.0 - fieldFrost));
}
float fieldHeightWidth = fwidth(fieldHeight);
if (fieldHeight < 1.4) {
  float bankPebble=fieldGrainAt(fieldPosition*2.65,vec2(0.0,2.65));
  float silt=(1.0-smoothstep(0.08,0.75,fieldHeight+(fieldVariation-0.5)*0.89+(bankPebble-0.5)*0.23));
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(fieldSoil,fieldRock,bankPebble)*(0.63+bankPebble*0.54),silt*0.8);
  float shoreWet = (1.0 - smoothstep(0.04, 0.85 + fieldVariation * 0.5, fieldHeight)) * step(-0.4, fieldHeight);
  diffuseColor.rgb = mix(diffuseColor.rgb, fieldSoil * sampledDiffuseColor.rgb * 0.55, shoreWet * 0.7);
  float foamWidth = min(0.035, max(fieldHeightWidth * 1.5, 0.004) * (1.0 + fieldVariationAt(fieldPosition * 6.0 + vec2(2.9, 7.3), vec2(0.0, 6.0))));
  float foamLine = (1.0 - smoothstep(0.0, foamWidth, abs(fieldHeight - foamWidth * 0.5))) * step(-0.4, fieldHeight);
  if (fieldSheer < 1.0) foamLine *= min(1.0, foamWidth / max(fieldHeightWidth * 1.5, 0.0001)) * (1.0 - 0.6 * smoothstep(0.3, 0.8, fieldSlope));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.9), foamLine * fieldFoam);
  fieldSward *= smoothstep(0.4, 1.4, fieldHeight);
}
float fieldSwardFar = 0.0;
#ifndef FIELD_PLAIN
fieldSwardFar = smoothstep(25.0, 70.0, fieldReach) * (1.0 - smoothstep(600.0, 1400.0, fieldReach)) * fieldSward;
if (fieldSwardFar > 0.0) {
  vec3 swardEye = normalize(cameraPosition - vec3(fieldPosition.x, fieldHeight, fieldPosition.y));
  float swardGraze = 1.0 - clamp(dot(swardEye, fieldNormal), 0.0, 1.0);
  float swardClump = fieldGrainAt(fieldPosition * 0.55 + vec2(9.0, 3.0), vec2(0.0, 0.55)) * 0.5 + fieldVariation * 0.5;
  diffuseColor.rgb *= mix(1.0, (0.87 + swardClump * 0.26) * (1.0 - swardGraze * swardGraze * 0.20), fieldSwardFar);
}
#endif
	#include <normal_fragment_begin>
	#ifdef USE_BUMPMAP
normal = perturbNormalArb(-vViewPosition, normal, dHdxy_fwd(), faceDirection);
if (sandRelief > 0.0) {
  float sandHeight = sandRelief * 0.0060;
  normal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(sandHeight), dFdy(sandHeight)), faceDirection);
}
float farHeight = (farRidge * 16.0 * farFace - (cragValue - 0.5) * 22.0 * crag) * (1.0 - smoothstep(900.0, 1600.0, length(vViewPosition)));
vec2 farSlope = vec2(dFdx(farHeight), dFdy(farHeight));
if (fieldFarBump > 0.5) normal = perturbNormalArb(-vViewPosition, normal, farSlope, faceDirection);
#endif
#ifdef USE_NORMALMAP_TANGENTSPACE
if (rockBlend > 0.0 && sheerFar < 0.999) {
  vec3 rockNormalX = getTangentFrame(-vViewPosition, nonPerturbedNormal, rockUvX) * (rockMapAt(fieldRockMap, rockUvX, rockRateX) * 2.0 - 1.0);
  vec3 rockNormalY = getTangentFrame(-vViewPosition, nonPerturbedNormal, rockUvY) * (rockMapAt(fieldRockMap, rockUvY, rockRateY) * 2.0 - 1.0);
  vec3 rockNormalZ = getTangentFrame(-vViewPosition, nonPerturbedNormal, rockUvZ) * (rockMapAt(fieldRockMap, rockUvZ, rockRateZ) * 2.0 - 1.0);
  vec3 rockNormal = normalize(rockNormalX * rockWeights.x + rockNormalY * rockWeights.y + rockNormalZ * rockWeights.z);
  normal = normalize(mix(normal, rockNormal, rockBlend * (1.0 - sheerFar)));
}
#endif
}
