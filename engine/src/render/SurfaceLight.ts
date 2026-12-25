import * as THREE from 'three';

/**
 * The original's light: every surface is lit by the area ("layer") it belongs to, corner by corner, whatever place Rynn is
 * at (rules: pipeline/ORIGINAL_ENGINE_NOTES.md "Light of the surfaces").
 *
 * - Ground, ceilings and fixed objects bring their light with them: vertex attribute "_light" = colour and the share of it
 *   that has a direction, baked by pipeline/exporter/light.py.
 * - Everything else looks its area up from the place of its own origin: a table of the level's floors (per cell the storeys:
 *   lowest height and area number) and a table of the areas' lights, both read in the vertex shader.
 * - Where neither knows a light (menus, a level without layers) the scene's lights work as before.
 *
 * Lamps and flames are added by the scene's point lights. Our cast shadows take away part of the directed share.
 */
const table = (): THREE.DataArrayTexture => {
  const t = new THREE.DataArrayTexture(new Uint32Array(1), 1, 1, 1);
  return asCells(t);
};

function asCells(t: THREE.DataArrayTexture): THREE.DataArrayTexture {
  t.format = THREE.RedIntegerFormat;
  t.type = THREE.UnsignedIntType;
  t.internalFormat = 'R32UI';
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.unpackAlignment = 4;
  t.needsUpdate = true;
  return t;
}

