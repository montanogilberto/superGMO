import { ShaderChunk, type Vector3 } from 'three';

/**
 * Fog that starts behind the path instead of at a distance from the camera: the fight is never fogged, however far the camera
 * backs away (upright phones). Thicker near the ground, warmer towards the sun.
 * It reuses the standard `Fog` object: `near` = where it starts behind z = 0, `far` = depth at which it has covered 63%.
 * `bothSides`: also in front of the path, for a camera that stands on it.
 */
export function installDepthFog(sun: Vector3, warmth: readonly [number, number, number], bothSides: boolean): void {
  ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying vec3 vFogWorld;
#endif`;
  // The camera only rotates and moves, so the transposed view matrix undoes it.
  ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogWorld = mvPosition.xyz * mat3(viewMatrix) + cameraPosition;
#endif`;
  ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogNear;
  uniform float fogFar;
  varying vec3 vFogWorld;
#endif`;
  ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  float fogBehind = max(0.0, ${bothSides ? 'abs(vFogWorld.z)' : '-vFogWorld.z'} - fogNear);
  float fogRise = max(0.0, vFogWorld.y - fogBehind * 0.12);
  float fogAmount = 1.0 - exp(-fogBehind / fogFar * mix(0.6, 1.25, exp(-fogRise * 0.35)));
  float fogSun = pow(max(0.0, dot(normalize(vFogWorld - cameraPosition), vec3(${sun.toArray().map((v) => v.toFixed(4)).join(', ')}))), 3.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor + vec3(${warmth.map((v) => v.toFixed(3)).join(', ')}) * fogSun, fogAmount);
#endif`;
}
