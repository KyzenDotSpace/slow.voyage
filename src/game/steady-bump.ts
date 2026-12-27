import { ShaderChunk } from 'three'

type Triple = readonly [number, number, number]

export const bumpFloor = 1e-24

export const steadyPerturb = /* glsl */ `vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {

		vec3 vSigmaX = dFdx( surf_pos.xyz );
		vec3 vSigmaY = dFdy( surf_pos.xyz );
		float spanX = dot( vSigmaX, vSigmaX );
		float spanY = dot( vSigmaY, vSigmaY );
		if ( spanX <= ${bumpFloor.toExponential()} || spanY <= ${bumpFloor.toExponential()} ) return surf_norm;
		vSigmaX *= inversesqrt( spanX );
		vSigmaY *= inversesqrt( spanY );
		vec3 vN = surf_norm;

		vec3 R1 = cross( vSigmaY, vN );
		vec3 R2 = cross( vN, vSigmaX );

		float fDet = dot( vSigmaX, R1 ) * faceDirection;

		vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
		vec3 bent = abs( fDet ) * surf_norm - vGrad;
		float bentSpan = dot( bent, bent );
		return bentSpan > ${bumpFloor.toExponential()} ? bent * inversesqrt( bentSpan ) : surf_norm;

	}`

const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Triple, b: Triple): Triple => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const scale = (a: Triple, by: number): Triple => [a[0] * by, a[1] * by, a[2] * by]

export function bentNormal(
  across: Triple,
  down: Triple,
  normal: Triple,
  slope: readonly [number, number],
  faceDirection = 1,
): Triple {
  const spanX = dot(across, across)
  const spanY = dot(down, down)
  if (spanX <= bumpFloor || spanY <= bumpFloor) return normal
  const sigmaX = scale(across, 1 / Math.sqrt(spanX))
  const sigmaY = scale(down, 1 / Math.sqrt(spanY))
  const r1 = cross(sigmaY, normal)
  const r2 = cross(normal, sigmaX)
  const det = dot(sigmaX, r1) * faceDirection
  const grade = scale(
    [
      slope[0] * r1[0] + slope[1] * r2[0],
      slope[0] * r1[1] + slope[1] * r2[1],
      slope[0] * r1[2] + slope[1] * r2[2],
    ],
    Math.sign(det),
  )
  const level = Math.abs(det)
  const bent: Triple = [
    level * normal[0] - grade[0],
    level * normal[1] - grade[1],
    level * normal[2] - grade[2],
  ]
  const bentSpan = dot(bent, bent)
  return bentSpan > bumpFloor ? scale(bent, 1 / Math.sqrt(bentSpan)) : normal
}

export function steadyBumps(chunk: string) {
  const start = chunk.indexOf('vec3 perturbNormalArb(')
  if (start < 0 || chunk.includes('bentSpan')) return chunk
  const end = chunk.indexOf('\n\t}', start)
  if (end < 0) return chunk
  return `${chunk.slice(0, start)}${steadyPerturb}${chunk.slice(end + 3)}`
}

export const frameSpan = 1e30

const shippedScale =
  /float det = max\( dot\( T, T \), dot\( B, B \) \);[^}]*?return mat3\( T \* scale, B \* scale, N \);/

const steadyScale = `float frameSpan = dot( T, T ) + dot( B, B );
		if ( frameSpan > 0.0 && frameSpan < ${frameSpan.toExponential()} ) {
			float scale = inversesqrt( max( dot( T, T ), dot( B, B ) ) );
			return mat3( T * scale, B * scale, N );
		}

		return mat3( vec3( 0.0 ), vec3( 0.0 ), N );`

export function steadyFrames(chunk: string) {
  return chunk.replace(shippedScale, steadyScale)
}

const shippedFlat = 'vec3 normal = normalize( cross( fdx, fdy ) );'

const steadyFlat = `vec3 normal = cross( fdx, fdy );
	float flatSpan = dot( normal, normal );
	normal = flatSpan > 0.0 && flatSpan < ${frameSpan.toExponential()} ? normal * inversesqrt( flatSpan ) : normalize( vViewPosition );`

export function steadyFlats(chunk: string) {
  return chunk.replace(shippedFlat, steadyFlat)
}

export function keepBumpsFinite() {
  ShaderChunk.bumpmap_pars_fragment = steadyBumps(ShaderChunk.bumpmap_pars_fragment)
  ShaderChunk.normalmap_pars_fragment = steadyFrames(ShaderChunk.normalmap_pars_fragment)
  ShaderChunk.normal_fragment_begin = steadyFlats(ShaderChunk.normal_fragment_begin)
}
