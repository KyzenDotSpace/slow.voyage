import { lightBalance } from './atmosphere'
import { rockCap, rockLattice, rockNoiseMap, rockSnow, rockWeather } from './boulders'

export const railReflection = 0.6

export const cutLook = {
  settle: { from: 150, to: 230, depth: 1.4 },
  detail: [35, 95],
  fine: [18, 50],
  roughness: 0.95,
  damp: 0.45,
  sky: lightBalance.environment / railReflection,
  wild: {
    from: 8,
    lush: 17.5,
    algae: 0.5,
    channel: 0.42,
    soaked: 0.4,
    moss: [
      [0.011, 0.016, 0.005],
      [0.043, 0.06, 0.016],
    ],
    leaf: [
      [0.007, 0.014, 0.002],
      [0.066, 0.108, 0.013],
    ],
  },
} as const

export const cutUniforms = {
  rockSnow,
  rockNoiseMap,
  rockMossTone: rockWeather.rockMossTone,
  rockMossDepth: rockWeather.rockMossDepth,
  rockLichenPale: rockWeather.rockLichenPale,
  rockLichenCover: rockWeather.rockLichenCover,
  rockStreaks: rockWeather.rockStreaks,
  rockWet: rockWeather.rockWet,
  rockDustTone: rockWeather.rockDustTone,
  rockDustDepth: rockWeather.rockDustDepth,
}

const fixed = (value: number) => value.toFixed(3)

const settle = `
if (railSurface > 1.5) {
  float cutAway = length((modelViewMatrix * vec4(position, 1.0)).xyz);
  transformed -= normalize(normal) * ${fixed(cutLook.settle.depth)} * smoothstep(${fixed(cutLook.settle.from)}, ${fixed(cutLook.settle.to)}, cutAway);
}`

const common = `
uniform highp sampler3D rockNoiseMap;
uniform float rockSnow;
uniform vec3 rockMossTone;
uniform float rockMossDepth;
uniform vec3 rockLichenPale;
uniform float rockLichenCover;
uniform float rockStreaks;
uniform float rockWet;
uniform vec3 rockDustTone;
uniform float rockDustDepth;
float cutValue(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  return texture(rockNoiseMap, (cell + f * f * (3.0 - 2.0 * f) + 0.5) / ${rockLattice.size.toFixed(1)}).r;
}
float cutCell(vec3 cell) {
  return texture(rockNoiseMap, (cell + 0.5) / ${rockLattice.size.toFixed(1)}).r;
}`

