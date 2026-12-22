/** Dimensione in unità del mondo → pixel. Sotto il minimo la stella non rimpicciolisce: si affievolisce. */
const POINT_SIZE = /* glsl */ `
  uniform float uScale; // pixel per unità a distanza 1
  uniform float uMinPx;
  uniform float uMaxPx;
  float pointSize(float worldSize, float depth, out float fade) {
    float px = worldSize * uScale / max(depth, 0.1);
    fade = clamp(px / uMinPx, 0.25, 1.0);
    return clamp(px, uMinPx, uMaxPx);
  }
`;

/** Posizione tra le due disposizioni e visibilità tra il filtro vecchio e il nuovo. */
const TRANSITIONS = /* glsl */ `
  attribute vec3 aCluster;
  attribute float aFrom;
  attribute float aTo;
  uniform float uMorph;
  uniform float uFilter;
  vec3 place() { return mix(position, aCluster, uMorph); }
  float visibility() { return mix(aFrom, aTo, uFilter); }
`;

export const starVertex = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aLight;
  attribute float aKind; // 0 visto, 1 preferito, 2 watchlist
  varying vec3 vColor;
  varying float vLight;
  varying float vKind;
  uniform float uReveal;
  ${POINT_SIZE}
  ${TRANSITIONS}
  void main() {
    vec4 mv = modelViewMatrix * vec4(place(), 1.0);
    float fade;
    gl_PointSize = pointSize(aSize * max(1.0, visibility()), -mv.z, fade);
    gl_Position = projectionMatrix * mv;
    // All'apertura le stelle si accendono dal centro verso l'esterno.
    float on = smoothstep(0.0, 0.35, uReveal * 1.35 - length(position) / 135.0);
    vLight = aLight * fade * on * visibility();
    vColor = aColor;
    vKind = aKind;
  }
`;

export const starFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vLight;
  varying float vKind;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = length(p);
    if (d > 1.0) discard;
    float edge = 1.0 - smoothstep(0.55, 1.0, d);

    if (vKind > 1.5) {
      float ring = smoothstep(0.13, 0.03, abs(d - 0.5));
      gl_FragColor = vec4(vColor * ring * vLight, 1.0);
      return;
    }

    float core = exp(-d * d * 85.0);
    float halo = 0.085 / (d * d * 9.0 + 0.09) * edge;
    vec3 color = mix(vColor, vec3(1.0), 0.5) * core + vColor * halo;

    if (vKind > 0.5) {
      float rays = exp(-abs(p.x) * 34.0) * exp(-abs(p.y) * 3.2)
                 + exp(-abs(p.y) * 34.0) * exp(-abs(p.x) * 3.2);
      color += vColor * rays * edge;
    }
    gl_FragColor = vec4(color * vLight, 1.0);
  }
`;

/** Il gas: grandi macchie tenui nelle stesse posizioni dei film, più dense dove se ne sono visti di più. */
export const gasVertex = /* glsl */ `
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vLight;
  uniform float uReveal;
  uniform float uSize;
  uniform float uGas;
  ${POINT_SIZE}
  ${TRANSITIONS}
  void main() {
    vec4 mv = modelViewMatrix * vec4(place() * vec3(1.0, 0.35, 1.0), 1.0);
    float fade;
    gl_PointSize = pointSize(uSize, -mv.z, fade);
    gl_Position = projectionMatrix * mv;
    // Da vicino il gas svanisce: resterebbe solo nebbia davanti alle stelle.
    vLight = smoothstep(25.0, 130.0, -mv.z) * uReveal * visibility() * uGas;
    vColor = aColor;
  }
`;

export const gasFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vLight;
  uniform float uStrength;
  void main() {
    float d = length(gl_PointCoord * 2.0 - 1.0);
    float a = max(0.0, 1.0 - d);
    gl_FragColor = vec4(vColor * a * a * uStrength * vLight, 1.0);
  }
`;

export const skyVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

/** Nero con un respiro di blu al centro. Il rumore evita le bande visibili nelle sfumature scure. */
export const skyFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float d = length((vUv - vec2(0.5, 0.48)) * vec2(1.0, 1.15));
    vec3 color = mix(vec3(0.022, 0.034, 0.078), vec3(0.0), smoothstep(0.0, 0.62, d));
    float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    gl_FragColor = vec4(color + (noise - 0.5) / 255.0, 1.0);
  }
`;
