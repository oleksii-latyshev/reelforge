import {
  CanvasTexture,
  DoubleSide,
  type IUniform,
  LinearFilter,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
} from 'three';

export const FONT =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Display', Inter, system-ui, sans-serif";

const unscaled = <T extends Texture>(texture: T): T => {
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  return texture;
};

const opening: Promise<void>[] = [];
const later: (() => Promise<void>)[] = [];

/**
 * A picture for the shaders below, which write its values as they are. Those on the first screen
 * load at once; the others wait for `openingLoaded`.
 */
export function loadTexture(path: string, first = false): Texture {
  const texture = unscaled(new Texture());
  texture.flipY = false; // an ImageBitmap is flipped while it is decoded
  const load = async () => {
    const response = await fetch(`${import.meta.env.BASE_URL}${path}`);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    texture.image = await createImageBitmap(await response.blob(), {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
    texture.needsUpdate = true;
  };
  if (first) opening.push(load());
  else later.push(load);
  return texture;
}

export async function openingLoaded() {
  await Promise.all(opening);
  for (const load of later) {
    load().catch((error: unknown) => console.warn('A picture of the story is missing', error));
  }
}

export type Painter = (g: OffscreenCanvasRenderingContext2D, width: number, height: number) => void;

export function canvasTexture(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  const texture = unscaled(new CanvasTexture(canvas));
  const paint = (painter: Painter) => {
    const g = canvas.getContext('2d');
    if (!g) return;
    painter(g, width, height);
    texture.needsUpdate = true;
  };
  return { texture, paint };
}

/** For three's own materials, which convert colours. */
export function labelTexture(width: number, height: number) {
  const label = canvasTexture(width, height);
  label.texture.colorSpace = SRGBColorSpace;
  return label;
}

const FLAT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

const ROUNDED_BOX = /* glsl */ `
  float box(vec2 p, vec2 halfSize, float radius) {
    vec2 q = abs(p) - halfSize + radius;
    return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - radius;
  }`;

const RELIEF_VERTEX = /* glsl */ `
  uniform sampler2D uDepth;
  uniform float uRelief;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.z += (texture2D(uDepth, uv).r - .12) * uRelief;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  }`;

// uScan 0 to 1 wipes the picture into its depth map from the top, 1 to 2 wipes it back.
const CARD_FRAGMENT = /* glsl */ `
  uniform sampler2D uPicture, uDepth, uScript;
  uniform float uPage, uScan, uRelief, uOpacity;
  varying vec2 vUv;
  ${ROUNDED_BOX}
  void main() {
    float edge = box((vUv - .5) * vec2(1., 1.7778), vec2(.5, .8889), .06);
    float alpha = (1. - smoothstep(-.004, .002, edge)) * uOpacity;
    if (alpha < .02) discard;

    vec3 color = texture2D(uPicture, vUv).rgb;
    float depth = texture2D(uDepth, vUv).r;
    float line = 1. - vUv.y;
    color = mix(color, vec3(pow(depth, .85)), step(line, uScan) * step(uScan - 1., line));
    float beam = smoothstep(.035, 0., abs(line - uScan)) + smoothstep(.035, 0., abs(line - uScan + 1.));
    color += vec3(.25, .6, 1.) * beam * step(.001, uScan) * step(uScan, 1.999);

    float e = .02;
    vec2 slope = vec2(texture2D(uDepth, vUv + vec2(e, 0.)).r, texture2D(uDepth, vUv + vec2(0., e)).r);
    slope = (slope - depth) / e;
    vec3 normal = normalize(vec3(-slope * uRelief * .5, 1.));
    float light = .62 + .46 * clamp(dot(normal, normalize(vec3(-.35, .45, 1.))), 0., 1.);
    color *= mix(1., light, clamp(uRelief * 1.6, 0., 1.));

    gl_FragColor = vec4(mix(color, texture2D(uScript, vUv).rgb, uPage), alpha);
  }`;

const SHADOW_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;
  ${ROUNDED_BOX}
  void main() {
    float d = box((vUv - .5) * vec2(1.6, 2.3778), vec2(.48, .87), .08);
    gl_FragColor = vec4(0., 0., 0., uOpacity * .34 * pow(1. - smoothstep(-.14, .28, d), 2.));
  }`;

// A rounded rectangle cut out of a larger picture; uGhost 1 paints it as an empty slot.
const PIECE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec4 uRect;
  uniform vec2 uSize;
  uniform float uOpacity, uRound, uGhost;
  varying vec2 vUv;
  ${ROUNDED_BOX}
  void main() {
    float edge = box((vUv - .5) * uSize, uSize * .5, uRound);
    float alpha = (1. - smoothstep(-.002, .0006, edge)) * uOpacity;
    if (alpha < .02) discard;
    vec3 color = texture2D(uMap, uRect.xy + vUv * uRect.zw).rgb;
    gl_FragColor = vec4(mix(color, vec3(.86, .87, .89), uGhost), alpha);
  }`;

type Uniforms = Record<string, IUniform>;

export const cardMaterial = (uniforms: Uniforms) =>
  new ShaderMaterial({
    uniforms,
    vertexShader: RELIEF_VERTEX,
    fragmentShader: CARD_FRAGMENT,
    transparent: true,
    side: DoubleSide,
  });

export const shadowMaterial = (uniforms: Uniforms) =>
  new ShaderMaterial({
    uniforms,
    vertexShader: FLAT_VERTEX,
    fragmentShader: SHADOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });

export const pieceMaterial = (uniforms: Uniforms) =>
  new ShaderMaterial({
    uniforms,
    vertexShader: FLAT_VERTEX,
    fragmentShader: PIECE_FRAGMENT,
    transparent: true,
    side: DoubleSide,
  });
