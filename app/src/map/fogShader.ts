/**
 * Туман над прихованими гексами (SPEC 8.2, шар 3).
 * Вхід — розмита біла маска гексів; шейдер множить її на дрейфуючий
 * фрактальний шум, тож туман клубочиться, а не стоїть плямою.
 */
export const FOG_FRAGMENT = /* glsl */ `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uTime;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.0, 9.0);
    a *= 0.5;
  }
  return v;
}

void main(void) {
  float mask = texture(uTexture, vTextureCoord).a;
  // Екранні пікселі: туман не «пливе» разом із розміром шару.
  // (uInputSize тут не беремо: у вершинному шейдері він highp, а різна
  // точність однієї uniform у двох шейдерах ламає лінкування в WebGL.)
  vec2 px = gl_FragCoord.xy / 160.0;
  float n = fbm(px + vec2(uTime * 0.05, uTime * 0.02));
  float n2 = fbm(px * 1.7 - vec2(uTime * 0.03, 0.0));
  float density = clamp(0.45 + 0.55 * mix(n, n2, 0.5), 0.0, 1.0);
  // Сутінкові тони, а не біла пелена: туман приглушує невідоме, а не світиться над ним.
  vec3 col = mix(vec3(0.27, 0.31, 0.42), vec3(0.52, 0.56, 0.67), n);
  // Не суцільна стіна: крізь туман ледь видно сорочки гексів.
  float a = mask * density * 0.72;
  finalColor = vec4(col * a, a);
}
`;
