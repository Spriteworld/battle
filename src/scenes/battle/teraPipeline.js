import Phaser from 'phaser';
import { EFFECTS } from './assets.js';
import { teraColor } from './teraTypes.js';

/**
 * The Terastallized look: PokeRogue's Tera shader (src/render-nodes/glsl/sprite-frag-shader.frag, AGPL-3.0) as a
 * Phaser 3 post-FX pipeline. It shifts the sprite's hue toward its Tera type's colour, then overlays the tera.png
 * pattern, rainbow-cycled over time. WebGL only; on the canvas renderer `applyTeraLook` does nothing.
 */

/** The post pipeline's name. */
export const TERA_PIPELINE = 'TeraFx';

/** PokeRogue's `fieldScale` uniform: its field is drawn at 6×, which sets how fast the hue cycles across the sprite. */
const FIELD_SCALE = 6;

// The helpers and the tera block are PokeRogue's; the rest maps the post-FX frame back to the sprite's pixels.
const FRAG = `
#define SHADER_NAME TERA_FS
precision mediump float;

uniform sampler2D uMainSampler;
uniform sampler2D uTeraSampler;
uniform vec2 uResolution;
uniform vec4 uSprite;
uniform vec3 uTeraColor;
uniform float uTeraTime;
uniform float uFieldScale;

varying vec2 outTexCoord;

vec3 blendOverlay(vec3 base, vec3 blend) {
  return mix(2.0 * base * blend, 1.0 - 2.0 * (1.0 - base) * (1.0 - blend), step(vec3(0.5), base));
}

float hue2rgb(float f1, float f2, float hue) {
  if (hue < 0.0) hue += 1.0;
  else if (hue > 1.0) hue -= 1.0;
  float res;
  if ((6.0 * hue) < 1.0) res = f1 + (f2 - f1) * 6.0 * hue;
  else if ((2.0 * hue) < 1.0) res = f2;
  else if ((3.0 * hue) < 2.0) res = f1 + (f2 - f1) * ((2.0 / 3.0) - hue) * 6.0;
  else res = f1;
  return res;
}

vec3 rgb2hsl(vec3 color) {
  vec3 hsl;
  float fmin = min(min(color.r, color.g), color.b);
  float fmax = max(max(color.r, color.g), color.b);
  float delta = fmax - fmin;
  hsl.z = (fmax + fmin) / 2.0;
  if (delta == 0.0) {
    hsl.x = 0.0;
    hsl.y = 0.0;
  } else {
    if (hsl.z < 0.5) hsl.y = delta / (fmax + fmin);
    else hsl.y = delta / (2.0 - fmax - fmin);
    float deltaR = (((fmax - color.r) / 6.0) + (delta / 2.0)) / delta;
    float deltaG = (((fmax - color.g) / 6.0) + (delta / 2.0)) / delta;
    float deltaB = (((fmax - color.b) / 6.0) + (delta / 2.0)) / delta;
    if (color.r == fmax) hsl.x = deltaB - deltaG;
    else if (color.g == fmax) hsl.x = (1.0 / 3.0) + deltaR - deltaB;
    else if (color.b == fmax) hsl.x = (2.0 / 3.0) + deltaG - deltaR;
    if (hsl.x < 0.0) hsl.x += 1.0;
    else if (hsl.x > 1.0) hsl.x -= 1.0;
  }
  return hsl;
}

vec3 hsl2rgb(vec3 hsl) {
  vec3 rgb;
  if (hsl.y == 0.0) {
    rgb = vec3(hsl.z);
  } else {
    float f2;
    if (hsl.z < 0.5) f2 = hsl.z * (1.0 + hsl.y);
    else f2 = (hsl.z + hsl.y) - (hsl.y * hsl.z);
    float f1 = 2.0 * hsl.z - f2;
    rgb.r = hue2rgb(f1, f2, hsl.x + (1.0 / 3.0));
    rgb.g = hue2rgb(f1, f2, hsl.x);
    rgb.b = hue2rgb(f1, f2, hsl.x - (1.0 / 3.0));
  }
  return rgb;
}

vec3 blendHue(vec3 base, vec3 blend) {
  vec3 baseHSL = rgb2hsl(base);
  return hsl2rgb(vec3(rgb2hsl(blend).r, baseHSL.g, baseHSL.b));
}

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

void main() {
  vec4 color = texture2D(uMainSampler, outTexCoord);
  if (color.a > 0.0) {
    // Post-FX frames are upside down; uSprite is the sprite's top-left (screen px) and its scale.
    vec2 screenPx = vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uResolution;
    vec2 spritePx = (screenPx - uSprite.xy) / uSprite.zw;
    vec2 teraTexCoord = spritePx / vec2(200.0, 120.0);
    vec3 rgb = color.rgb / color.a;

    vec4 teraCol = texture2D(uTeraSampler, teraTexCoord);
    float floorValue = 86.0 / 255.0;
    vec3 teraPatternHsv = rgb2hsv(teraCol.rgb);
    teraCol.rgb = hsv2rgb(vec3((teraPatternHsv.b - floorValue) * 4.0 + teraTexCoord.x * uFieldScale / 2.0
      + teraTexCoord.y * uFieldScale / 2.0 + uTeraTime * 255.0, teraPatternHsv.b, teraPatternHsv.b));

    rgb = mix(rgb, blendHue(rgb, uTeraColor), 0.625);
    teraCol.rgb = mix(teraCol.rgb, uTeraColor, 0.5);
    rgb = blendOverlay(rgb, teraCol.rgb);

    if (any(lessThan(uTeraColor, vec3(1.0)))) {
      vec3 teraColHsv = rgb2hsv(uTeraColor);
      rgb = mix(rgb, uTeraColor, (1.0 - teraColHsv.g) / 2.0);
    }
    color.rgb = rgb * color.a;
  }
  gl_FragColor = color;
}
`;