const overgrown = `
if (cutStone && railSurface > ${fixed(cutLook.wild.from)}) {
  bool wildLush = railSurface > ${fixed(cutLook.wild.lush)};
  float wildSurface = railSurface - (wildLush ? 20.0 : 10.0);
  normal *= faceDirection;
  vec3 wildAt = railPosition;
  float wildFar = length(vViewPosition);
  float wildNear = 1.0 - smoothstep(${fixed(cutLook.detail[0])}, ${fixed(cutLook.detail[1])}, wildFar);
  float wildFine = 1.0 - smoothstep(${fixed(cutLook.fine[0])}, ${fixed(cutLook.fine[1])}, wildFar);
  float wildEarth = clamp(wildSurface - 2.0, 0.0, 1.0);
  float wildBlade = smoothstep(4.4, 4.9, wildSurface);
  float wildRock = 1.0 - smoothstep(0.35, 0.75, wildEarth);
  vec3 wildSky = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float wildBroad = cutValue(wildAt * 0.5 + vec3(3.0, 5.0, 7.0));
  float wildMid = cutValue(wildAt * 2.0 + vec3(9.0, 1.0, 4.0));
  float wildGrit = wildNear > 0.0 ? mix(0.5, cutValue(wildAt * 9.0), wildNear) : 0.5;
  float wildSand = wildFine > 0.0 ? mix(0.5, cutValue(wildAt * 25.0), wildFine) : 0.5;
  float wildJoint = 0.0;
  float wildLight = 0.74 + (wildBroad - 0.5) * 0.4 + (wildMid - 0.5) * 0.5 + (wildGrit - 0.5) * 0.3 + (wildSand - 0.5) * 0.3 + 0.2;
  if (wildNear * wildRock * (1.0 - wildBlade) > 0.0) {
    vec3 wildSpot = wildAt * vec3(0.75, 1.0, 0.75) + vec3(wildBroad * 1.3 + wildMid * 0.7, wildMid * 0.8, wildBroad * 1.3 - wildMid * 0.6);
    vec3 wildCell = floor(wildSpot - 0.5);
    float wildFirst = 9.0;
    float wildSecond = 9.0;
    float wildName = 0.5;
    vec3 wildToward = vec3(0.0);
    for (int corner = 0; corner < 8; corner++) {
      vec3 wildSeat = wildCell + vec3(corner & 1, (corner >> 1) & 1, corner >> 2);
      float wildRoll = cutCell(wildSeat);
      vec3 wildReach = wildSpot - wildSeat - 0.5 - (fract(wildRoll * vec3(17.3, 31.7, 57.1)) - 0.5) * 0.75;
      float wildSpan = dot(wildReach, wildReach) * (0.75 + fract(wildRoll * 7.7) * 0.6);
      if (wildSpan < wildFirst) {
        wildSecond = wildFirst;
        wildFirst = wildSpan;
        wildToward = wildReach;
        wildName = wildRoll;
      } else wildSecond = min(wildSecond, wildSpan);
    }
    float wildOpen = smoothstep(0.5, 0.85, wildMid * 0.6 + wildGrit * 0.25 + fract(wildName * 5.3) * 0.4);
    float wildRim = sqrt(wildSecond) - sqrt(wildFirst);
    float wildBody = smoothstep(0.0, 0.3, wildRim) * wildRock * wildNear;
    wildJoint = (1.0 - smoothstep(0.0, 0.24 + wildFar * 0.004, wildRim + (wildGrit - 0.5) * 0.22)) * wildOpen * wildRock * wildNear;
    normal = normalize(normal + (viewMatrix * vec4(wildToward, 0.0)).xyz * 0.8 * wildBody);
    wildLight *= (1.0 + (fract(wildName * 11.1) - 0.5) * 0.3 * wildBody) * (1.0 - 0.3 * wildJoint);
  }
  float wildUp = dot(normal, wildSky);
  float wildSteep = 1.0 - smoothstep(0.45, 0.85, abs(wildUp));
  float wildRun = cutValue(vec3(wildAt.z * 1.5 + wildAt.x * 0.5, wildAt.y * 0.22 + wildBroad, 3.0) + vec3(0.0, 0.0, wildBroad));
  float wildChannel = smoothstep(0.54, 0.7, wildRun + (wildMid - 0.5) * 0.16) * wildSteep;
  float wildCover = clamp(vColor.b, 0.0, 1.2) + (wildMid - 0.5) * 0.7 + (wildGrit - 0.5) * 0.5 + (wildBroad - 0.5) * 0.3 + wildJoint * 0.35 + smoothstep(0.5, 0.95, wildUp) * 0.22 - wildChannel * 0.12;
  float wildGreen = smoothstep(0.46, 0.64, wildCover) * (1.0 - min(1.0, rockSnow) * 0.4);
  vec3 wildTone = vec3(vColor.r, vColor.g, vColor.g * vColor.g / max(vColor.r, 0.001));
  if (wildGreen < 1.0) {
    if (wildRock * wildNear > 0.0) {
      float wildCrack = 1.0 - smoothstep(0.008, 0.03 + wildFar * 0.0008, abs(cutValue(wildAt * vec3(1.25, 1.75, 1.25) + vec3(1.0, 6.0, 2.0) + (wildGrit - 0.5) * 0.35) - 0.5));
      wildLight *= 1.0 - 0.4 * wildCrack * smoothstep(0.5, 0.68, wildMid * 0.6 + wildBroad * 0.4) * wildRock * wildNear;
      wildLight *= 1.0 + (cutValue(vec3(wildAt.x * 1.5, wildAt.y * 11.0 + wildMid * 5.0, wildAt.z * 1.5)) - 0.5) * 0.5 * wildRock * wildNear;
    }
    float wildAlgae = smoothstep(0.38, 0.66, wildBroad * 0.6 + wildMid * 0.25 + wildRun * 0.2) * (1.0 - 0.6 * wildEarth);
    wildTone = mix(wildTone, vec3(0.034, 0.047, 0.02), wildAlgae * ${fixed(cutLook.wild.algae)});
    if (wildEarth * wildFine > 0.0) {
      float wildThread = 1.0 - smoothstep(0.012, 0.045, abs(cutValue(vec3(wildAt.x * 2.0 + wildAt.z * 3.0, wildAt.y * 0.9 + wildMid * 0.7, 5.0)) - 0.5));
      wildTone = mix(wildTone, vec3(0.085, 0.063, 0.04), wildThread * wildEarth * wildFine * 0.55);
    }
    if (wildEarth * wildNear > 0.0) {
      float wildStone = smoothstep(0.74, 0.8, cutValue(wildAt * 6.0 + vec3(2.0, 0.0, 6.0)) + (wildSand - 0.5) * 0.1) * wildEarth * wildNear;
      wildTone = mix(wildTone, vec3(0.07, 0.066, 0.056), wildStone * 0.7);
    }
    wildTone *= wildLight * (1.0 - ${fixed(cutLook.wild.channel)} * wildChannel) * (1.0 - ${fixed(cutLook.wild.soaked)} * rockWet);
  }
  float wildLeaf = (wildNear * wildGreen > 0.0 ? mix(0.5, cutValue(wildAt * (wildLush ? 13.0 : 17.0) + vec3(4.0, 8.0, 1.0)), wildNear) : 0.5) * 0.6 + wildSand * 0.4;
  vec3 wildDark = wildLush ? vec3(${cutLook.wild.leaf[0].map(fixed).join(', ')}) : vec3(${cutLook.wild.moss[0].map(fixed).join(', ')});
  vec3 wildPale = wildLush ? vec3(${cutLook.wild.leaf[1].map(fixed).join(', ')}) : vec3(${cutLook.wild.moss[1].map(fixed).join(', ')});
  vec3 wildCarpet = mix(wildDark, wildPale, clamp(smoothstep(0.3, 0.72, wildLeaf) * 0.7 + (wildMid - 0.4) * 0.6, 0.0, 1.0)) * (0.75 + wildBroad * 0.5) * (wildLush ? 0.35 + wildMid * 1.3 : 0.6 + wildMid * 0.8) * mix(1.0, clamp(vColor.r / 0.05, 0.6, 1.3), 0.5) * (1.0 - 0.14 * rockWet);
  if (wildFine * (1.0 - wildBlade) > 0.0) {
    float wildStep = 0.03;
    float wildScale = 11.0;
    vec3 wildBump = vec3(
      cutValue((wildAt + vec3(wildStep, 0.0, 0.0)) * wildScale),
      cutValue((wildAt + vec3(0.0, wildStep, 0.0)) * wildScale),
      cutValue((wildAt + vec3(0.0, 0.0, wildStep)) * wildScale)
    ) - cutValue(wildAt * wildScale);
    normal = normalize(normal - (viewMatrix * vec4(wildBump, 0.0)).xyz * mix(0.8, wildLush ? 1.7 : 1.1, wildGreen) * wildFine * (1.0 - wildBlade));
  }
  diffuseColor.rgb = mix(wildTone, wildCarpet, wildGreen);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(vColor.r, vColor.g, vColor.r * 0.42) * (0.8 + wildGrit * 0.4), wildBlade);
  float wildSnow = smoothstep(${rockCap.flat[0].toFixed(2)}, ${rockCap.flat[1].toFixed(2)}, wildUp + (wildMid - 0.5) * 0.2) * min(1.0, rockSnow / ${rockCap.slope.toFixed(2)});
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${rockCap.tone.map(fixed).join(', ')}), wildSnow);
  roughnessFactor = 0.96 - (0.3 * rockWet + 0.12 * wildChannel) * (1.0 - wildGreen) * (1.0 - wildBlade);
}`

