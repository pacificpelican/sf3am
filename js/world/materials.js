// Shared materials + uniforms for the world. Facade material samples a tile array using per-vertex tile/trim/seed attributes.
import * as THREE from 'three';

export const U = {
  uNight: { value: 0 }, uWet: { value: 0 }, uSky: { value: new THREE.Color(0x9aa8c8) }, uTime: { value: 0 },
};

export function makeFacadeMaterial(tiles) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  m.customProgramCacheKey = () => 'sf3am-facade-v2';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTiles = { value: tiles }; sh.uniforms.uNight = U.uNight; sh.uniforms.uWet = U.uWet; sh.uniforms.uSky = U.uSky;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 trim; attribute vec4 aux; varying vec4 vTrim; varying vec4 vAux; varying vec2 vFUv;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvTrim = trim; vAux = aux; vFUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nprecision highp sampler2DArray;\nuniform sampler2DArray uTiles; uniform float uNight; uniform float uWet; uniform vec3 uSky;\nvarying vec4 vTrim; varying vec4 vAux; varying vec2 vFUv;')
      .replace('#include <color_fragment>', `
      float fGlass = 0.0; float fLit = 0.0; float fEm = 0.0; float fHue = 0.0;
      float tileId = floor(vAux.y * 255.0 + 0.5);
      if (tileId < 254.5) {
        vec2 fuv = fract(vFUv);
        vec2 dx = dFdx(vFUv), dy = dFdy(vFUv);
        vec4 tx = textureGrad(uTiles, vec3(fuv.x, 1.0 - fuv.y, tileId), vec2(dx.x, -dx.y), vec2(dy.x, -dy.y));
        vec3 body = vColor.rgb * (tx.r * 1.08);
        vec3 base = mix(body, vTrim.rgb, tx.g);
        vec3 gcol = mix(vec3(0.025, 0.04, 0.075), uSky * 0.5, 0.5);
        diffuseColor.rgb = mix(base, gcol, tx.b);
        fGlass = tx.b;
        vec2 cell = floor(vFUv - 0.001);
        float hh = fract(sin(dot(cell + vAux.x * 91.7, vec2(12.9898, 78.233))) * 43758.5453);
        fHue = fract(hh * 7.3);
        fLit = step(hh, vAux.z) * tx.b;
      } else {
        diffuseColor.rgb *= vColor.rgb; fEm = vAux.w;
      }
      diffuseColor.rgb *= mix(1.0, 0.8, uWet);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.16, fGlass * 0.8);\nroughnessFactor *= mix(1.0, 0.65, uWet);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += mix(vec3(1.0, 0.58, 0.26), vec3(1.0, 0.82, 0.5), fHue) * (fLit * 1.25 + fEm * 1.6) * uNight;');
  };
  return m;
}

export function makeSolidMaterial(opts = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, ...opts });
  m.customProgramCacheKey = () => 'sf3am-solid-' + (opts.flatShading ? 'f' : 's');
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = U.uWet;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWet;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, 0.82, uWet);');
  };
  return m;
}