function asLights(data: Float32Array, rows: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, 3, rows, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

const shared = {
  uPlaceCells: { value: table() },
  uPlaceLights: { value: asLights(new Float32Array(12), 1) },
  /** Cell of the table's corner (x, z), cells per metre, 1 while the level's scene is drawn. */
  uPlaceBox: { value: new THREE.Vector4(0, 0, 0.25, 0) },
};
let known = false;

export interface PlaceTable {
  /** Storeys of every cell, lowest first: height in mm in the lower 20 bits, area number + 1 above; 0 = none. */
  cells: Uint32Array;
  width: number;
  height: number;
  storeys: number;
  minX: number;
  minZ: number;
  /** Per area three RGBA texels: light, ambient (as in the file), direction towards the light. */
  lights: Float32Array;
}

/** The level's areas; null when it has none. */
export function setPlaceTable(t: PlaceTable | null): void {
  shared.uPlaceCells.value.dispose();
  shared.uPlaceLights.value.dispose();
  known = t !== null;
  shared.uPlaceCells.value = t ? asCells(new THREE.DataArrayTexture(t.cells, t.width, t.height, t.storeys)) : table();
  shared.uPlaceLights.value = asLights(t ? t.lights : new Float32Array(12), t ? t.lights.length / 12 : 1);
  if (t) shared.uPlaceBox.value.set(t.minX, t.minZ, 0.25, 0);
}

/** Only the level's own scene uses the table; other scenes keep their own lights. */
export function litByPlace(scene: THREE.Scene): void {
  scene.onBeforeRender = () => {
    shared.uPlaceBox.value.w = known ? 1 : 0;
  };
  scene.onAfterRender = () => {
    shared.uPlaceBox.value.w = 0;
  };
}

/** Every material's shader gets the tables; a material with its own onBeforeCompile must call this too. */
export function placeUniforms(shader: { uniforms: Record<string, THREE.IUniform> }): void {
  Object.assign(shader.uniforms, shared);
}

function patch(chunk: keyof typeof THREE.ShaderChunk, from: string, to: string, last = false): void {
  const text = THREE.ShaderChunk[chunk];
  const at = last ? text.lastIndexOf(from) : text.indexOf(from);
  if (at < 0) throw new Error(`SurfaceLight: ${chunk} has changed in three.js`);
  THREE.ShaderChunk[chunk] = text.slice(0, at) + to + text.slice(at + from.length);
}

THREE.Material.prototype.onBeforeCompile = placeUniforms;

THREE.ShaderChunk.normal_pars_vertex += /* glsl */ `
attribute vec4 _light;
varying vec4 vLit;
uniform highp usampler2DArray uPlaceCells;
uniform highp sampler2D uPlaceLights;
uniform vec4 uPlaceBox;

vec4 lightOfPlace( vec3 origin, vec3 n ) {
	ivec2 cell = ivec2( floor( origin.xz * uPlaceBox.z ) - uPlaceBox.xy );
	ivec3 size = textureSize( uPlaceCells, 0 );
	if ( cell.x < 0 || cell.y < 0 || cell.x >= size.x || cell.y >= size.y ) return vec4( 0.0, 0.0, 0.0, 1.0 );
	int area = 0;
	for ( int i = 0; i < size.z; i ++ ) {
		uint c = texelFetch( uPlaceCells, ivec3( cell, i ), 0 ).r;
		if ( c == 0u || ( area > 0 && float( c & 0xFFFFFu ) * 0.001 > origin.y + 1.0 ) ) break;
		area = int( c >> 20 );
	}
	if ( area == 0 ) return vec4( 0.0, 0.0, 0.0, 1.0 );
	vec3 light = texelFetch( uPlaceLights, ivec2( 0, area - 1 ), 0 ).rgb;
	vec3 ambient = texelFetch( uPlaceLights, ivec2( 1, area - 1 ), 0 ).rgb;
	vec3 towards = texelFetch( uPlaceLights, ivec2( 2, area - 1 ), 0 ).rgb;
	vec3 whole = ambient + light * max( 0.0, dot( n, towards ) );
	float share = 1.0 - dot( ambient, vec3( 1.0 ) ) / max( dot( whole, vec3( 1.0 ) ), 0.001 );
	return vec4( min( whole, vec3( 1.0 ) ), 0.9 * clamp( share, 0.0, 1.0 ) );
}
`;

THREE.ShaderChunk.normal_vertex += /* glsl */ `
vLit = _light;
if ( _light.a > 0.95 && uPlaceBox.w > 0.5 ) {
	#ifdef USE_INSTANCING
		vec3 placeOrigin = ( modelMatrix * instanceMatrix[ 3 ] ).xyz;
	#else
		vec3 placeOrigin = modelMatrix[ 3 ].xyz;
	#endif
	vLit = lightOfPlace( placeOrigin, normalize( ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz ) );
}
`;

THREE.ShaderChunk.normal_pars_fragment += '\nvarying vec4 vLit;\n';

patch('lights_fragment_begin', 'vec3 geometryPosition = - vViewPosition;',
  'bool placeLit = vLit.a < 0.95;\nfloat placeShade = 1.0;\nvec3 geometryPosition = - vViewPosition;');
{
  const text = THREE.ShaderChunk.lights_fragment_begin;
  const from = text.indexOf('getDirectionalLightInfo( directionalLight, directLight );');
  const to = text.indexOf('#pragma unroll_loop_end', from);
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const part = text.slice(from, to);
  if (from < 0 || !part.includes(call)) throw new Error('SurfaceLight: lights_fragment_begin has changed in three.js');
  // The light with a direction is in the surface's own colour already; it stays for the glint on metal.
  const own = part
    .replace('directLight );', 'directLight );\n\t\tfloat placeFull = dot( directLight.color, vec3( 1.0 ) );')
    .replace(call, `if ( placeLit ) {
			placeShade = placeFull > 0.0 ? dot( directLight.color, vec3( 1.0 ) ) / placeFull : 1.0;
			#ifdef STANDARD
				if ( metalnessFactor > 0.0 ) {
					vec3 placeKeep = reflectedLight.directDiffuse;
					${call}
					reflectedLight.directDiffuse = placeKeep;
				}
			#endif
		} else {
			${call}
		}`);
  THREE.ShaderChunk.lights_fragment_begin = text.slice(0, from) + own + text.slice(to);
}
patch('lights_fragment_begin', '#if NUM_LIGHT_PROBE_GRIDS > 0', `if ( placeLit ) {
		irradiance = PI * sRGBTransferEOTF( vec4( vLit.rgb, 1.0 ) ).rgb * ( 1.0 - vLit.a / 0.9 * ( 1.0 - placeShade ) );
	}

	#if NUM_LIGHT_PROBE_GRIDS > 0`);