const surface = `
vec3 cutFacet = cross(dFdx(vViewPosition), dFdy(vViewPosition));
${overgrown} else if (cutStone) {
  vec3 cutAt = railPosition;
  float cutFar = length(vViewPosition);
  float cutNear = 1.0 - smoothstep(${fixed(cutLook.detail[0])}, ${fixed(cutLook.detail[1])}, cutFar);
  float cutFine = 1.0 - smoothstep(${fixed(cutLook.fine[0])}, ${fixed(cutLook.fine[1])}, cutFar);
  float cutEarth = clamp(railSurface - 2.0, 0.0, 1.0);
  float cutTurf = clamp(railSurface - 3.0, 0.0, 1.0);
  float cutBlade = smoothstep(4.4, 4.9, railSurface);
  float cutBody = 1.0 - cutTurf;
  float cutRock = 1.0 - smoothstep(0.35, 0.75, cutEarth);
  vec3 cutSky = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vec3 cutPlane = cutFacet / max(length(cutFacet), 1e-9);
  normal = normalize(mix(normal, cutPlane, cutBody * mix(0.2, 0.85, cutRock) * cutNear));
  float cutBroad = cutValue(cutAt * 0.5 + vec3(3.0, 5.0, 7.0));
  float cutMid = cutValue(cutAt * 2.0 + vec3(9.0, 1.0, 4.0));
  float cutGrit = mix(0.5, cutValue(cutAt * 9.0), cutNear);
  float cutLight = 0.8 + cutBroad * 0.22 + (cutMid - 0.5) * 0.26 + cutGrit * 0.1;
  float cutUp = dot(normal, cutSky);
  float cutCrack = 0.0;
  if (cutNear * cutBody > 0.0) {
    float cutWarp = cutBroad - 0.5;
    float cutLift = cutAt.y * 1.3 + cutWarp * 2.6 + (cutAt.x + cutAt.z) * 0.0625;
    float cutCourse = floor(cutLift);
    float cutShift = cutCell(vec3(cutCourse, 11.0, 5.0));
    float cutRun = (cutAt.z + cutAt.x * 0.5) * 0.9375 + cutShift * 7.0 + (cutMid - 0.5) * 0.5 + (cutLift - cutCourse) * (cutShift - 0.5) * 1.6;
    float cutBlock = floor(cutRun);
    float cutTone = cutCell(vec3(cutBlock, cutCourse, 7.0));
    float cutWide = 0.025 + cutFar * 0.0016;
    float cutParting = abs(fract(cutLift + 0.5) - 0.5) + (cutMid - 0.35) * 0.06;
    float cutJoint = abs(fract(cutRun + 0.5) - 0.5) + (cutGrit - 0.4) * 0.05;
    float cutOpen = smoothstep(0.5, 0.8, cutCell(vec3(cutBlock, cutCourse, 19.0)) * 0.6 + cutMid * 0.55);
    cutCrack = max(1.0 - smoothstep(0.0, cutWide * 1.7, cutParting), 1.0 - smoothstep(0.0, cutWide, cutJoint)) * cutOpen;
    float cutLean = dot(cutAt, vec3(0.31, 0.42, 0.28125)) + cutBroad * 0.5 + (cutGrit - 0.5) * 0.04;
    float cutSplit = abs(fract(cutLean + 0.5) - 0.5);
    cutCrack = max(cutCrack, (1.0 - smoothstep(0.0, 0.01 + cutFar * 0.0007, cutSplit)) * step(0.55, cutCell(vec3(floor(cutLean + 0.5), cutCourse, 23.0)))) * cutRock * cutNear;
    cutLight *= 1.0 + (cutValue(vec3(cutAt.x * 1.5, cutAt.y * 13.0 + cutMid * 3.0, cutAt.z * 1.5)) - 0.5) * 0.34 * cutRock * cutNear;
    cutLight *= 1.0 + (cutTone - 0.5) * 0.3 * cutRock * cutNear;
    cutLight *= 1.0 - 0.62 * cutCrack;
  }
  float cutRough = 1.0 - smoothstep(10.0, 30.0, cutFar);
  if (cutRough > 0.0) {
    float cutStep = 0.0135;
    vec3 cutBump = vec3(
      cutValue((cutAt + vec3(cutStep, 0.0, 0.0)) * 23.0),
      cutValue((cutAt + vec3(0.0, cutStep, 0.0)) * 23.0),
      cutValue((cutAt + vec3(0.0, 0.0, cutStep)) * 23.0)
    ) - cutValue(cutAt * 23.0);
    normal = normalize(normal - (viewMatrix * vec4(cutBump, 0.0)).xyz * mix(0.35, 0.17, cutEarth) * cutRough * (1.0 - cutBlade));
  }
  float cutSand = mix(0.5, cutValue(cutAt * 27.0), cutFine);
  cutLight *= 0.70 + cutSand * 0.60;
  float cutDrill = (1.0 - smoothstep(1.86, 1.96, railSurface)) * cutNear;
  if (cutDrill > 0.0) {
    float cutHole = fract(cutAt.z * 1.5625 + cutAt.x * 0.5 + (cutBroad - 0.5) * 0.1) - 0.5;
    float cutBore = (1.0 - smoothstep(0.045, 0.085, abs(cutHole))) * cutDrill * smoothstep(0.3, 0.42, cutMid);
    vec3 cutSide = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
    normal = normalize(normal + cutSide * clamp(cutHole * 14.0, -1.0, 1.0) * cutBore);
    cutLight *= 1.0 - 0.3 * cutBore;
  }
  diffuseColor.rgb *= cutLight;
  float cutPebble = smoothstep(0.76, 0.8, cutValue(cutAt * 7.0 + vec3(2.0, 0.0, 6.0)) + (cutSand - 0.5) * 0.12) * cutEarth * cutBody * cutNear;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.45))) + diffuseColor.rgb * 0.55, cutPebble * 0.55);
  float cutSteep = 1.0 - smoothstep(0.35, 0.75, abs(cutUp));
  float cutRunnel = smoothstep(0.56, 0.74, cutValue(vec3(cutAt.x * 1.25, cutAt.y * 0.15, cutAt.z * 1.25) + vec3(1.0, cutBroad * 0.6, 8.0)) + (cutBroad - 0.5) * 0.3);
  float cutDamp = cutRunnel * cutSteep * cutBody * min(1.0, 0.25 + max(rockStreaks, rockWet) * 0.8);
  diffuseColor.rgb *= 1.0 - ${fixed(cutLook.damp)} * cutDamp;
  float cutMoss = smoothstep(0.62, 0.95, cutUp + (cutMid - 0.5) * 0.5 + cutCrack * 0.15) * cutBody * rockMossDepth;
  cutMoss = max(cutMoss, smoothstep(0.56, 0.7, cutBroad * 0.55 + cutMid * 0.25 + cutGrit * 0.2) * cutBody * rockMossDepth * 0.75);
  diffuseColor.rgb = mix(diffuseColor.rgb, rockMossTone * (0.6 + cutGrit * 0.8), cutMoss);
  float cutLichen = (1.0 - smoothstep(0.16, 0.34, cutValue(cutAt * 5.0 + vec3(5.0)) * 0.55 + cutGrit * 0.25 + cutSand * 0.2)) * smoothstep(0.45, 0.6, cutBroad) * cutRock * (1.0 - cutMoss) * cutNear * cutBody * rockLichenCover;
  diffuseColor.rgb = mix(diffuseColor.rgb, rockLichenPale, cutLichen * 0.4);
  float cutDust = smoothstep(0.4, 1.0, cutUp + (cutBroad - 0.5) * 0.3) * rockDustDepth * cutBody;
  diffuseColor.rgb = mix(diffuseColor.rgb, rockDustTone * (0.85 + cutGrit * 0.3), cutDust);
  float cutSnow = smoothstep(${rockCap.flat[0].toFixed(2)}, ${rockCap.flat[1].toFixed(2)}, cutUp + (cutMid - 0.5) * 0.2) * min(1.0, rockSnow / ${rockCap.slope.toFixed(2)});
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${rockCap.tone.map(fixed).join(', ')}), cutSnow);
  roughnessFactor = ${fixed(cutLook.roughness)} - 0.22 * cutDamp * rockWet * cutRock;
}`

const sky = `
if (cutStone) {
  iblIrradiance *= ${fixed(cutLook.sky)};
  radiance *= ${fixed(cutLook.sky)};
}`

export const cutSurfaceShader = { least: '1.5', settle, common, surface, sky } as const
