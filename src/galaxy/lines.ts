import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  ShaderMaterial,
  Vector2,
} from "three";
import type { Film } from "../data/types";

export interface Line {
  from: number;
  to: number;
  color: string;
  /** 0–1. */
  strength: number;
}

/** Uniform condivise con le stelle: scala e disposizione. */
interface SharedUniforms {
  uMorph: { value: number };
  uViewport: { value: Vector2 };
}

/*
 * WebGL disegna linee larghe un solo pixel, invisibili sui telefoni ad alta densità.
 * Ogni linea è quindi un nastro: quattro vertici allargati in pixel dentro lo shader.
 */
const vertex = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aStartCluster;
  attribute vec3 aEnd;
  attribute vec3 aEndCluster;
  attribute vec2 aCorner; // x: 0 inizio, 1 fine; y: lato -1 o 1
  attribute float aOrder;
  attribute float aStrength;
  attribute vec3 aColor;
  uniform float uMorph;
  uniform vec2 uViewport;
  uniform float uWidth;
  varying float vAlong;
  varying float vSide;
  varying float vStrength;
  varying vec3 vColor;
  const float NEAR = 1.0;
  void main() {
    vec3 a = (modelViewMatrix * vec4(mix(aStart, aStartCluster, uMorph), 1.0)).xyz;
    vec3 b = (modelViewMatrix * vec4(mix(aEnd, aEndCluster, uMorph), 1.0)).xyz;
    float t = aCorner.x;
    // Un estremo dietro la camera va riportato sul piano vicino, o la proiezione si ribalta.
    float ta = 0.0;
    float tb = 1.0;
    if (a.z > -NEAR && b.z > -NEAR) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    if (a.z > -NEAR) ta = (-NEAR - a.z) / (b.z - a.z);
    if (b.z > -NEAR) tb = (-NEAR - a.z) / (b.z - a.z);
    vec4 pa = projectionMatrix * vec4(mix(a, b, ta), 1.0);
    vec4 pb = projectionMatrix * vec4(mix(a, b, tb), 1.0);
    vec2 direction = (pb.xy / pb.w - pa.xy / pa.w) * uViewport;
    float len = length(direction);
    direction = len > 0.001 ? direction / len : vec2(1.0, 0.0);
    vec4 p = t < 0.5 ? pa : pb;
    p.xy += vec2(-direction.y, direction.x) * aCorner.y * uWidth / uViewport * p.w;
    gl_Position = p;
    vAlong = aOrder + mix(ta, tb, t);
    vSide = aCorner.y;
    vStrength = aStrength;
    vColor = aColor;
  }
`;

const fragment = /* glsl */ `
  uniform float uOpacity;
  uniform float uProgress; // quante linee sono già disegnate
  uniform float uOld;      // luce delle linee uscite dalla scia
  uniform float uTrail;    // > 0: solo le ultime restano accese, le altre sono una traccia
  varying float vAlong;
  varying float vSide;
  varying float vStrength;
  varying vec3 vColor;
  void main() {
    if (vAlong > uProgress) discard;
    float soft = 1.0 - vSide * vSide;
    float trail = uTrail > 0.0 ? mix(uOld, 1.0, smoothstep(uTrail, 0.0, uProgress - vAlong)) : 1.0;
    gl_FragColor = vec4(vColor * soft * vStrength * trail * uOpacity, 1.0);
  }
`;

const CORNERS = [
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 1],
];

export type LineMesh = Mesh<BufferGeometry, ShaderMaterial>;

interface LineOptions {
  /** Larghezza in pixel fisici, sfumatura compresa. */
  width: number;
  trail?: number;
  /** true: le linee si disegnano una dopo l'altra; false: tutte insieme. */
  sequential?: boolean;
}

export function createLines(films: Film[], lines: Line[], shared: SharedUniforms, options: LineOptions): LineMesh {
  const data = {
    aStart: [] as number[],
    aStartCluster: [] as number[],
    aEnd: [] as number[],
    aEndCluster: [] as number[],
    aCorner: [] as number[],
    aOrder: [] as number[],
    aStrength: [] as number[],
    aColor: [] as number[],
  };
  const index: number[] = [];
  lines.forEach((line, i) => {
    const [from, to] = [films[line.from]!, films[line.to]!];
    const color = new Color().setStyle(line.color, "").toArray();
    for (const corner of CORNERS) {
      data.aStart.push(...from.position);
      data.aStartCluster.push(...from.clusterPosition);
      data.aEnd.push(...to.position);
      data.aEndCluster.push(...to.clusterPosition);
      data.aCorner.push(...corner);
      data.aOrder.push(options.sequential ? i : 0);
      data.aStrength.push(line.strength);
      data.aColor.push(...color);
    }
    const v = i * 4;
    index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
  });

  const geometry = new BufferGeometry();
  for (const [name, values] of Object.entries(data)) {
    geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), values.length / (lines.length * 4 || 1)));
  }
  geometry.setIndex(index);

  const material = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      ...shared,
      uWidth: { value: options.width },
      uOpacity: { value: 0 },
      uProgress: { value: 1e9 },
      uOld: { value: 0.09 },
      uTrail: { value: options.trail ?? 0 },
    },
    blending: AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    side: 2,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1.5; // sopra il gas, sotto le stelle
  return mesh;
}
