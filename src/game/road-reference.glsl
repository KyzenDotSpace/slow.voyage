varying vec2 roadPosition;
varying float roadLane;
varying vec2 roadGrid;
varying float roadLevel;
uniform float roadWetnessField;
uniform float roadPuddleLevelField;
uniform float roadRainField;
uniform samplerCube roadProbe;
uniform float roadProbeLive;
uniform vec3 roadProbeCentre;


uniform vec4 shelterShape;
float shelterAlong = 0.0;



float roadOpen = 1.0;
uniform vec3 roadDryTint;



uniform vec2 roadSpan;
uniform sampler2D roadConditionMap;
uniform sampler2D roadPaths;
uniform float roadPathCenter;
uniform vec3 roadWear;
uniform vec3 roadDirtColor;
uniform vec3 roadGravelColor;
uniform vec3 roadVerge;
uniform float roadSnowField;

uniform vec3 roadSky;





uniform float roadTime;
uniform float roadGlossKept;
uniform float roadFilmGain;
uniform sampler2D roadOrmMap;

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

float roadLine(float offset, float width) {
  float reach = max(width, fwidth(offset) * 1.3);
  return (1.0 - smoothstep(reach * 0.5, reach, abs(offset))) * min(1.0, width / reach * 1.6);
}
void main() {
#include <map_fragment>
	#include <color_fragment>
roadOpen = 1.0 - shelterAt(vec3(roadPosition.x, roadLevel, roadPosition.y));
diffuseColor.rgb *= mix(roadDryTint, vec3(1.0), roadOpen);
vec2 roadGridCarry = vec2(0.0, originCarry(-0.000416667));
vec4 roadState = texture2D(roadConditionMap, roadGrid + roadGridCarry);
float roadVariation = fieldVariationAt(roadPosition * 25.0, vec2(0.0, 25.0));
float roadSurfaceNoise = fieldVariationAt(roadPosition * 45.0, vec2(0.0, 45.0));
vec2 roadOrm = texture2D(roadOrmMap, vMapUv).rg;
float roadOrmRough = mix(1.00, 0.82, roadOrm.g);
float roadAcross = abs(roadGrid.x - 0.5) * roadSpan.x;
float roadAlong = -roadPosition.y;
vec2 roadFrame = vec2((roadGrid.x - 0.5) * roadSpan.x, roadAlong);
float roadAged = mix(0.3, 1.0, roadWear.z);
float roadPatchCarry = originCarry(-1.0 / 23.0);
float roadPatchAt = roadAlong / 23.0 + roadPatchCarry;
float roadPatchSide = step(0.0, roadFrame.x) * 2.0 - 1.0;
float roadPatchIndex = mod(floor(roadPatchAt) + originWhole(-1.0 / 23.0, roadPatchCarry), 1024.0) + roadPatchSide * 0.311;
vec4 roadPatchRoll = fract(sin(roadPatchIndex * vec4(12.9898, 78.233, 37.719, 61.37)) * 43758.5453);
vec2 roadPatchShape = fract(sin(roadPatchIndex * vec2(93.989, 27.113)) * 43758.5453);
float roadPatchHalfLength = mix(2.5, 7.5, roadPatchRoll.y);
float roadPatchTurn = (roadPatchShape.x - 0.5) * 0.052;
float roadPatchMid = roadSpan.y * (1.0 + (roadPatchRoll.w - 0.5) * 0.5);
float roadPatchHalfWidth = (roadSpan.y - abs(roadPatchMid - roadSpan.y)) * mix(0.55, 0.95, roadPatchRoll.z) - roadPatchHalfLength * abs(roadPatchTurn) - 0.05;
vec2 roadPatchLocal = vec2(abs(roadFrame.x) - roadPatchMid, fract(roadPatchAt) * 23.0 - 11.5 - (roadPatchShape.y - 0.5) * (22.0 - 2.0 * roadPatchHalfLength));
roadPatchLocal = mat2(1.0, roadPatchTurn, -roadPatchTurn, 1.0) * roadPatchLocal;
float roadPatchBox = max(abs(roadPatchLocal.x) - roadPatchHalfWidth, abs(roadPatchLocal.y) - roadPatchHalfLength);
float roadPatchHas = step(roadPatchRoll.x, roadWear.z * (0.15 + roadWear.y * 0.24));
float roadPatchEdge = min(fwidth(roadPatchBox) * 0.7, 0.08) + 0.004;
float roadPatch = (1.0 - smoothstep(-roadPatchEdge, roadPatchEdge, roadPatchBox)) * roadPatchHas;
float roadPatchRim = roadLine(roadPatchBox, 0.035) * roadPatchHas;
diffuseColor.rgb = diffuse * mix(vec3(0.25), sampledDiffuseColor.rgb, 0.82) * 0.68;
vec2 roadPatchUv = vMapUv * 1.63 + vec2(0.37, 0.71);
vec2 roadPatchDx = dFdx(roadPatchUv);
vec2 roadPatchDy = dFdy(roadPatchUv);
if (roadPatch > 0.0) {
  vec3 roadPatchGrain = textureGrad(map, roadPatchUv, roadPatchDx, roadPatchDy).rgb;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * mix(vec3(0.25), roadPatchGrain, 0.66) * 0.68 * mix(0.82, 1.0, roadPatchShape.x * 0.5 + roadPatchRoll.z * 0.5), roadPatch);
}
diffuseColor.rgb *= 1.0 - roadOrm.r * 0.12;
diffuseColor.rgb *= (0.92 + roadVariation * 0.16) * mix(1.0, 0.370 + roadSurfaceNoise * 0.160, ((roadWetnessField * roadOpen)));
float roadSectionCarry = originCarry(-1.0 / 96.0);
float roadSectionAt = roadAlong / 96.0 + roadSectionCarry;
float roadJointIndex = mod(floor(roadSectionAt + 0.5) + originWhole(-1.0 / 96.0, roadSectionCarry), 1024.0);
vec3 roadJointRoll = fract(sin((roadJointIndex + step(0.0, roadFrame.x) * 0.53) * vec3(91.7, 47.3, 13.9)) * 43758.5453);
float roadJointTilt = tan(radians(mix(3.0, 8.0, roadJointRoll.x))) * sign(roadJointRoll.y - 0.5);
float roadJointRag = (fieldGrainAt(vec2(roadFrame.x * 2.3, roadJointIndex * 7.1), vec2(0.0)) - 0.5) * 0.16 + (roadVariation - 0.5) * 0.08;
float roadJointAt = (fract(roadSectionAt + 0.5) - 0.5) * 96.0 - roadFrame.x * roadJointTilt - (roadJointRoll.z - 0.5) * 0.60;
float roadSectionTone = mix(fract(sin(mod(roadJointIndex + 1023.0, 1024.0) * 91.7) * 43758.5453), fract(sin(roadJointIndex * 91.7) * 43758.5453), smoothstep(-0.20, 0.20, roadJointAt + roadJointRag));
diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.84, 0.85, 0.87), vec3(1.1, 1.08, 1.03), roadSectionTone), roadAged * (1.0 - roadPatch));
float roadJoint = roadLine(roadJointAt + roadJointRag * 0.35, 0.045) * roadAged * (0.55 + 0.45 * smoothstep(0.3, 0.7, roadSurfaceNoise));
float roadPatchy = fieldVariationAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7));
float laneWander=(fieldGrainAt(vec2(roadAlong*0.028,sign(roadFrame.x)*13.0),vec2(-0.028,0.0))-0.5)*0.44;
float trackSpan=0.34*(0.9+roadPatchy*0.2);
float roadTrackInner = (roadAcross - roadSpan.y + 0.76+laneWander) / trackSpan;
float roadTrackOuter = (roadAcross - roadSpan.y - 0.76+laneWander) / trackSpan;
float roadTracks = exp(-roadTrackInner * roadTrackInner) + exp(-roadTrackOuter * roadTrackOuter);
float roadPolish = roadTracks * (0.8 + roadPatchy * 0.2) * roadAged * (1.0 - roadPatch * 0.75);
diffuseColor.rgb *= 1.0 + min(1.0, roadPolish) * 0.15;
float roadLaneMid = (roadAcross - roadSpan.y) / 0.36;
float roadOilBlot = fieldVariationAt(roadFrame * vec2(7.0, 1.6) + vec2(13.0, 57.0), vec2(0.0, -1.6));
float roadOilDrip = fieldGrainAt(roadFrame * vec2(9.0, 4.0), vec2(0.0, -4.0));
float roadOil = exp(-roadLaneMid * roadLaneMid) * (0.45 + smoothstep(0.38, 0.7, roadOilBlot) * 0.35 + smoothstep(0.7, 0.9, roadOilDrip) * 0.25) * roadAged * (1.0 - roadPatch * 0.8);
diffuseColor.rgb *= 1.0 - min(roadOil, 1.2) * 0.32;
diffuseColor.rgb *= 1.0 - smoothstep(0.69, 0.72, fieldVariationAt(roadPosition * 0.9 + vec2(31.0, 7.0), vec2(0.0, 0.9))) * 0.1;
float roadMidJoint = roadLine(roadFrame.x + (roadPatchy - 0.5) * 0.12, 0.009) * roadAged * smoothstep(0.41,0.72,roadPatchy);
float roadSealSide = sign(roadFrame.x + 0.25);
float roadSealZone = smoothstep(0.38, 0.54, fieldGrainAt(vec2(roadAlong * 0.031, 17.0 + roadSealSide * 40.0), vec2(-0.031, 0.0))) * roadWear.z;
float roadSealWobble = (fieldGrainAt(vec2(roadAlong * 0.23, 91.0 + roadSealSide * 13.0), vec2(-0.23, 0.0)) - 0.5) * 0.5;
float roadSeal = roadLine(abs(roadFrame.x + 0.25) - 1.25 - roadSealWobble, 0.03) * roadSealZone;
float roadCrossCarry = originCarry(-1.0 / 7.0);
float roadCrossAt = roadAlong / 7.0 + roadCrossCarry + (roadPatchy - 0.5) * 0.12;
float roadCrossIndex = mod(floor(roadCrossAt) + originWhole(-1.0 / 7.0, roadCrossCarry), 1024.0);
vec3 roadCrossRoll = fract(sin(roadCrossIndex * vec3(37.3, 71.9, 19.1)) * 43758.5453);
float roadCrossSpan = mix(1.0, step(0.0, roadFrame.x * (roadCrossRoll.y - 0.5)), step(0.45, roadCrossRoll.y) * step(roadCrossRoll.y, 0.9));
roadSeal = max(roadSeal, roadLine((fract(roadCrossAt) - 0.5) * 7.0 - roadFrame.x * (roadCrossRoll.z - 0.5) * 0.22, 0.03) * step(0.50, roadCrossRoll.x) * roadCrossSpan * roadWear.z);
roadSeal = max(roadSeal, roadPatchRim * roadAged);
float roadTar = max(max(roadJoint, roadMidJoint * 0.5), roadSeal * (0.28 + 0.62*roadVariation));
diffuseColor.rgb *= 1.0 - roadTar * 0.60;
float roadRepair = smoothstep(0.4, 0.5, roadState.a) * roadWear.z;
float roadSeam = (1.0 - smoothstep(0.0, 0.07, abs(roadState.a - 0.45))) * roadWear.z;
diffuseColor.rgb *= mix(1.0, 0.76 + roadPatchy * 0.12, roadRepair);
diffuseColor.rgb *= 1.0 - roadSeam * 0.42;
float roadCrackEdgeBand = (roadAcross - roadSpan.x * 0.5 + 0.50) / 0.42;
float roadCrackPlace = max(smoothstep(0.05, 0.6, roadTracks), exp(-roadCrackEdgeBand * roadCrackEdgeBand));
float roadCrackAge = fieldVariationAt(roadPosition * 2.3 + vec2(71.0, 13.0), vec2(0.0, 2.3));
float roadCrackLump = fieldGrainAt(roadPosition * vec2(0.55, 0.11) + vec2(17.0, 3.0), vec2(0.0, 0.11)) * 0.65 + fieldGrainAt(roadPosition * vec2(1.32, 0.264) + vec2(41.0, 29.0), vec2(0.0, 0.264)) * 0.35;
float roadCrackScore = roadCrackLump + (roadCrackPlace - 0.6) * 0.45 + (roadCrackAge - 0.5) * 0.50;
float roadCrackFrom = mix(0.80, 0.70, roadWear.y);
float roadCrackZone = smoothstep(roadCrackFrom, roadCrackFrom + 0.1, roadCrackScore) * roadWear.z * (1.0 - roadRepair) * (1.0 - roadPatch);
float roadCrackCore = smoothstep(roadCrackFrom + 0.06, roadCrackFrom + 0.2, roadCrackScore);
float roadCrackSealed = smoothstep(0.5, 0.62, roadPatchy) * (1.0 - roadWear.y * 0.6);
float roadCrackBreak = smoothstep(0.38, 0.55, fieldVariationAt(roadPosition * 5.0 + vec2(47.0, 83.0), vec2(0.0, 5.0)));
float roadHairSide = sign(roadFrame.x);
float roadHairWobble = (fieldGrainAt(vec2(roadAlong * 0.35, 7.0 + roadHairSide * 19.0), vec2(-0.35, 0.0)) - 0.5) * 0.2 + (fieldGrainAt(vec2(roadAlong * 1.7, 3.0 + roadHairSide * 5.0), vec2(-1.7, 0.0)) - 0.5) * 0.05;
float roadHairRun = smoothstep(0.66, 0.72, fieldGrainAt(vec2(roadAlong * 0.045, 51.0 + roadHairSide * 11.0), vec2(-0.045, 0.0)) + (roadCrackAge - 0.5) * 0.3) * roadWear.z * (1.0 - roadPatch) * (1.0 - roadRepair);
float roadHairAt = roadAcross - roadSpan.y - 1.06 - roadHairWobble;
float roadCrack = roadLine(roadHairAt, 0.0112) * roadHairRun * (1.0 - roadCrackSealed) * (0.45 + 0.55 * roadCrackBreak);
float roadCrackSeal = roadLine(roadHairAt, 0.03) * roadHairRun * roadCrackSealed;
if (roadCrackZone > 0.0) {
  float roadCrackField = fieldVariationAt(roadFrame * vec2(30.0, 9.0) + vec2(3.0, 19.0), vec2(0.0, -9.0));
  float roadCrackWidth = max(0.0035, fwidth(roadCrackField) * 1.2);
  roadCrack = max(roadCrack, (1.0 - smoothstep(roadCrackWidth * 0.4, roadCrackWidth, abs(roadCrackField - 0.5))) * roadCrackZone * min(1.0, 0.0035 / roadCrackWidth * 2.0) * roadCrackBreak);
}
diffuseColor.rgb *= (1.0 - roadCrack * 0.55) * (1.0 - roadCrackSeal * 0.3);
roadTar = max(roadTar, roadCrackSeal * 0.8);
float roadBroken = roadState.b + (roadSurfaceNoise - 0.5) * 0.16 + (roadVariation - 0.5) * 0.1;
float roadHole = smoothstep(0.36, 0.70, roadBroken) * roadWear.y;
float roadRim = smoothstep(0.26, 0.44, roadBroken) * (1.0 - roadHole) * roadWear.y;
float roadPit = smoothstep(0.47, 0.53, roadBroken) * roadWear.y;
float roadGrit = fieldVariationAt(roadPosition * 140.0 + vec2(9.0, 4.0), vec2(0.0, 140.0));
vec3 roadEye = normalize(cameraPosition - vec3(roadPosition.x, roadLevel, roadPosition.y));
vec2 roadSink = -roadEye.xz / max(roadEye.y, 0.12) * 0.11;
vec2 roadBelow = roadPosition + roadSink;
float roadDeep = texture2D(roadConditionMap, roadGrid + roadGridCarry + vec2(roadSink.x / roadSpan.x, -roadSink.y / 2400.0)).b + (fieldVariationAt(roadBelow * 45.0, vec2(0.0, 45.0)) - 0.5) * 0.16 + (fieldVariationAt(roadBelow * 25.0, vec2(0.0, 25.0)) - 0.5) * 0.1;
float roadFloor = roadPit * smoothstep(0.47, 0.53, roadDeep);
float roadWall = roadPit - roadFloor;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.14, 0.13) * (0.45 + fieldVariationAt(roadBelow * 140.0, vec2(0.0, 140.0)) * 1.2), roadFloor * 0.95);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.185, 0.175) * (0.6 + roadGrit * 0.7), roadWall * 0.92);
diffuseColor.rgb *= 1.0 - roadFloor * (1.0 - roadHole) * 0.4;
diffuseColor.rgb *= 1.0 + roadRim * (1.0 - roadPit) * (roadGrit - 0.3) * 0.7;
float roadDirt = smoothstep(0.3, 0.9, roadState.g * (0.5 + roadVariation * 1.0)) * roadWear.x;
diffuseColor.rgb = mix(diffuseColor.rgb, mix(roadDirtColor, vec3(0.42, 0.4, 0.37), 0.35) * (0.6 + roadSurfaceNoise * 0.5) * mix(1.0, 0.5, ((roadWetnessField * roadOpen))), roadDirt * 0.7);
float roadCrumble = 0.0;
float roadCreep = 0.0;
float roadEdgeReach = (roadAcross - roadSpan.x * 0.5 + 0.34) / 0.34;
if (roadEdgeReach > -1.3) {
  float roadEdgeRag = fieldVariationAt(roadPosition * 6.0 + vec2(91.0, 37.0), vec2(0.0, 6.0));
  float roadEdgeFine = fieldGrainAt(roadPosition * 3.3, vec2(0.0, 3.3));
  roadCrumble = smoothstep(0.42, 0.62, roadEdgeReach + (roadEdgeRag - 0.5) * 1.3 + (roadEdgeFine - 0.5) * 0.45) * mix(0.55, 1.0, roadWear.z);
  float roadDust = smoothstep(-0.6, 1.0, roadEdgeReach + (roadEdgeRag - 0.5) * 1.2) * 0.3 * (1.0 - roadCrumble);
  vec3 roadShoulder = mix(roadGravelColor, roadDirtColor, 0.45 + (roadVariation - 0.5) * 0.5) * (0.5 + roadGrit * 0.55) * mix(1.0, 0.55, ((roadWetnessField * roadOpen)));
  diffuseColor.rgb = mix(diffuseColor.rgb, roadShoulder, roadCrumble * 0.92 + roadDust);

}
float roadPuddleBreak = (fieldVariationAt(roadPosition * 0.900 + vec2(31.000, 7.000), vec2(0.0, 0.900)) - 0.5) * 0.200 + (fieldVariationAt(roadPosition * 3.400 + vec2(13.000, 59.000), vec2(0.0, 3.400)) - 0.5) * 0.100 + (fieldVariationAt(roadPosition * 9.000 + vec2(47.000, 23.000), vec2(0.0, 9.000)) - 0.5) * 0.070 + (fieldVariationAt(roadPosition * 21.000 + vec2(19.000, 83.000), vec2(0.0, 21.000)) - 0.5) * 0.070;
float roadPuddleAt = roadState.r + roadHole * 0.3 + (roadVariation - 0.5) * 0.05 + roadPuddleBreak;
float roadPuddleEdge = max(0.018, fwidth(roadPuddleAt) * 0.75);
float roadPuddle = smoothstep((mix(2.0, roadPuddleLevelField, roadOpen)) - roadPuddleEdge, (mix(2.0, roadPuddleLevelField, roadOpen)) + roadPuddleEdge, roadPuddleAt);
float roadSoak = smoothstep((mix(2.0, roadPuddleLevelField, roadOpen)) - 0.070, (mix(2.0, roadPuddleLevelField, roadOpen)), roadPuddleAt) * (1.0 - roadPuddle) * ((roadWetnessField * roadOpen));
float roadPath = 0.0;
float pathDistance=abs(roadAlong-roadPathCenter);
if ((((roadSnowField * roadOpen))>0.0 || ((roadWetnessField * roadOpen))>0.0) && pathDistance<32.0) {
  roadPath=texture2D(roadPaths,vec2(roadGrid.x,roadAlong/64.0+originCarry(-1.0/64.0))).r;
  roadPath*=1.0-smoothstep(21.1,30.7,pathDistance);
}
roadPuddle*=1.0-roadPath*0.88;
float roadStreakPuddle = 0.0;
if (((roadWetnessField * roadOpen)) > 0.0) {
  
  roadStreakPuddle /= 7.0;
}
float roadStreakWet = ((roadWetnessField * roadOpen)) * mix(0.500, 1.0, roadStreakPuddle) * (1.0 - roadPath * 0.6);
float roadChip = fieldGrainAt(roadPosition * 63.0, vec2(0.0,63.0));
float chipDetail = 1.0 - smoothstep(0.008,0.035,length(fwidth(roadPosition)));
diffuseColor.rgb *= (0.81+0.38*roadGrit) * (1.0+(roadChip-0.5)*0.52*chipDetail);
float roadIce = 0.0;
float roadSlush = 0.0;
if (((roadSnowField * roadOpen)) > 0.0) {
  float laneDrift = fieldGrainAt(roadFrame * vec2(1.24,0.073),vec2(0.0,-0.073));
  float drift = ((roadSnowField * roadOpen))*0.54 + smoothstep(0.69,1.0,abs(roadLane))*0.31 + (laneDrift-0.5)*0.33 + (roadSurfaceNoise-0.5)*0.22 + (roadGrit-0.5)*0.17;
  float traffic=fieldGrainAt(vec2(roadAlong*0.064,sign(roadFrame.x)*3.8),vec2(-0.064,0.0));
  float travelled=smoothstep(0.22,0.78,fieldGrainAt(vec2(roadAlong*0.0095,sign(roadFrame.x)*7.1),vec2(-0.0095,0.0)));
  float innerWorn=fieldGrainAt(vec2(roadAlong*0.031,sign(roadFrame.x)*5.3+1.7),vec2(-0.031,0.0));
  float outerWorn=fieldGrainAt(vec2(roadAlong*0.027,sign(roadFrame.x)*9.1+4.3),vec2(-0.027,0.0));
  float rutted=exp(-2.2*roadTrackInner*roadTrackInner)*(0.35+innerWorn*0.9)+exp(-2.2*roadTrackOuter*roadTrackOuter)*(0.35+outerWorn*0.9);
  float swept = smoothstep(0.0,0.95,rutted) * (0.02+traffic*0.2) * (0.45+laneDrift*0.7) * (0.25+travelled*0.95);
  roadSlush = smoothstep(0.24,0.69,drift-swept-0.25*roadPath);
  roadIce = smoothstep(0.08,0.46,drift+roadState.r*0.24) * (1.0-roadSlush);
  diffuseColor.rgb *= 1.0-roadIce*0.36;
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.48,0.54,0.6)*(0.61+roadGrit*0.56),roadSlush);
}
diffuseColor.rgb *= mix(1.0, 0.320, roadPuddle) * mix(1.0, 0.500, roadSoak * (1.0 - roadPath));
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	float roughnessFactor = 0.98;
roughnessFactor *= (0.94 + roadVariation * 0.06) * roadOrmRough * mix(1.0, 0.9 + roadPatchRoll.z * 0.2, roadPatch);
roughnessFactor *= 1.0 - min(1.0, roadPolish) * 0.30 - min(1.0, roadOil) * 0.16 - roadRepair * 0.08;
roughnessFactor = mix(roughnessFactor, 0.38, roadTar * 0.8);
roughnessFactor = mix(roughnessFactor, 1.0, roadCrumble);
roughnessFactor = mix(roughnessFactor, 1.0, roadCreep);
float surfaceWetness = smoothstep(0.25, 0.75, roadSurfaceNoise);
roughnessFactor = mix(roughnessFactor, mix(0.270, 0.500, surfaceWetness), ((roadWetnessField * roadOpen)));
roughnessFactor = mix(roughnessFactor, mix(1.0, 0.5, ((roadWetnessField * roadOpen))), roadDirt * 0.7);
roughnessFactor = mix(roughnessFactor,0.29+0.16*roadVariation,roadIce);
roughnessFactor = mix(roughnessFactor,0.83,roadSlush);
roughnessFactor = mix(roughnessFactor, 0.07+roadGrit*0.09+((roadRainField * roadOpen))*0.11, roadPuddle * (1.0 - 0.65 * roadProbeLive));
roughnessFactor = mix(roughnessFactor,0.52,((roadWetnessField * roadOpen))*roadPath);
	#include <metalnessmap_fragment>
	#include <normal_fragment_begin>
	
normal = normalize(mix(normal, nonPerturbedNormal, roadPuddle));
float roadRelief = roadCrumble * (roadGrit - 0.6) * 0.008 + roadPatch * 0.0012 - roadTar * 0.0015 - roadPit * 0.02 + roadPit * roadGrit * 0.012 - roadHole * 0.070 + roadRim * roadSurfaceNoise * 0.006 - roadCrack * 0.0012;

roadRelief += roadSlush * (0.012 + roadGrit * 0.006) + roadChip * chipDetail * 0.0008 - roadPath*((roadWetnessField * roadOpen))*0.002;