let TeraPipeline = null;

/** The pipeline class, made on first use (the Phaser mock in tests has no WebGL pipelines). */
function pipelineClass() {
  const Base = Phaser.Renderer?.WebGL?.Pipelines?.PostFXPipeline;
  if (!Base) return null;
  TeraPipeline ??= class extends Base {
    constructor(game) {
      super({ game, name: TERA_PIPELINE, fragShader: FRAG });
      /** The Tera type's colour, 0–1 per channel. */
      this.teraColor = [1, 1, 1];
    }

    onDraw(target) {
      const s = this.gameObject;
      const frame = this.game.textures.getFrame(EFFECTS.tera.key);
      if (!s || !frame) {
        this.bindAndDraw(target);
        return;
      }
      const cam = s.scene?.cameras?.main;
      const left = s.x - s.displayWidth * s.originX - (cam?.scrollX ?? 0);
      const top = s.y - s.displayHeight * s.originY - (cam?.scrollY ?? 0);
      this.set2f('uResolution', target.width, target.height);
      this.set4f('uSprite', left, top, Math.abs(s.scaleX) || 1, Math.abs(s.scaleY) || 1);
      this.set3f('uTeraColor', ...this.teraColor);
      this.set1f('uTeraTime', (this.game.getTime() % 500000) / 500000);
      this.set1f('uFieldScale', FIELD_SCALE);
      this.set1i('uTeraSampler', 1);
      this.bindTexture(frame.glTexture, 1);
      this.bindAndDraw(target);
    }
  };
  return TeraPipeline;
}

/** Whether the scene draws with WebGL (bitmap masks and the Tera shader need it). */
export function isWebGL(scene) {
  return !!(scene.sys?.game?.renderer ?? scene.game?.renderer)?.gl;
}

/**
 * Give a sprite the Tera look for `type`, or take it off (`type` null). Returns whether the shader is on.
 *
 * @param {Phaser.GameObjects.Image} sprite
 * @param {string|null} type a type key or `STELLAR`
 */
export function applyTeraLook(sprite, type) {
  const scene = sprite.scene;
  const renderer = scene?.sys?.game?.renderer ?? scene?.game?.renderer;
  if (!type) {
    if (sprite.getPostPipeline?.(TERA_PIPELINE)) sprite.removePostPipeline(TERA_PIPELINE);
    return false;
  }
  const cls = renderer?.gl && renderer.pipelines && scene.textures.exists(EFFECTS.tera.key) ? pipelineClass() : null;
  if (!cls) return false;
  if (!renderer.pipelines.postPipelineClasses?.has(TERA_PIPELINE)) renderer.pipelines.addPostPipeline(TERA_PIPELINE, cls);
  let fx = sprite.getPostPipeline(TERA_PIPELINE);
  if (Array.isArray(fx)) fx = fx[0];
  if (!fx) {
    sprite.setPostPipeline(TERA_PIPELINE);
    fx = sprite.getPostPipeline(TERA_PIPELINE);
    if (Array.isArray(fx)) fx = fx[0];
  }
  if (fx) fx.teraColor = teraColor(type);
  return !!fx;
}
