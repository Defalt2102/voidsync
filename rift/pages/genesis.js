/**
 * Genesis: the one way to open that's far too much, on purpose. It breaks everything on all screens, and VoidSync comes out of it as wide as all of them (`everywhere.js`, `src/genesis.js`). Small, it's in the choice of transitions.
 * `t` counts in seconds from the flash:
 *   -1.9 to 0     everything gets dark, from the window outwards
 *   0             one flash
 *   .1 to 1.6     a black hole opens in the middle of the window. Its light is bent the way it really is: every ray is followed around it
 *   .4 to 6       the screen with the window cracks, then the ones beside it, then the ones behind those (`ways`). The pieces tumble in and crumble into sand in the page's colours, which is drawn out into streams and burns up in the disk
 *   6 to 7.4      nothing but deep space, and the hole, turning, while the camera drifts closer
 *   7.4 to 9.9    it shrinks, turns faster and gets hotter, and pulls the stars with it
 *   9.9 to 10.4   dark
 *   10.4 to 13    it bursts, on all screens. For a moment time nearly stands still (`since`), then what flew out winds up into a galaxy
 *   13 to 17      the galaxy turns, slowly, while the camera sinks from above it to its edge
 *   17 to 21.5    the camera dives in, and every star flies to its place in the new page, again from the window outwards
 * Closing it is the same backwards.
 */
export const TIMES = { dark: 1.9, tear: .4, quiet: 6, shrink: 7.4, gone: 9.9, burst: 10.4, land: 17.2, end: 21.5 }
/** At most that many screens take part. */
const MOST = 8
/**
 * How the breaking gets from screen to screen: where it enters each of them, and how far it came until then. It begins at `from` in the screen `first`, and crosses where two of them touch.
 * Screens are left, bottom, right, top. One that touches no other is reached from the nearest.
 */
export function ways(rooms, first = 0, from = [0, 0]) {
  const way = rooms.map(() => null), inside = (x, a, b) => Math.min(b, Math.max(a, x)), gap = (a, b) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]))
  const beside = (a, b) => gap(a, b) < .02 && (Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > .02 || Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > .02)
  way[first] = [...from, 0]
  while (way.includes(null)) {
    let best = null
    for (const touching of [true, false]) {
      for (const [i, a] of rooms.entries()) for (const [j, b] of rooms.entries()) {
        if (!way[i] || way[j] || touching && !beside(a, b)) continue
        const [x, y, far] = way[i], [l, d, r, u] = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])], at = [l <= r ? inside(x, l, r) : inside(x, b[0], b[2]), d <= u ? inside(y, d, u) : inside(y, b[1], b[3])], all = far + Math.hypot(at[0] - x, at[1] - y)
        if (!best || all < best.all) best = { j, at, all }
      }
      if (best) break
    }
    way[best.j] = [...best.at, best.all]
  }
  return { way, longest: Math.max(...rooms.map((r, i) => way[i][2] + Math.max(...[[0, 1], [2, 1], [0, 3], [2, 3]].map(([x, y]) => Math.hypot(r[x] - way[i][0], r[y] - way[i][1]))))) }
}
const num = n => (Number.isInteger(n) ? `${n}.` : String(n))

const between = (n, least, most) => Math.min(most, Math.max(least, n)), ease = x => { x = between(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10) }, ramp = (a, b, x) => ease((x - a) / (b - a))
/** How fast time passes after the burst: at once, then nearly not at all while everything hangs in the air, then on. And how long it's been, measured by that. */
const flows = a => 1 - .88 * ease((a - .12) / .22) * (1 - ease((a - .8) / 1.1)), PASSED = [0]
for (let i = 1; i <= 400; i++) PASSED.push(PASSED[i - 1] + flows((i - .5) / 100) / 100)
const since = a => { if (a <= 0) return 0; if (a >= 4) return PASSED[400] + a - 4; const i = Math.floor(a * 100), k = a * 100 - i; return PASSED[i] * (1 - k) + PASSED[i + 1] * k }
const SHAPED = Math.round(since(TIMES.land - TIMES.burst) * 100) / 100

/* ---------- What all of them know ---------- */

const VERSION = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler3D; precision highp sampler2D;\n'
  // On a graphics card, the power of anything below 0 and the direction of nothing are no numbers, and the glow makes a black square as big as a hand of a single such dot. So here they are 0.
  + 'float sq(float x) { return x * x; }\nvec3 unit(vec3 v) { return v * inversesqrt(max(dot(v, v), 1e-30)); }\nvec2 unit(vec2 v) { return v * inversesqrt(max(dot(v, v), 1e-30)); }\n#define pow(a, b) pow(max(a, 0.), b)\n#define normalize(v) unit(v)\n'
  // And whatever else goes wrong stays where it is.
  + 'float sound(float x) { return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u ? 0. : x; }\nvec4 sound(vec4 c) { return vec4(sound(c.r), sound(c.g), sound(c.b), sound(c.a)); }\n'
const COMMON = `${VERSION}
uniform float t;
uniform vec4 view;      // what this screen shows: left, bottom, width, height. The window's middle is 0, half its height 1
uniform vec2 px;        // and in how many pixels
uniform vec4 area;      // around all screens: left, bottom, right, top
uniform int rooms;      // the screens themselves
uniform vec4 room[8];
uniform vec3 way[8];    // where the breaking enters each, and how far it came until then
uniform float longest;  // its whole way
uniform vec4 hole;      // its radius, how far its disk has turned, how bright and how hot that is
uniform mat3 tilt;      // from the world to the hole's disk
uniform mat3 lean;      // and to the galaxy's
uniform vec2 wide;      // how much the galaxy is widened to fill all screens
uniform vec2 shake;
uniform float back;     // how far the camera went back from where it sees the window as it is
uniform float since;    // seconds since the burst, slower where time nearly stands still
uniform vec2 pan;       // where the camera looks
uniform vec3 pull;      // how much the hole pulls the far stars in, now and a moment ago, and how space ripples
uniform sampler3D grain;
const float D = 2.6, PI = 3.14159265, TEAR = ${num(TIMES.tear)}, BURST = ${num(TIMES.burst)}, LAND = ${num(TIMES.land)}, END = ${num(TIMES.end)};
const vec3 HOLE = vec3(0., 0., 1.4);
#define FAR (D + HOLE.z + back)
const float RG = 2.95;  // the galaxy's radius
float ease(float x) { x = clamp(x, 0., 1.); return x * x * x * (x * (x * 6. - 15.) + 10.); }
float ramp(float a, float b, float x) { return ease((x - a) / (b - a)); }
uvec4 mash(uvec4 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z; v ^= v >> 16u; v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z; return v; }
vec4 rnd(uint a, uint b, uint c) { return vec4(mash(uvec4(a, b, c, a ^ 77u)) >> 8u) / 16777216.; }
vec4 rnd(vec2 c, uint s) { ivec2 i = ivec2(floor(c)); return rnd(uint(i.x + 4096), uint(i.y + 4096), s); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rnd(i, 9u).x, rnd(i + vec2(1, 0), 9u).x, f.x), mix(rnd(i + vec2(0, 1), 9u).x, rnd(i + vec2(1, 1), 9u).x, f.x), f.y); }
// The colour of something that hot: 0 glows dark red, 1 is white, 2 blue.
vec3 heat(float x) {
  vec3 c = mix(vec3(.32, .02, .004), vec3(1., .2, .025), smoothstep(0., .35, x)); c = mix(c, vec3(1., .5, .16), smoothstep(.3, .62, x)); c = mix(c, vec3(1., .82, .58), smoothstep(.55, 1., x));
  return mix(c, vec3(.62, .76, 1.), smoothstep(1.05, 1.9, x));
}
// Whether there's a screen here at all.
bool shown(vec2 c) { for (int i = 0; i < rooms; i++) if (all(greaterThanEqual(c, room[i].xy)) && all(lessThanEqual(c, room[i].zw))) return true; return false; }
// How far the breaking has to go until it's here, from 0 to 1.
float along(vec2 c) {
  float near = 1e6, d = 0.; for (int i = 0; i < rooms; i++) { vec2 q = clamp(c, room[i].xy, room[i].zw); float off = distance(q, c); if (off < near) { near = off; d = way[i].z + distance(q, way[i].xy); } }
  return min(d / longest, 1.);
}
// When it tears here, and when the stars that make the new page arrive.
float tears(vec2 c) { return TEAR + 2.4 * pow(along(c), .78) + .45 * soft(c * 2.3 + 40.); }
// The galaxy's arms wind up while it grows. Then all of it turns slowly the same way, its arms trailing behind.
float twist(float a) { return .12 + .88 * ramp(0., 3.3, a); }
float turned(float a, float r) { return -.3 * a - .3 * (1. - exp(-a * .8)) * (1.2 - r); }
float lands(vec2 q) { return LAND + 2.1 * pow(along(q), .8) + .4 * soft(q * 4.); }
`
const SCREEN = `${VERSION}out vec2 uv; void main() { uv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.); gl_Position = vec4(uv * 2. - 1., 0., 1.); }`

/** Clouds in a block that repeats without a seam. Every cloud, flame and ray of dust is cut from it. */
const GRAIN = `${VERSION}
in vec2 uv; out vec4 o; uniform float z;
uvec3 mash(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 rnd(vec3 c, float n, uint s) { c = mod(c, n); return vec3(mash(uvec3(c) + uvec3(s * 131u, s * 17u, s * 71u)) >> 8u) / 16777216.; }
float hills(vec3 p, float n, uint s) {
  p *= n; vec3 i = floor(p), f = fract(p), w = f * f * f * (f * (f * 6. - 15.) + 10.); float v = 0.;
  for (int k = 0; k < 8; k++) { vec3 o = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1), g = rnd(i + o, n, s) * 2. - 1., m = mix(1. - w, w, o); v += m.x * m.y * m.z * dot(g, f - o); }
  return v;
}
float bubbles(vec3 p, float n, uint s) {
  p *= n; vec3 i = floor(p), f = fract(p); float d = 9.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int k = -1; k <= 1; k++) { vec3 o = vec3(x, y, k), q = o + rnd(i + o, n, s) - f; d = min(d, dot(q, q)); }
  return 1. - min(sqrt(d), 1.);
}
void main() {
  vec3 p = vec3(uv, z);
  float a = hills(p, 4., 1u) + hills(p, 8., 2u) * .5 + hills(p, 16., 3u) * .25 + hills(p, 32., 4u) * .125, b = hills(p, 4., 5u) + hills(p, 8., 6u) * .5 + hills(p, 16., 7u) * .25 + hills(p, 32., 8u) * .125;
  o = vec4(clamp(.5 + a * .78, 0., 1.), clamp(.5 + b * .78, 0., 1.), bubbles(p, 4., 9u) * .6 + bubbles(p, 9., 10u) * .28 + bubbles(p, 18., 11u) * .12, clamp(.5 + hills(p, 16., 12u) * .9 + hills(p, 32., 13u) * .55, 0., 1.));
}`

/** Lays the pictures of the window's parts over each other. */
const LAY = { v: `${VERSION}uniform vec4 at; out vec2 uv; void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); uv = c; gl_Position = vec4((at.xy + c * at.zw) * 2. - 1., 0., 1.); }`, f: `${VERSION}in vec2 uv; out vec4 o; uniform sampler2D part; uniform float swap; void main() { vec4 c = texture(part, uv); o = swap > .5 ? c.bgra : c; }` }

/* ---------- Space, the hole, the burst and the galaxy's clouds ---------- */

const SCENE = `${COMMON}
in vec2 uv; out vec4 o;
uniform float dark, steps; // how bright space is, and how carefully light is followed
float jit;
vec4 clouds(vec3 p) { return textureLod(grain, p, 0.); }
// Deep space: nearly nothing, a few veils of dust very far away.
vec3 space(vec3 d) {
  vec3 q = d; vec4 a = clouds(q * .34 + .17), b = clouds(q * .8 + a.rgb * .16); float band = exp(-sq((d.y * .9 + d.x * .38 + (a.g - .5) * .5) / .3));
  float veil = pow(max(a.r * .62 + b.r * .5 - .42, 0.), 1.6);
  vec3 c = vec3(.0012, .0016, .0042) + mix(vec3(.05, .018, .11), vec3(.012, .05, .12), smoothstep(.35, .65, b.g)) * veil * (.18 + .95 * band) + vec3(.12, .05, .07) * sq(max(b.b - .45, 0.)) * band * .5;
  return c * (1. - .75 * smoothstep(.5, .72, b.g) * band);
}
// The disk around the hole, where a ray crosses it. It's a thin layer with depth: three looks into it, each a little deeper.
vec4 disk(vec3 q, vec3 d, float turns) {
  vec3 sum = vec3(0.); float through = 1.; vec3 dn = normalize(d); float slant = max(abs(dn.y), .12);
  for (int i = 0; i < 3; i++) {
    float lift = (float(i) - 1.) * .11; vec3 at = q + dn * lift * length(q.xz) * .16 / slant; float r = length(at.xz);
    float edge = smoothstep(2.35, 3.1, r) * (1. - smoothstep(6.6, 11.4, r)); if (edge <= 0.) continue;
    vec2 u = at.xz / r; float speed = 5.2 / pow(r, 1.5), T = 7.;
    // It turns faster inside than outside. Two patterns take turns, so it never winds up into threads.
    float k = fract(turns / T), k2 = fract(turns / T + .5), w = abs(2. * k - 1.), a = speed * T * (k - .5), a2 = speed * T * (k2 - .5);
    vec2 u1 = vec2(u.x * cos(a) - u.y * sin(a), u.x * sin(a) + u.y * cos(a)), u2 = vec2(u.x * cos(a2) - u.y * sin(a2), u.x * sin(a2) + u.y * cos(a2));
    float up = float(i) * .07;
    vec4 n = mix(clouds(vec3(u1 * .17, r * .21 + up)), clouds(vec3(u2 * .17 + .4, r * .21 + up)), w), m = mix(clouds(vec3(u1 * .42, r * .63 + up)), clouds(vec3(u2 * .42 + .7, r * .63 + up)), w);
    float body = n.r * .55 + m.r * .45, lines = pow(1. - abs(m.g * 2. - 1.), 2.4), dens = edge * smoothstep(.3, .74, body + .1 * smoothstep(5., 3., r)) * (.45 + 1.1 * lines);
    // The side that comes towards us is brighter and bluer, as it is with real ones.
    vec3 v = vec3(u.y, 0., -u.x); float b = min(sqrt(.5 / max(r - 1., .6)), .62), g = sqrt(1. - b * b) / (1. - b * dot(v, -dn));
    float hot = pow(3. / r, .82) * 1.08 * hole.w * mix(1., g, .55);
    vec3 c = heat(hot * (.72 + .5 * body)) * pow(g, 2.1) * pow(3.2 / r, 1.75) * 1.5;
    c += vec3(.36, .1, .85) * smoothstep(5.8, 9.5, r) * .05;
    float solid = 1. - exp(-dens * 2.1); sum += through * c * dens * 1.15 * hole.z; through *= 1. - solid * .86;
  }
  return vec4(sum, through);
}
// Follows a ray around the hole. Lengths are in its radius.
vec4 gargantua(vec3 ro, vec3 rd, out vec3 bent) {
  int met = 0;
  const float RIM = 15.; bent = rd; vec3 sum = vec3(0.); float through = 1.;
  float along = -dot(ro, rd); vec3 near = ro + rd * along; float b = length(near);
  if (along < 0.) return vec4(0., 0., 0., 1.);
  if (b >= RIM) { bent = normalize(rd - near / b * 2. / b); return vec4(vec3(1., .5, .24) * hole.z * .001 * exp(-(b - RIM) * .1), 1.); }
  float in1 = along - sqrt(RIM * RIM - b * b); vec3 p = ro + rd * max(in1, 0.), v = rd; vec3 turn = cross(p, v); float h2 = dot(turn, turn);
  p += v * jit * .35;
  float pace = 6.6 / steps;
  for (int i = 0; i < 170; i++) {
    float r2 = dot(p, p), r = sqrt(r2);
    if (r < 1.01) { through = 0.; break; }
    if (r > RIM * 1.02 && dot(p, v) > 0.) break;
    float dt = pace * r * (r < 4. ? .8 : 1.1); vec3 a0 = -1.5 * h2 * p / (r2 * r2 * r), np = p + v * dt + a0 * dt * dt * .5; float n2 = dot(np, np); vec3 a1 = -1.5 * h2 * np / (n2 * n2 * sqrt(n2));
    vec3 nv = v + (a0 + a1) * .5 * dt;
    if (p.y * np.y < 0.) { float k = p.y / (p.y - np.y); vec4 s = disk(mix(p, np, k), mix(v, nv, k), hole.y); sum += through * s.rgb * (met++ > 1 ? .12 : 1.); through *= s.a; if (through < .01) break; }
    // Hot gas hangs over it like a haze.
    sum += through * heat(.45 * hole.w + .9 / r) * exp(-abs(p.y) * (2.1 - .08 * r)) * smoothstep(1.4, 3., r) * smoothstep(14., 7., r) * dt / (r * r) * .035 * hole.z;
    p = np; v = nv;
  }
  // The last turns of light around it are thinner than a dot, so the ring they make is drawn by itself.
  float thin = .02 + 1.1 * view.w / px.y * FAR / D / hole.x, ring = (b - 2.62) / thin; float side = dot(normalize(near), normalize(cross(vec3(0., 1., 0.), rd))); sum += vec3(1., .8, .56) * exp(-ring * ring) * .03 / thin * hole.z * (.45 + .75 * pow(.5 + .5 * side, 1.6)) * (met > 0 && through < .2 && met < 2 ? .15 : 1.);
  bent = normalize(v); return vec4(sum, through);
}
// What the star was made of, on its way out: a torn shell of glowing threads, white first, then gold, rose and blue, with fingers that shoot ahead of it.
vec4 blast(vec2 p, float a) {
  float R = 2.9 * (1. - exp(-1.7 * a)) + .22 * a, left = 1. - ramp(1.2, 3.3, a); if (left <= 0.) return vec4(0., 0., 0., 1.);
  vec3 ro = vec3(0., 0., -D - back) - HOLE, rd = normalize(vec3(p, D)); float b = dot(ro, rd), q = b * b - dot(ro, ro) + R * R; if (q <= 0.) return vec4(0., 0., 0., 1.);
  float h = sqrt(q), s0 = max(-b - h, 0.), ds = (-b + h - s0) / 40.; vec3 sum = vec3(0.); float through = 1.; s0 += ds * jit;
  for (int i = 0; i < 40; i++) {
    vec3 u = (ro + rd * (s0 + ds * float(i))) / R; float r = length(u); if (r > 1.) continue; vec3 way = u / max(r, .001);
    // The way out decides most of it, so everything is drawn along the rays it flies on.
    vec4 ray = clouds(way * .62 + .2), tip = clouds(way * 1.7 + .6), big = clouds(u * .3 + .31), n = clouds(u * .62 + (big.rgb - .5) * .34 + way * a * .015), fine = clouds(u * 1.7 + (n.rgb - .5) * .3);
    float reach = .5 + .36 * smoothstep(.3, .72, ray.r) + .26 * sq(smoothstep(.45, .8, tip.b)), k = r / reach; if (k > 1.1) continue;
    float skin = smoothstep(.45, .86, k) * smoothstep(1.08, .94, k), inner = smoothstep(.1, .5, k) * smoothstep(.95, .6, k), front = exp(-sq((k - .97) / .035));
    float t1 = sq(clamp(1. - abs(n.r - .5) * 9., 0., 1.)), t2 = sq(clamp(1. - abs(fine.g - .5) * 8., 0., 1.)), t3 = sq(clamp(1. - abs(big.g - .5 + (fine.r - .5) * .16) * 14., 0., 1.));
    float threads = skin * (t1 * (.4 + fine.r) + t2 * smoothstep(.42, .7, n.b) * .9 + t3 * 1.1) + inner * (t3 * .4 + t1 * t2 * 1.5), body = skin * (.1 + .5 * smoothstep(.4, .75, n.r * .5 + fine.r * .5)) + front * .5 * smoothstep(.35, .7, fine.r), dust = skin * smoothstep(.48, .72, big.r) * smoothstep(.42, .66, fine.b);
    // The heart lights it from within: white there, then gold, and red where it's cooling down.
    float lit = exp(-k * (2. + 1.6 * exp(-a * 2.5))) * 5.2 + .13, warm = clamp(1.5 - k * 1.2 - a * .3 + (n.b - .45) * 1.1, .1, 1.7);
    vec3 far = mix(vec3(1., .16, .3), vec3(.1, .45, 1.), smoothstep(.5, .9, k + (n.g - .5) * .9)), c = mix(heat(warm), far, smoothstep(.12, 1.1, a) * smoothstep(.45, .92, k + (n.b - .5) * .5) * .86);
    float d1 = ds / R * 5.; sum += through * c * (body * .3 + threads * threads * 2.6 + threads * .3) * d1 * lit * (1.5 * exp(-a * 3.6) + .32); through *= exp(-(body * .34 + threads * .2 + dust * 3.2) * d1);
  }
  // What stays in the middle.
  float d = length(ro - rd * dot(ro, rd)) / R; sum += through * mix(vec3(.75, .85, 1.), vec3(1., .72, .45), smoothstep(0., 1.2, a)) * (exp(-d * 11.) * 1.6 + exp(-d * 3.4) * .1) * exp(-a * .8);
  return vec4(sum * left, mix(1., through, left));
}
vec4 galaxy(vec2 p, float a) {
  float born = ramp(.5, 3.1, a), left = 1. - ramp(LAND - .4, LAND + 2.1, t); if (born * left <= 0.) return vec4(0., 0., 0., 1.);
  float size = RG * (.12 + .88 * (1. - exp(-a * 1.15))); vec3 ro = lean * (vec3(0., 0., -D - back) - HOLE), rd = lean * normalize(vec3(p, D)), sum = vec3(0.); float through = 1.;
  const float H = .15; float s0 = (H * sign(ro.y) - ro.y) / rd.y, s1 = (-H * sign(ro.y) - ro.y) / rd.y; if (s1 < s0) { float x = s0; s0 = s1; s1 = x; } if (s1 < 0.) return vec4(0., 0., 0., 1.);
  s0 = max(s0, 0.); float ds = (s1 - s0) / 16.; s0 += ds * jit;
  for (int i = 0; i < 16; i++) {
    vec3 q = ro + rd * (s0 + ds * float(i)); float r = length(q.xz) / size; if (r > 1.25) continue;
    float ang = atan(q.z, q.x) - turned(a, r); vec2 lab = vec2(cos(ang), sin(ang)) * r; vec3 at = vec3(lab.x, q.y * .8, lab.y);
    vec4 big = clouds(at * .3 + .2), n = clouds(at * .85 + (big.rgb - .5) * .22), fine = clouds(at * 2.3 + (n.rgb - .5) * .2);
    float ph = ang - twist(a) * 3.3 * log(r + .035) + (big.r - .5) * 1.25 + (n.g - .5) * .5, two = .5 + .5 * cos(2. * ph), lane = .5 + .5 * cos(2. * ph + 1.05), four = .5 + .5 * cos(4. * ph + 1.6);
    float up = exp(-sq(q.y / (.028 + .035 * exp(-r * 6.)))), far = exp(-r * 2.5) * smoothstep(1.2, .7, r), arms = pow(two, 2.4) + .3 * pow(four, 3.);
    float gas = (.12 + arms * 1.5) * (.25 + 1.5 * pow(n.b, 1.4)) * (.5 + fine.r), knots = smoothstep(.5, .78, fine.b * .55 + n.b * .55) * pow(two, 3.) * smoothstep(.1, .3, r);
    vec3 c = mix(vec3(.2, .3, 1.), vec3(.5, .24, 1.), smoothstep(.3, .7, big.g)); c = mix(vec3(1., .62, .3), c, smoothstep(.06, .42, r));
    float dust = (pow(lane, 5.) * 2. + .35) * smoothstep(.42, .7, n.g * .5 + fine.g * .55) * smoothstep(.05, .2, r) * (1. - smoothstep(.75, 1.1, r));
    sum += through * up * far * (c * gas * 2.5 + vec3(1., .13, .3) * knots * 6.5) * ds * 1.7; through *= exp(-up * dust * ds * 15.);
  }
  // The middle: an old, warm glow, a little longer than wide.
  vec3 near = ro - rd * dot(ro, rd); float d1 = length(near * vec3(1., 1.5, 1.)) / size; sum += (vec3(1., .66, .34) * exp(-d1 * 15.) * 1.5 + vec3(1., .5, .26) * exp(-d1 * 5.) * .16) * mix(through, 1., .5);
  return vec4(sum * born * left, mix(1., through, born * left));
}
void main() {
  vec2 p = view.xy + uv * view.zw - shake; vec3 rd = normalize(vec3(p, D)), bent = rd, sum = vec3(0.); float through = 1.;
  jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + fract(t * 7.3) * .618);
  if (hole.x > .0005) { vec4 g = gargantua(tilt * (vec3(0., 0., -D - back) - HOLE) / hole.x, tilt * rd, bent); sum = g.rgb; through = g.a; bent = transpose(tilt) * bent; }
  // The sky moves with the camera, is drawn towards the hole, and ripples before it all goes.
  float far = length(p); bent.xy += p / max(far, .001) * (pull.x * .5 * exp(-far * .45) + pull.z * .035 * sin(far * 9. - t * 17.) * exp(-far * .55)); bent.xy += pan;
  float a = since;
  if (a > 0.) {
    vec4 g = galaxy(p / wide, a); sum = sum * g.a + g.rgb; through *= g.a;
    vec4 b = blast(p / max(wide.y, min(wide.x, 1.6)), a); sum = sum * b.a + b.rgb; through *= b.a;
  }
  o = sound(vec4(sum + through * space(bent) * dark, through));
}`

/* ---------- The window, in pieces ---------- */

const FALL = `
vec3 spun(vec3 v, vec3 n, float a) { float c = cos(a), s = sin(a); return v * c + cross(n, v) * s + n * dot(n, v) * (1. - c); }
// The window as a sheet: it bends towards the hole, and the flash runs through it as a wave.
vec3 sheet(vec2 c) {
  float d = length(c), pull = ramp(.05, 3., t), front = d - t * 2.5, wave = .05 * sin(front * 17.) * exp(-front * front * 9.) * exp(-t * 1.1) * smoothstep(0., .1, t);
  return vec3(c * (1. - .2 * pull * exp(-d * 1.1)), pull * (.62 * exp(-d * d * 1.2) + .2 * exp(-d * .8)) + wave);
}
// Something's way into the hole: from the sheet down into the plane of the disk, and around, ever faster. s goes from 0 to 1.
vec3 fall(vec3 from, float s, float turns) {
  vec3 n = vec3(tilt[0].y, tilt[1].y, tilt[2].y); float r0 = length(from); vec3 flat1 = normalize(from - dot(from, n) * n + vec3(0., 0., -.02));
  vec3 way = normalize(mix(from / r0, flat1, .97 * smoothstep(0., .6, s))); return spun(way, n, turns * pow(s, 2.1)) * mix(r0, hole.x * 1.02, pow(s, 1.5));
}
// On the screen. What's behind the hole is seen around it.
vec2 seen(vec3 w, out float behind) {
  vec2 p = w.xy * D / max(w.z + D + back, .06); behind = w.z - HOLE.z;
  if (behind > 0. && hole.x > 0.) { float b = length(p) / D, e = 2. * hole.x * behind / (FAR * (D + w.z + back)); p *= .5 * (b + sqrt(b * b + 4. * e)) / max(b, .0001); }
  return p;
}
// Currents: what's close together flows together.
vec3 stream(vec3 p) { vec3 n = textureLod(grain, p * .3 + vec3(.1, .2, t * .018), 0.).rgb - .5; return n + (textureLod(grain, p * .9 + n * .4, 0.).gbr - .5) * .45; }
vec4 clip(vec2 p, float z) { return vec4(((p + shake) - view.xy) / view.zw * 2. - 1., clamp((z + D) / 9., .001, .999) * 2. - 1., 1.); }
`
const PLATES = `const float S = .23;
vec2 plateAt(vec2 q) { return (q + .5 + (rnd(q, 3u).xy - .5) * .95) * S; }
// How long one falls, and where a point of it is on the way, seen from the hole. It tumbles as a whole.
float lasts(vec4 ph) { return 1.9 + .95 * ph.y; }
vec3 axis(vec4 ph) { return normalize(ph.xyz - .5 + .013); }
float roll(vec4 ph, float s) { return (2.2 + 5. * ph.w) * pow(s, 1.35); }
vec3 ride(vec2 c, vec3 p0, vec4 ph, float s, float rolled, float turns, out vec3 way) {
  way = fall(p0 - HOLE, s, turns); return way + spun(sheet(c) - p0, axis(ph), roll(ph, rolled)) * mix(1., clamp(length(way) * .75, .05, 1.), smoothstep(.35, .95, s));
}
// How far it falls until a point of it turns to dust: first where it faces the hole, along a ragged line.
float crumbles(vec2 c, vec2 plate, vec4 ph) {
  float n = textureLod(grain, vec3(c * 1.7, .3), 0.).r * .6 + textureLod(grain, vec3(c * 5.6, .6), 0.).g * .4, away = dot(c - plate, plate) / max(length(plate), .05) / S;
  return .015 + .1 * ph.y + .27 * clamp((n - .5) * 1.5 + .5 + away * .6, 0., 1.);
}
`
const SHARDS = {
  v: `${COMMON}${FALL}${PLATES}
uniform ivec2 tiles;
out vec2 uv; out vec3 wp; out vec2 at; out vec3 state; flat out vec2 which; flat out vec3 face; // behind the hole, how far it fell, since when
void main() {
  int k = gl_VertexID, tile = gl_InstanceID / 3, rank = gl_InstanceID % 3; vec2 cell = vec2(tile % tiles.x, tile / tiles.x), corner = vec2(k == 1 || k == 3 || k == 5 ? 1. : 0., k == 2 || k == 4 || k == 5 ? 1. : 0.), n = vec2(tiles);
  if (k == 3) corner = vec2(0., 1.); if (k == 4) corner = vec2(1., 0.);
  vec2 wide1 = area.zw - area.xy, g = (cell + corner) / n, c = area.xy + g * wide1, mid = area.xy + (cell + .5) / n * wide1; uv = g; wp = face = vec3(0.); at = vec2(0.); state = vec3(0.);
  // It breaks into plates first. A tile on a border is there once for each plate, and the picture is cut along the border.
  vec2 near[3]; float far[3]; for (int i = 0; i < 3; i++) { near[i] = vec2(0.); far[i] = 9.; }
  vec2 pg = floor(mid / S); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 q = pg + vec2(x, y), s = plateAt(q); float d = distance(s, mid);
    if (d < far[0]) { far[2] = far[1]; near[2] = near[1]; far[1] = far[0]; near[1] = near[0]; far[0] = d; near[0] = q; } else if (d < far[1]) { far[2] = far[1]; near[2] = near[1]; far[1] = d; near[1] = q; } else if (d < far[2]) { far[2] = d; near[2] = q; }
  }
  which = near[rank]; vec2 plate = plateAt(which); vec4 ph = rnd(which, 5u); if (far[rank] - far[0] > length(wide1 / n) * 1.1) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float after = t - tears(plate) - ph.x * .3, s = clamp(after / lasts(ph), 0., 1.);
  vec3 way, q = ride(c, sheet(plate), ph, s, s, 4.6 + 4.2 * ph.z, way); face = spun(vec3(0., 0., -1.), axis(ph), roll(ph, s));
  // Before it lets go, it trembles.
  float strain = smoothstep(-.5, 0., after) * step(after, 0.); q.xy += (rnd(which, uint(t * 60.)).xy - .5) * .006 * strain;
  vec3 w = HOLE + q; float behind; vec2 p = seen(w, behind); at = p; wp = q; state = vec3(behind, s, after);
  gl_Position = s >= .4 || w.z < -D - back + .15 ? vec4(2., 2., 2., 1.) : clip(p, w.z);
}`,
  f: `${COMMON}${FALL}${PLATES}
in vec2 uv; in vec3 wp; in vec2 at; in vec3 state; flat in vec2 which; flat in vec3 face; out vec4 o; uniform sampler2D old;
void main() {
  vec2 here = area.xy + uv * (area.zw - area.xy); if (!shown(here)) discard; vec2 own = plateAt(which), pg = floor(here / S); float mine = distance(here, own), border = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 q = pg + vec2(x, y); if (q == which) continue; vec2 s = plateAt(q); border = min(border, dot((s + own) * .5 - here, normalize(s - own))); }
  if (border < 0.) discard;
  float s = state.y, eaten = s > 0. ? s - crumbles(here, own, rnd(which, 5u)) : -1.; if (eaten > 0.) discard;
  float shadow = 2.58 * hole.x * D / FAR; if (state.x > 0. && length(at) < shadow) discard;
  vec3 n = face.z > 0. ? -face : face; float r = length(wp); vec3 base = pow(textureLod(old, uv, 0.).rgb, vec3(2.2)), l = -wp / max(r, .001);
  // Barely lit at first, then by the disk it falls into.
  float lamp = hole.z * smoothstep(0., .4, t) * .5 / (.3 + r * r), facing = .35 + .65 * abs(dot(n, l)), gleam = pow(max(dot(reflect(vec3(0., 0., 1.), n), l), 0.), 18.);
  vec3 c = base * (.05 + .3 * exp(-t * 5.)) + (base * .8 + .01) * vec3(1., .74, .5) * lamp * facing + vec3(1., .72, .45) * gleam * lamp * .16 * smoothstep(0., .06, s);
  // Light comes through the cracks before it breaks, and its edges cool down on the way.
  float opens = smoothstep(-.75, .05, state.z), cools = exp(-max(state.z, 0.) * 1.5), hot = opens * cools; float vein = smoothstep(.25, .7, textureLod(grain, vec3(here * 1.7, .3), 0.).r + opens * .4) * (.25 + 1.7 * sq(textureLod(grain, vec3(here * 3.1, .7), 0.).b * 1.3));
  c += (heat(.9) * exp(-border / .0022) * 3.2 + heat(.5) * exp(-border / .011) * .42 + heat(.25) * exp(-border / .05) * .05) * hot * vein;
  // Where it turns to dust, it glows like burning paper.
  if (s > 0.) c = c * (1. - .75 * exp(eaten / .03)) + (heat(1.05) * exp(eaten / .005) * 2.4 + heat(.5) * exp(eaten / .022) * .55) * smoothstep(0., .05, s);
  o = sound(vec4(c, 1.));
}`,
}

/* ---------- Everything that's a point of light: dust and sparks, then the stars ---------- */

const SPECK = `
uniform sampler2D old, now; uniform float shutter, dpr, many;
out vec2 q; out vec2 len; out vec4 tint; out float kind; // 0 a point, 1 a bright star with spikes, 2 one so near that the lens can't hold it sharp, 3 a grain that also hides what's behind it
// A point that moved is a line, as on a film.
void speck(vec2 a, vec2 b, float w, float z) {
  // Finer than a dot isn't possible, so it gets fainter instead.
  float fine = min(1., w / .6); w = max(w, .6); tint.rgb *= fine * fine; bool grainy = kind > 2.5; if (grainy) tint.a *= fine * fine;
  float one = view.w / px.y; vec2 d = b - a; float l = length(d); if (l > 1.2) { a = b - d / l * 1.2; l = 1.2; } vec2 x = l > one * .2 ? (b - a) / max(l, 1e-6) : vec2(1., 0.), y = vec2(-x.y, x.x);
  int k = gl_VertexID; float u = k == 1 || k == 3 ? 1. : 0., v = k >= 2 ? 1. : -1., r = w * one * 3.;
  vec2 p = u > .5 ? b + x * r + y * v * r : a - x * r + y * v * r; q = vec2(u > .5 ? l + r : -r, v * r) / (w * one); len = vec2(l / (w * one), w);
  float thin = 1. + l / (w * one) * (grainy ? .16 : .42); tint.rgb /= thin; if (grainy) tint.a /= thin;
  gl_Position = tint.a <= 0. || !grainy && dot(tint.rgb, vec3(1.)) < .0004 ? vec4(2., 2., 2., 1.) : clip(p, z);
}
// Out of focus: the same light on a disc of that size. 
void blur(float size, inout float w) { if (size > w * 1.4) { tint.rgb *= pow(w / size, 1.55); w = size / 2.6; kind = 2.; } }
`
const LIGHT = `${COMMON}
in vec2 q; in vec2 len; in vec4 tint; in float kind; out vec4 o; uniform sampler2D scene; uniform float veiled;
void main() {
  // Its trail gets thinner and fainter towards the end, like a comet's.
  float x = max(max(-q.x, q.x - len.x), 0.), long1 = min(1., len.x * .16), head = clamp((q.x + .5) / (len.x + .5), 0., 1.), d2 = x * x + q.y * q.y * mix(1., 1. / (.12 + .88 * head), long1), i = exp(-d2 * 1.15) * mix(1., head * head * 1.5, long1);
  if (kind > 2.5) { o = sound(vec4(tint.rgb * i, min(i * tint.a, 1.))); return; }
  if (kind > 1.5) { float d = sqrt(d2), soft1 = max(.12, 1.2 / len.y); i = smoothstep(2.6, 2.6 - soft1, d) * (.62 + .5 * smoothstep(1.2, 2.45, d)); }
  else if (kind > .5) { vec2 s = abs(vec2(q.x - len.x * .5, q.y)); i = exp(-dot(s, s) * 26.) * 1.6 + (exp(-s.y * s.y * 160. - s.x * 1.9) + exp(-s.x * s.x * 160. - s.y * 1.9)) * .42 + exp(-dot(s, s) * 3.) * .05; i *= smoothstep(3., 1.8, max(s.x, s.y)); }
  i *= mix(1., texture(scene, gl_FragCoord.xy / px).a, veiled);
  o = sound(vec4(tint.rgb * i * tint.a, 0.));
}`
const DUST = `${COMMON}${FALL}${SPECK}
void main() {
  uint id = uint(gl_InstanceID); vec4 h = rnd(id, 1u, 21u), j = rnd(id, 2u, 22u); kind = 0.; tint = vec4(0.); vec3 a, b; float z = 0., w = .34 + .34 * j.w;
  vec2 c = area.xy + h.xy * (area.zw - area.xy);
  if (h.w < .5) {
    // Sparks, thrown at us where it tears.
    float s = shown(c) ? t - tears(c) + .1 - j.x * .35 : 0., life = .5 + 1.1 * j.y * j.y; if (s > 0. && s < life) {
      vec3 v = vec3((vec2(h.z, j.z) - .5) * vec2(1.5, 1.1), -.35 - 1.5 * j.w * j.w) * .9; float s0 = max(s - shutter, 0.);
      vec3 base = sheet(c) - HOLE; b = base + v * (1. - exp(-s * 2.2)) / 2.2 - normalize(base) * s * s * .55; a = base + v * (1. - exp(-s0 * 2.2)) / 2.2 - normalize(base) * s0 * s0 * .55;
      tint = vec4(heat(1.25 - .95 * s / life) * (1. - s / life) * (.5 + 2.6 * pow(j.z, 5.)) * (.6 + .4 * sin(t * 40. * (.5 + j.x) + h.z * 50.)), 1.); w = .4 + .3 * j.z;
      blur(dpr * 9. * max(0., 1.6 / max(b.z + FAR, .2) - 1.), w);
    }
  } else if (hole.x > .01) {
    // On its way around with the disk.
    float r = 2.9 + 11.5 * pow(j.x, 1.6), v = 5.2 / pow(r, 1.5), g = j.y * 2. * PI; mat3 back1 = transpose(tilt); vec3 up = vec3(0., (j.z - .5) * .09 * r * (.3 + j.w), 0.);
    float a1 = g - v * hole.y, a0 = a1 + v * shutter * 1.6; b = back1 * (vec3(cos(a1) * r, 0., sin(a1) * r) + up) * hole.x; a = back1 * (vec3(cos(a0) * r, 0., sin(a0) * r) + up) * hole.x;
    tint = vec4(heat(hole.w * (1.35 - r * .08)) * hole.z * (.06 + 1.1 * pow(j.w, 6.)) * (.65 + .35 * sin(t * (4. + 9. * h.z) + h.x * 60.)) * .7, 1.);
  }
  float ba, bb; vec2 pa = seen(HOLE + a, ba), pb = seen(HOLE + b, bb); float shadow = 2.6 * hole.x * D / FAR;
  if (bb > 0. && length(pb) < shadow || ba * bb < 0. && length(pa - pb) > .1) tint.a = 0.;
  speck(pa, pb, w * (kind > 1.5 ? 1. : dpr), HOLE.z + b.z);
}`
/** What the window's pieces turn into: sand in the colours of the page. */
const GRAINS = `${COMMON}${FALL}${PLATES}${SPECK}
vec2 c, plate; vec3 p0; vec4 ph, h, j; float s0, turns, ends;
// With its plate until that crumbles there, then on its own: some hurry, some stay behind, so each plate is drawn out into a long stream.
vec3 drift(float after, out float s, out float k) {
  float whole = lasts(ph), rest = (1. - s0) * whole, since0 = after - s0 * whole, much = clamp(min(rest * (.75 + 1.15 * h.z), ends) / rest - 1., -.7, .95); s = after / whole; k = 0.;
  if (since0 > 0.) { k = min(since0 / (rest * (1. + much)), 1.); s = s0 + (1. - s0) * (k + much * k * (1. - k)); }
  vec3 way, at = ride(c, p0, ph, s, s0 + .06 * (1. - exp(-max(s - s0, 0.) / .06)), turns + k * k * (h.w - .5) * 1.8, way);
  return at + (stream(way * .55 + ph.xyz * .3 + h.xyz * .07) * 2.9 + (j.xyz - .5) * .16) * k * (1.35 - k) * min(1., length(way) * 1.1);
}
void main() {
  uint id = uint(gl_InstanceID); h = rnd(id, 13u, 61u); j = rnd(id, 14u, 62u); vec2 size = area.zw - area.xy; c = area.xy + h.xy * size; kind = 3.; tint = vec4(0.); q = len = vec2(0.); gl_Position = vec4(2., 2., 2., 1.); if (!shown(c)) return;
  vec2 pg = floor(c / S), own = pg; float best = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = pg + vec2(x, y); float d = distance(plateAt(g), c); if (d < best) { best = d; own = g; } }
  plate = plateAt(own); ph = rnd(own, 5u); float began = tears(plate) + ph.x * .3, after = t - began, s, k, s1, k1; if (after <= 0.) return;
  p0 = sheet(plate); turns = 4.6 + 4.2 * ph.z; s0 = crumbles(c, plate, ph); ends = ${num(TIMES.quiet + .55)} - began - s0 * lasts(ph); vec3 b = drift(after, s, k); if (k <= 0. || k >= 1.) return; vec3 a = drift(max(after - shutter * mix(.4, 1.3, smoothstep(0., .3, k)), 0.), s1, k1);
  float ba, bb; vec2 pa = seen(HOLE + a, ba), pb = seen(HOLE + b, bb); float shadow = 2.6 * hole.x * D / FAR, near = b.z + FAR; if (near < .2 || bb > 0. && length(pb) < shadow || ba * bb < 0. && length(pa - pb) > .1) return;
  { vec2 d = pa - pb; pa = pb + d * min(1., .055 / max(length(d), 1e-6)); }
  // At first in the colour of the page, lit by the disk, a few still glowing. Then they burn up in it.
  vec3 page = pow(textureLod(old, h.xy, 1.).rgb, vec3(2.2)); float r = length(b), lamp = hole.z * .5 / (.3 + r * r), burns = smoothstep(.5, .97, s + (h.w - .6) * .25), one = view.w / px.y;
  vec3 sand = page * (1. + 1.5 * lamp) + vec3(1., .5, .22) * (.02 + .05 * lamp) * (.15 + j.w) + heat(.72) * exp(-k * 22.) * (.12 + 1.3 * j.w * j.w * j.w);
  bool ember = j.w > .74; if (ember) sand += heat(.36 + .5 * h.w) * (.75 + .45 * sin(t * (6. + 16. * h.z) + h.x * 80.)) * (.8 + 9. * pow((j.w - .74) / .26, 6.)) * (1. - .4 * k);
  tint.rgb = mix(sand, (page * .7 + .3) * heat(.3 + burns * 1.05) * (.5 + 2.3 * burns), burns) * (1. - smoothstep(.95, 1., s)); tint.a = (ember ? .3 : .95) * (1. - burns) + .01;
  // As big as the gap to the next one at first, so the page is whole until it's blown away.
  float w = mix(.54 * sqrt(size.x * size.y / (many * 240000.)) / one, (.62 + .5 * h.w * h.w) * dpr, smoothstep(0., .2, k)) * clamp(D / near, .5, 1.8);
  speck(pa, pb, w, HOLE.z + b.z);
}`
const FARSTARS = `${COMMON}${FALL}${SPECK}
uniform float dark;
// Where the hole shows a star: beside it, or again within its ring.
vec2 bends(vec2 p, float pulled, bool again) { float b0 = length(p); p *= 1. - pulled * exp(-b0 * .45); float e = sqrt(2. * hole.x / FAR) * D, b = length(p), s = sqrt(b * b + 4. * e * e); return p / max(b, .0001) * (again ? .5 * (b - s) : .5 * (b + s)); }
void main() {
  uint id = uint(gl_InstanceID); vec4 h = rnd(id / 2u, 3u, 31u), j = rnd(id / 2u, 4u, 32u); bool again = (id & 1u) == 1u; kind = 0.;
  float x0 = view.x - .35, x1 = view.z + .7, y0 = view.y - .35, y1 = view.w + .7; vec2 p = vec2(x0, y0) + mod(h.xy * vec2(x1, y1) - pan * D * (.7 + .6 * j.y), vec2(x1, y1));
  vec2 at = bends(p, pull.x, again), was = bends(p, pull.y, again); float e = sqrt(2. * hole.x / FAR) * D, b = length(p);
  float mag = again ? clamp(sq(e / max(b, .01)), 0., 1.) : 1.; if (again && (hole.x < .01 || length(at) < 2.62 * hole.x * D / FAR)) mag = 0.;
  float big = pow(h.z, 11.); vec3 c = mix(mix(vec3(1., .62, .36), vec3(1., .95, .9), smoothstep(0., .4, j.x)), vec3(.56, .72, 1.), smoothstep(.5, 1., j.x));
  tint = vec4(c * (.07 + .3 * pow(h.w, 3.) + 3. * big) * dark * mag * (.8 + .2 * sin(t * (2. + 6. * j.z) + h.x * 70.)), 1.); speck(was, at, (.4 + .7 * big) * dpr, 5.);
}`
// Dust right in front of the lens. It's never sharp, and shows how the camera moves.
const MOTES = `${COMMON}${FALL}${SPECK}
uniform vec4 fly; // how far the camera flew, now and a moment ago, how visible they are, and whether the galaxy lights them
vec2 near(float f, vec4 h, out float z) { z = 3.1 * fract(h.z - f) + .1; vec2 size = area.zw - area.xy, c = area.xy + size * .5 + (h.xy - .5) * size * 1.4 + (textureLod(grain, vec3(h.xy * 3., t * .014), 0.).rg - .5) * .7; return (c - pan * 1.5) * 2.6 / z; }
void main() {
  uint id = uint(gl_InstanceID); vec4 h = rnd(id, 11u, 51u), j = rnd(id, 12u, 52u); kind = 0.; float z, z0; vec2 b = near(fly.x, h, z), a = near(mix(fly.x, fly.y, .35), h, z0); if (abs(z - z0) > 1.) a = b;
  float size = clamp(abs(1. / z - .36) * 9. * (.5 + j.x), 1., 20.) * dpr, w = dpr, d = length(b);
  vec3 warm = heat(.62 + .4 * j.y) * (.25 + 1.6 * exp(-d * 1.2)) * hole.z, cool = mix(mix(vec3(1., .7, .42), vec3(.55, .42, 1.), smoothstep(.2, .7, j.y)), vec3(.4, .62, 1.), step(.8, j.y));
  tint = vec4(mix(warm, cool, fly.w) * fly.z * smoothstep(.1, .5, z) * smoothstep(3.2, 2.3, z) * (.04 + 6. * pow(j.z, 9.)) * 2.8, 1.); blur(size, w); speck(a, b, w, 0.);
}`
const STARS = `${COMMON}${FALL}${SPECK}
const float SHAPED = ${num(SHAPED)}; // how long after the burst it all begins to go to the page
vec4 h, j; float r, side, up, arrives; vec2 goal; bool stays, ringed;
// Where it is, that many seconds after the burst.
vec2 star(float a, float when, out float away) {
  float grown = .12 + .88 * (1. - exp(-a * (.95 + .4 * h.w))), ang = side + twist(a) * 3.3 * log(r + .035) + turned(a, r) - (h.w - .5) * .06 * a;
  // At first they fly wherever the burst throws them, in jets. Then all of them are carried around the same way, into the galaxy.
  float y = j.x * 2. - 1., k = ramp(.3 + .4 * h.w, 2.7 + .6 * h.z, a), A = ang + (.2 + 2.3 * j.y) * (1. - k); vec3 round = vec3(cos(A), 0., sin(A)), way = normalize(vec3(round.x, y * 1.1, round.z));
  float far = (.25 + 1.9 * pow(j.z, .7)) * (.4 + 1.25 * smoothstep(.32, .72, textureLod(grain, transpose(lean) * way * .62 + .2, 0.).r)) * RG * .82 * (1. - exp(-a * 1.75));
  vec3 w = transpose(lean) * (round * mix(far * length(way.xz), r * RG * grown, k) + vec3(0., mix(way.y * far, up * RG * grown, k), 0.));
  // Some fly in one thin ring first.
  if (ringed) { float f = j.y * 2. * PI; w = transpose(tilt) * vec3(cos(f), y * .012, sin(f)) * (5.2 * (1. - exp(-a * 1.25)) + .5 * a) * (.86 + .14 * pow(j.z, .4)); }
  // Currents carry them, so they flow in threads instead of flying apart evenly.
  vec3 n = textureLod(grain, w * .15 + vec3(.2, a * .012, .4), 0.).rgb - .5; n += (textureLod(grain, w * .42 + n * .3, 0.).gbr - .5) * .3; if (!ringed) w += n * (1.9 * exp(-a * .62) * (1. - exp(-a * 1.6)) + .07);
  away = w.z + FAR; vec2 p = w.xy * D / max(away, .34) * (ringed ? vec2(max(wide.y, min(wide.x, 1.6))) : wide);
  if (stays) return p;
  // To their place in the page they go in streams, each a little arc of its own.
  float e = ramp(arrives - 2.2, arrives, when), swing = -.55 + (textureLod(grain, vec3(goal * .3, .37), 0.).r - .5) * 1.5 + (h.z - .5) * .1; p *= min(1., 2.2 * length(max(abs(area.xy), abs(area.zw))) / length(p)); vec2 d = goal - p;
  return p + d * e + vec2(-d.y, d.x) * swing * sin(PI * e) * (1. - e);
}
void main() {
  uint id = uint(gl_InstanceID); h = rnd(id, 5u, 41u); j = rnd(id, 6u, 42u); vec4 m = rnd(id, 7u, 43u), g = rnd(id, 8u, 44u); float a = since; kind = 0.; tint = vec4(0.);
  if (a <= 0. || t > END) { gl_Position = vec4(2., 2., 2., 1.); return; }
  // Old ones in the middle and the bar, young ones along the arms, the rest between them.
  float gauss = sqrt(-2. * log(max(m.x, 1e-5))) * cos(2. * PI * m.y), gauss2 = sqrt(-2. * log(max(m.x, 1e-5))) * sin(2. * PI * m.y); vec3 c;
  // Where it goes in the page fits where it is in the galaxy: what's outside goes to the edges, and all turn the same way until they're there. So the galaxy as a whole becomes the page.
  goal = area.xy + g.zw * (area.zw - area.xy); vec2 q1 = g.zw * 2. - 1.; float rank = max(abs(q1.x), abs(q1.y)), aim = atan(q1.y, q1.x) + .85; rank = clamp(rank * rank + (h.y - .5) * .1, .001, .999); ringed = h.y > .86 && a < 1.9;
  if (h.x < .2) { r = abs(gauss) * .1 + .004; side = aim + (m.z - .5) * 1.5 - 3.3 * log(r + .035) - turned(SHAPED, r); up = gauss2 * .055 * exp(-r * 4.); c = mix(vec3(1., .5, .2), vec3(1., .8, .55), m.w); }
  else if (h.x < .8) { r = .07 + .98 * pow(rank, .78); float apart = m.z > .74 ? PI * .5 : PI; side = floor((aim - 3.3 * log(r + .035) - turned(SHAPED, r)) / apart + .5) * apart + gauss * (m.z > .74 ? .29 : .17); up = gauss2 * .009; c = mix(vec3(.42, .62, 1.), vec3(.66, .46, 1.), step(.72, g.x)); c = mix(c, vec3(1., .26, .44), step(.94, g.y)); c = mix(vec3(1., .72, .45), c, smoothstep(.06, .36, r)); }
  else { r = min(-log(1. - rank) * .3, 1.45); side = aim + (m.z - .5) * 1.5 - 3.3 * log(r + .035) - turned(SHAPED, r); up = gauss2 * .02; c = mix(vec3(1., .76, .52), vec3(.76, .84, 1.), g.x); }
  stays = !shown(goal) || m.w * 7. - floor(m.w * 7.) < .16; arrives = lands(goal) + .45 * j.w * j.w;
  // Only the bright ones leave a trail.
  float blink1 = shutter * (.3 + .5 * pow(j.w, 30.)) * (1. - .62 * ramp(.3, 1.2, a) * (1. - ramp(3.4, 4.6, a))), z, z0; vec2 b = star(a, t, z), b0 = star(max(a - blink1 * lift1, 0.), t - blink1, z0);
  // Most are fine dust, few are bright.
  float power = .16 + .6 * h.z * h.z * h.z + 11. * pow(j.w, 60.), young = exp(-a * 1.25), blink = .72 + .28 * sin(t * (2.5 + 9. * j.y) + h.z * 90.);
  c = mix(c, heat(1.7 - a * .55 + .5 * j.x), smoothstep(2.6, .2, a)); c *= power * blink * (.42 + .55 * young) * (1. - .8 * exp(-sq((a - .7) / .75))) * smoothstep(0., .05, a) * 2.1 / max(many, .2);
  float w = (.28 + .22 * h.z + .6 * pow(j.w, 46.)) * dpr, e = stays ? 0. : ramp(arrives - 1.9, arrives, t); c *= smoothstep(.25, .8, z) * (1. - e) + e; if (h.y > .86) c *= ringed ? 1.6 * (1. - ramp(.8, 1.85, a)) : ramp(1.95, 3., a);
  if (stays) c *= 1. - ramp(LAND + .4, LAND + 2.4, t);
  else {
    // Each takes on the colour of what it becomes.
    float done = t - arrives; vec3 mine = pow(textureLod(now, vec2(g.z, g.w), 1.5).rgb, vec3(2.2));
    c = mix(c, mine * 1.35 + vec3(.012, .015, .04), e * .93) * (1. + 1.6 * exp(-done * done * 70.)); w = mix(w, .66 * dpr / sqrt(max(many, .15)), e); c *= 1. - smoothstep(0., .4, done);
  }
  if (j.w > .9986 && !stays) { kind = 1.; w = (7. + 12. * h.w) * dpr; c = normalize(c + .02) * (.7 + .9 * h.y) * smoothstep(1.1, 2.6, a) * (1. - ramp(arrives - 1.9, arrives - .9, t)); b0 = b; }
  tint = vec4(c, 1.); if (kind < .5) blur(dpr * 10. * max(0., 1.25 / max(z, .3) - .66) * (1. - e), w); speck(b0, b, w, 0.);
}`.replaceAll('lift1', 'flow').replace('uniform sampler2D old, now;', 'uniform sampler2D old, now; uniform float flow;')

/* ---------- The lens ---------- */

/** Light that falls through between the pieces, and the line bright light draws in a lens. `box` is what the picture shows it's taken from, so it's the same on all screens. */
const RAYS = `${COMMON}
in vec2 uv; out vec4 o; uniform sampler2D from; uniform vec4 box, beams; // how strong, how strong the line, and from how bright on
vec3 look(vec2 p) { vec2 u = (p + shake - box.xy) / box.zw; vec2 in1 = smoothstep(vec2(0.), vec2(.06), u) * smoothstep(vec2(1.), vec2(.94), u); return min(texture(from, u).rgb, 12.) * in1.x * in1.y; }
void main() {
  vec2 p = view.xy + uv * view.zw - shake; float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + fract(t * 7.3) * .618); vec3 sum = vec3(0.), line = vec3(0.);
  if (beams.x > .001) { float w = 1.; for (int i = 0; i < 30; i++) { vec3 c = look(p * (1. - (float(i) + jit) / 30. * .94)); float m = max(c.r, max(c.g, c.b)); sum += c / (1. + m * .8) * w * smoothstep(beams.z, beams.z + 1.6, m); w *= .955; } sum = pow(sum / 30., vec3(1.35)) * vec3(1., .74, .5) * beams.x; }
  if (beams.y > .001) { for (int i = 0; i < 11; i++) { float k = (float(i) + jit) / 11., x = k * k * 2.2 + .01; vec3 c = look(p + vec2(x, 0.)), e = look(p - vec2(x, 0.)); line += (max(c - 1.6, 0.) + max(e - 1.6, 0.)) * exp(-k * 3.2) * (.2 + k); } line = vec3(.34, .5, 1.) * dot(line, vec3(.33)) * beams.y / 11.; }
  o = vec4(sum + line, 1.);
}`
const COPY = `${VERSION}in vec2 uv; out vec4 o; uniform sampler2D from; uniform vec2 one; void main() { vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture(from, uv + vec2(x, y) * one).rgb * float((2 - abs(x)) * (2 - abs(y))); o = vec4(c / 16., 1.); }`
// Light spreads in a lens. Halved again and again, then laid over each other.
const DOWN = `${VERSION}in vec2 uv; out vec4 o; uniform sampler2D from; uniform vec2 one; uniform float first;
vec3 get(float x, float y) { vec3 c = texture(from, uv + vec2(x, y) * one).rgb; return first > .5 ? min(c, 60.) / (1. + max(c.r, max(c.g, c.b)) * .04) : c; }
void main() {
  vec3 a = get(-2., 2.), b = get(0., 2.), c = get(2., 2.), d = get(-2., 0.), e = get(0., 0.), f = get(2., 0.), g = get(-2., -2.), h = get(0., -2.), i = get(2., -2.), j = get(-1., 1.), k = get(1., 1.), l = get(-1., -1.), m = get(1., -1.);
  o = vec4(e * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625 + (j + k + l + m) * .125, 1.);
}`
const UP = `${VERSION}in vec2 uv; out vec4 o; uniform sampler2D from; uniform vec2 one; uniform float much;
void main() {
  vec3 c = texture(from, uv).rgb * 4.; c += (texture(from, uv + vec2(one.x, 0.)).rgb + texture(from, uv - vec2(one.x, 0.)).rgb + texture(from, uv + vec2(0., one.y)).rgb + texture(from, uv - vec2(0., one.y)).rgb) * 2.;
  c += texture(from, uv + one).rgb + texture(from, uv - one).rgb + texture(from, uv + vec2(one.x, -one.y)).rgb + texture(from, uv + vec2(-one.x, one.y)).rgb; o = vec4(c / 16. * much, 1.);
}`
const FILM = `${COMMON}
in vec2 uv; out vec4 o; uniform sampler2D full, glow, beam, scene; uniform vec2 beamed; uniform vec4 burst; // the flash, the burst, how far its ring is, how bright all is
vec3 film(vec3 c) {
  c = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .432951) + .238081);
  return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.);
}
void main() {
  vec2 p = view.xy + uv * view.zw - shake; float d = length(p), a = since; vec2 way = p / max(d, .001), at = uv;
  vec4 n = textureLod(grain, vec3(way * .75, a * .05 + d * .02), 0.), n2 = textureLod(grain, vec3(way * 2.1, .4 + a * .08 - d * .03), 0.);
  // The wave of the burst bends what's behind it.
  float ring = d - burst.z * (1. + (n.g - .5) * .012); if (a > 0. && a < 4.) { float k = ring / (.1 + .05 * a); at += way * k * exp(-k * k) * -.075 * exp(-a * 1.1) / view.zw; }
  float split = (.0006 + .010 * burst.y * exp(-d * .3)) * smoothstep(.1, 1.6, d); vec2 off = way * split / view.zw * 2.;
  vec3 c = vec3(texture(full, at + off).r, texture(full, at).g, texture(full, at - off).b) + texture(glow, at).rgb * .06;
  { vec3 l = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) l += texture(beam, uv + vec2(x, y) * beamed).rgb; c += l / 9.; }
  // One flash: a point, and a line across all screens.
  if (burst.x > .001) c += (vec3(1., .95, .9) * (.05 / (d * d + .004) + .5 * exp(-d * 1.4)) + vec3(.55, .66, 1.) * exp(-abs(p.y) * 60.) * exp(-abs(p.x) * .22) * 8. + vec3(.4, .5, 1.) * exp(-abs(p.y) * 9.) * exp(-abs(p.x) * .5) * .7) * burst.x;
  if (a > 0. && a < 4.) {
    // The burst: light first, then rays, and a wave that runs over all screens.
    float rays = pow(max(n.r * .6 + n2.r * .6 - .18, 0.), 5.) * 9.;
    c += burst.y * (vec3(1., .9, .78) * (.13 / (d * d * 1.6 + .02) + .1 * exp(-d * .5)) + vec3(.3, .2, 1.) * .17 * exp(-d * .35) + mix(vec3(1., .74, .46), vec3(.62, .5, 1.), smoothstep(.2, 1.8, d)) * rays * exp(-d * .42) * 2.2 + vec3(.6, .7, 1.) * exp(-abs(p.y) * 26.) * exp(-abs(p.x) * .16) * 6.);
    float inner = max(-ring, 0.); c += (vec3(.75, .8, 1.) * exp(-inner * 26.) * .5 + vec3(.42, .36, 1.) * exp(-inner * 3.4) * .3) * smoothstep(.012 + .03 * a, 0., ring) * (.35 + 1.3 * n2.r) * exp(-a * 2.6);
    // And one flat ring, where the disk was.
    vec3 up = vec3(tilt[0].y, tilt[1].y, tilt[2].y), eye = vec3(0., 0., -D - back) - HOLE, ray = normalize(vec3(p / max(wide.y, min(wide.x, 1.6)), D)); float far = -dot(eye, up) / dot(ray, up);
    if (far > 0.) {
      vec3 q = eye + ray * far; float R = length(q), e = R - 5.2 * (1. - exp(-a * 1.25)) - .5 * a, w = .03 + .07 * a; vec4 m = textureLod(grain, q / max(R, .01) * 1.9 + vec3(0., R * .05, 0.), 0.), m2 = textureLod(grain, q / max(R, .01) * 5. + vec3(0., R * .12, 0.), 0.); float combed = sq(max(m.r * .55 + m2.g * .6 - .2, 0.)) * 5.;
      // What's behind the cloud is hidden by it.
      c += mix(vec3(1., .62, .34), vec3(.42, .58, 1.), smoothstep(-.7, .05, e)) * (exp(-max(-e, 0.) / w) * smoothstep(w * .5, 0., e) * (.25 + 1.4 * combed) + exp(-max(-e, 0.) * 1.5) * step(e, 0.) * .32 * combed) * (1. - ramp(.4, 1.45, a)) * min(1., far * .4) * 1.5 * (far > FAR ? texture(scene, uv).a : 1.);
    }
  }
  // Darker towards the edges of all screens together, as through a real lens.
  vec2 rim = p / max(max(abs(area.xy), abs(area.zw)), .01); c *= 1. - .42 * smoothstep(.55, 1.5, length(rim)) * ramp(1.5, 4., t) * (1. - ramp(LAND, LAND + 2., t));
  c = film(c * burst.w * 1.35); c = pow(c, vec3(1. / 2.2));
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(t * 11.) * 97., vec2(.06711056, .00583715)))) - .5) * (1.6 + 5. * smoothstep(0., .5, t)) / 255.;
  // How much of what's really there is covered.
  float cover = 1.;
  if (t < 0.) { cover = ease((1. + t / ${num(TIMES.dark)}) * 1.45 - .45 * along(p)) * .93; c = vec3(0.); }
  else if (t > LAND - .1) { float here = t - lands(p) - .02, k = ease(here / .45); cover = 1. - k; c = c * cover + vec3(.4, .4, .95) * exp(-sq((here - .08) / .12)) * .13; }
  o = vec4(clamp(c, 0., 1.), 1.); o.a = max(cover, max(o.r, max(o.g, o.b)));
}`

/* ---------- The machine ---------- */

/** From the best to the plainest: how fine the scene is, how fine the rest, how carefully light is followed, how many stars, how much dust, into how many grains the pieces fall apart, how many stars far away, how much dust on the lens, how many pieces, and pixels at most. */
const LEVELS = [
  { scene: 1, full: 1, steps: 140, stars: 460_000, dust: 52_000, grains: 560_000, far: 11_000, motes: 1300, tiles: 9000, most: 6e6 },
  { scene: .7, full: 1, steps: 120, stars: 330_000, dust: 38_000, grains: 400_000, far: 8000, motes: 900, tiles: 8000, most: 4e6 },
  { scene: .5, full: 1, steps: 100, stars: 200_000, dust: 25_000, grains: 260_000, far: 6000, motes: 600, tiles: 7000, most: 2.6e6 },
  { scene: .4, full: .8, steps: 80, stars: 95_000, dust: 12_000, grains: 120_000, far: 3500, motes: 320, tiles: 5500, most: 1.6e6 },
  { scene: .34, full: .6, steps: 64, stars: 42_000, dust: 5500, grains: 48_000, far: 2000, motes: 140, tiles: 4000, most: 8e5 },
]
/** Turned around x, then around z, as rows. */
const turn = (rx, rz) => { const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(rz), s = Math.sin(rz); return [c, a * -s, b * -s, s, a * c, b * c, 0, -b, a] }
/** What the camera does. How much the far stars are pulled in, and how far it flew through the dust on its lens. */
const pulls = t => { const { gone, burst } = TIMES, a = t - burst; return a < 0 ? .5 * between((t - gone + 1.5) / 1.5, 0, 1) ** 3 : .5 * Math.exp(-a * 7) - .16 * Math.exp(-a * 1.6) * (1 - Math.exp(-a * 9)) }
const flies = t => { const { shrink, gone, burst, land } = TIMES, a = since(t - burst); return .022 * t + .16 * ramp(1, shrink, t) - .3 * between((t - shrink) / (gone - shrink), 0, 1) ** 3 + (a > 0 ? .85 * (1 - Math.exp(-a * 1.5)) - .3 * ramp(1, 4.5, a) : 0) + .8 * ramp(land - .6, land + 3.2, t) }
/** What changes with time and is the same everywhere. */
function moment(t, shutter = 1 / 70) {
  const T = TIMES, x = between((t - T.shrink) / (T.gone - T.shrink), 0, 1), real = t - T.burst, a = since(real), pop = between((t - .1) / 1.5, 0, 1)
  // It comes with a little too much, and settles.
  const size = t < .1 || t >= T.gone ? 0 : .27 * (1 - Math.exp(-pop * 5.5) * Math.cos(pop * 7.5)) * (1 + .1 * ramp(3, 6, t)) * (1 - (x * .35 + .65 * x * x * (3 - 2 * x))) ** 1.15
  const spin = t * 1.05 + 9 * x ** 3 * (T.gone - T.shrink) / 3, bright = ramp(.15, 1.4, t) * (.55 + .85 * ramp(1.6, 3.4, t) - .5 * ramp(4.6, 5.8, t) + 2.6 * x * x) * (1 - ramp(T.gone - .16, T.gone, t))
  const flash = t < 0 ? 0 : t < .035 ? t / .035 : Math.exp(-(t - .035) * 15), burst = real < 0 ? 0 : real < .05 ? real / .05 : Math.exp(-(real - .05) * 3.4) * .26 + Math.exp(-(real - .05) * 10) * 1.6
  const dark = (.3 * ramp(.1, 1.6, t) + .7 * ramp(3.4, 5.6, t)) * (1 - .93 * ramp(T.gone - .5, T.gone + .1, t) * (real < 0 ? 1 : 0)) * (real > 0 ? .85 : 1), hit = real > 0 ? Math.exp(-real * 2.4) : 0, rumble = x ** 3 * .006 * (t < T.gone ? 1 : 0), much = hit * .055 + rumble + (t > .02 && t < .6 ? .008 * Math.exp(-t * 7) : 0)
  return {
    hole: [size, spin, bright, 1 + .75 * x * x], dark, since: a, flow: real > 0 ? flows(real) : 1, shutter,
    // After the burst the eye needs a moment to see again.
    burst: [flash, burst, a > 0 ? 7.5 * (1 - Math.exp(-a * .75)) + a * .6 : 0, real > 0 ? 1 - .38 * Math.exp(-real * 1.1) : 1],
    shake: [much * (Math.sin(t * 71) + .6 * Math.sin(t * 113 + 2)), much * (Math.sin(t * 83 + 1) + .6 * Math.sin(t * 127))],
    // It drifts closer to the hole, is thrown back by the burst, retreats until the whole galaxy is there, and dives into it.
    back: real < 0 ? -.62 * ramp(1.4, T.shrink + .4, t) - .25 * x * x : -1.05 * (1 - ramp(1, 4.4, a)) + .12 * ramp(4, 7, a) - 1.25 * ramp(T.land - .5, T.land + 3.2, t),
    pan: [.016 * t + .16 * ramp(T.burst + .8, T.land + 1, t), .05 * Math.sin(t * .31) - .1 * ramp(T.burst + 1, T.land + 1, t)], pull: [pulls(t), pulls(Math.max(0, t - shutter)), real < 0 ? x * x : 0],
    fly: [flies(t), flies(t - shutter), .2 * ramp(.8, 2.5, t) + .5 * ramp(4.5, 6.5, t) * (1 - ramp(T.gone - .6, T.gone, t)) * (real < 0 ? 1 : 0) + (real > 0 ? .5 * ramp(.5, 2.2, real) * (1 - ramp(T.land + .8, T.land + 2.6, t)) - .2 * (1 - ramp(.5, 2.2, real)) : 0), real > 0 ? 1 : 0],
    beams: [real < 0 ? 1.1 * ramp(.3, 1.6, t) * (1 - .6 * ramp(4.6, 6.2, t)) + 1.5 * x * x : .9 * Math.exp(-a * .7) + .12, .5 + .5 * x + (real > 0 ? -.2 : 0), real < 0 ? .5 : .9, 0],
    // The hole: from a little above to nearly its edge. The galaxy: from above it down to its edge, too.
    tilt: turn(-.3 + .175 * ramp(.6, 6.6, t) - .2 * ramp(T.shrink, T.gone, t), .2 + .016 * t), lean: turn(-1.24 + .66 * ramp(1.2, 6.4, a) + .1 * ramp(T.land, T.end, t), .16 - .1 * ramp(1, 7, a)),
  }
}

/** What of the space around the hole gives the rays: left, bottom, width, height. */
const BOX = [-2.2, -1.3, 4.4, 2.6]
/** Draws it on a canvas. Null where the graphics card can't. */
export function genesis(canvas, { level = 1, keep = false } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: keep })
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null
  const beside = gl.getExtension('KHR_parallel_shader_compile'), made = {}
  const make = (name, v, f) => { const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([type, text]) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); return s }); gl.linkProgram(p); const at = {}; made[name] = { p, parts, at: n => (at[n] ??= gl.getUniformLocation(p, n)) } }
  for (const [n, v, f] of [['grain', SCREEN, GRAIN], ['lay', LAY.v, LAY.f], ['scene', SCREEN, SCENE], ['shards', SHARDS.v, SHARDS.f], ['far', FARSTARS, LIGHT], ['grains', GRAINS, LIGHT], ['dust', DUST, LIGHT], ['motes', MOTES, LIGHT], ['stars', STARS, LIGHT], ['rays', SCREEN, RAYS], ['copy', SCREEN, COPY], ['down', SCREEN, DOWN], ['up', SCREEN, UP], ['film', SCREEN, FILM]]) make(n, v, f)
  gl.bindVertexArray(gl.createVertexArray())
  const texture = (w, h, format, { mips = false, near = false } = {}) => {
    const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, format, w, h)
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : near ? gl.NEAREST : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    return x
  }
  const target = (w, h, format = gl.RGBA16F, o) => { const x = texture(w, h, format, o), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0); return { x, f, w, h, gone() { gl.deleteFramebuffer(f); gl.deleteTexture(x) } } }
  const into = o => { gl.bindFramebuffer(gl.FRAMEBUFFER, o?.f ?? null); gl.viewport(0, 0, o?.w ?? canvas.width, o?.h ?? canvas.height) }
  const put = (unit, x, kind = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, x) }
  let on = null, grain = null, all = null, old = null, now = null, where = null, k = 1
  const use = name => { on = made[name]; gl.useProgram(on.p) }, f1 = (n, v) => gl.uniform1f(on.at(n), v), f2 = (n, a, b) => gl.uniform2f(on.at(n), a, b), i1 = (n, v) => gl.uniform1i(on.at(n), v)
  const blank = () => { const o = target(1, 1, gl.RGBA8); gl.clearColor(.04, .03, .07, 1); gl.clear(gl.COLOR_BUFFER_BIT); return o }
  function sizes() {
    all?.gone()
    const L = LEVELS[level], W = canvas.width, H = canvas.height, /* All screens share the graphics card. */ s = Math.min(L.full, Math.sqrt(L.most / (where?.screens ?? 1) ** .6 / (W * H))), w = Math.max(2, Math.round(W * s)), h = Math.max(2, Math.round(H * s)), z = L.scene, scene = target(Math.max(2, Math.round(w * z)), Math.max(2, Math.round(h * z))), full = target(w, h), depth = gl.createRenderbuffer()
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
    const glow = []; for (let a = w >> 1, b = h >> 1; glow.length < 7 && Math.min(a, b) >= 4; a >>= 1, b >>= 1) glow.push(target(a, b, gl.R11F_G11F_B10F))
    // With several screens, the light around the hole is drawn once more, small, for all of them to take their rays from.
    const beam = target(Math.max(2, w >> 2), Math.max(2, h >> 2), gl.R11F_G11F_B10F), over = (where?.rooms.length ?? 1) > 1 ? target([448, 400, 352, 288, 240][level], [264, 236, 208, 170, 142][level]) : null
    all = { scene, full, glow, beam, over, s, gone() { for (const x of [scene, full, beam, ...glow]) x.gone(); over?.gone(); gl.deleteRenderbuffer(depth) } }
  }
  function cloud() {
    const N = 96, f = gl.createFramebuffer(); grain = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, grain); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, N, N, N)
    for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_3D, a, b)
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, N, N); use('grain'); gl.disable(gl.BLEND)
    for (let i = 0; i < N; i++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, grain, 0, i); f1('z', (i + .5) / N); gl.drawArrays(gl.TRIANGLES, 0, 3) }
    gl.deleteFramebuffer(f)
  }
  /** What's the same for all drawings. */
  function common(name, m, t, w, h, view = where.view) {
    use(name); put(0, grain, gl.TEXTURE_3D); i1('grain', 0); f1('t', t); f2('px', w, h); gl.uniform4f(on.at('view'), ...view); gl.uniform4f(on.at('area'), ...where.area); i1('rooms', where.rooms.length); gl.uniform4fv(on.at('room'), where.rooms.flat()); gl.uniform3fv(on.at('way'), where.way.flat()); f1('longest', where.longest); gl.uniform4f(on.at('hole'), ...m.hole)
    gl.uniformMatrix3fv(on.at('tilt'), false, m.tilt); gl.uniformMatrix3fv(on.at('lean'), false, m.lean); f2('wide', ...where.wide); f2('shake', ...m.shake); f1('back', m.back); f1('since', m.since); f2('pan', ...m.pan); gl.uniform3f(on.at('pull'), ...m.pull)
  }
  const it = {
    gl, get level() { return level }, set level(n) { n = between(n, 0, LEVELS.length - 1); if (n !== level) { level = n; if (all) sizes() } },
    /** How long each part took to prepare, for the tests. */
    times: {},
    async ready() {
      const from = performance.now(), left = () => Object.entries(made).filter(([n, m]) => !(n in it.times) && (gl.getProgramParameter(m.p, beside.COMPLETION_STATUS_KHR) ? (it.times[n] = Math.round(performance.now() - from), false) : true))
      while (beside && !gl.isContextLost() && left().length) await new Promise(r => setTimeout(r, 12))
      for (const [n, m] of Object.entries(made)) if (!gl.getProgramParameter(m.p, gl.LINK_STATUS)) throw new Error(`${n}: ${m.parts.map(s => gl.getShaderInfoLog(s)).join(' ')} ${gl.getProgramInfoLog(m.p)}`)
      if (!grain) { cloud(); old = blank(); now = blank() }
    },
    /** `view` is this screen, `window` the program's window, `screens` all of them, with the number `first` the one the window is on. Everything in the same measure, with y down. */
    place({ view, window: c, screens = [view], first = 0, k: scale = 1 }) {
      const u = Math.min(c.height, c.width / 1.35) / 2, cx = c.x + c.width / 2, cy = c.y + c.height / 2, at = r => [(r.x - cx) / u, -(r.y + r.height - cy) / u, r.width / u, r.height / u], all1 = [screens[first], ...screens.filter((_, i) => i !== first)].slice(0, MOST), rooms = all1.map(r => { const [x, y, w, h] = at(r); return [x, y, x + w, y + h] })
      const area = [Math.min(...rooms.map(r => r[0])), Math.min(...rooms.map(r => r[1])), Math.max(...rooms.map(r => r[2])), Math.max(...rooms.map(r => r[3]))], W = Math.max(-area[0], area[2]), H = Math.max(-area[1], area[3])
      where = { view: at(view), area, rooms, ...ways(rooms), wide: [Math.max(1, W / 1.78), Math.max(1, H / 1.05)], screens: rooms.length }; k = scale
      canvas.width = Math.round(view.width * scale); canvas.height = Math.round(view.height * scale); sizes()
    },
    /** All screens as they were, or the page as wide as they are. Its parts, from the back to the front: where each is in it, from 0 to 1, and its picture, with four bytes a pixel or as something to draw. */
    picture(which, parts, width, height) {
      const s = Math.min(1, 4096 / Math.max(width, height)), o = target(Math.max(1, Math.round(width * s)), Math.max(1, Math.round(height * s)), gl.RGBA8, { mips: true })
      into(o); gl.clearColor(.03, .03, .04, 1); gl.clear(gl.COLOR_BUFFER_BIT); use('lay'); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST)
      for (const p of parts) {
        const x = gl.createTexture(); put(0, x); for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b)
        // Pictures begin at the top, this begins at the bottom.
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !p.data); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !p.data)
        if (p.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, p.width, p.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, p.data); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.source)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
        i1('part', 0); f1('swap', p.data ? 1 : 0); const [a, b, w, h] = p.at; gl.uniform4f(on.at('at'), a, p.data ? 1 - b : 1 - b - h, w, p.data ? -h : h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.deleteTexture(x)
      }
      put(0, o.x); gl.generateMipmap(gl.TEXTURE_2D)
      if (which === 'old') { old?.gone(); old = o } else { now?.gone(); now = o }
    },
    draw(t) {
      const L = LEVELS[level], m = moment(t), { scene, full, glow, beam, over } = all, a = t - TIMES.burst, dpr = Math.max(.62, full.h / where.view[3] / 440)
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST)
      if (t >= 0) {
        into(scene); common('scene', m, t, scene.w, scene.h); f1('dark', m.dark); f1('steps', L.steps); gl.drawArrays(gl.TRIANGLES, 0, 3)
        into(full); use('copy'); put(1, scene.x); i1('from', 1); { const far = L.scene < 1 ? a > 0 ? 1 : .5 : a > 0 ? .5 : 0; f2('one', far / scene.w, far / scene.h) } gl.drawArrays(gl.TRIANGLES, 0, 3); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT)
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
        const lights = (name, n, veiled) => { common(name, m, t, full.w, full.h); put(1, scene.x); i1('scene', 1); put(2, old.x); i1('old', 2); put(3, now.x); i1('now', 3); f1('veiled', veiled); f1('shutter', m.shutter); f1('flow', m.flow); if (name === 'motes') gl.uniform4f(on.at('fly'), ...m.fly); f1('dpr', dpr); f1('many', n / 240_000); if (name === 'far') f1('dark', m.dark * (a > 0 ? 1 - .5 * ramp(1, 3, a) : 1)); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n) }
        lights('far', L.far * 2, 1)
        const pieces = (o, view) => { common('shards', m, t, o.w, o.h, view); put(2, old.x); i1('old', 2); const [x0, y0, x1, y1] = where.area, y = Math.max(8, Math.round(Math.sqrt(L.tiles * (y1 - y0) / (x1 - x0)))), x = Math.round(L.tiles / y); gl.uniform2i(on.at('tiles'), x, y); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, x * y * 3) }
        if (t < TIMES.quiet + .6) { gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); pieces(full); gl.enable(gl.BLEND); gl.depthMask(false) }
        if (t < TIMES.quiet + .6) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); lights('grains', L.grains, 0); gl.blendFunc(gl.ONE, gl.ONE) }
        if (t < TIMES.gone) lights('dust', L.dust, 0)
        gl.depthMask(true); gl.disable(gl.DEPTH_TEST); if (a > 0) lights('stars', L.stars, .8); if (t < TIMES.land + 2.8) lights('motes', L.motes, 0)
        gl.disable(gl.BLEND); let from = full
        use('down'); i1('from', 1); for (const g of glow) { into(g); put(1, from.x); f2('one', 1 / from.w, 1 / from.h); f1('first', from === full ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); from = g }
        const box = over ? BOX : where.view; let light = glow[1] ?? glow[0]
        if (over) { light = over; into(over); common('scene', m, t, over.w, over.h, BOX); f1('dark', 0); f1('steps', 60); gl.drawArrays(gl.TRIANGLES, 0, 3); if (t < TIMES.quiet + .6) pieces(over, BOX) }
        into(beam); common('rays', m, t, beam.w, beam.h); put(1, light.x); i1('from', 1); gl.uniform4f(on.at('box'), ...box); gl.uniform4f(on.at('beams'), ...m.beams); gl.drawArrays(gl.TRIANGLES, 0, 3)
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use('up'); i1('from', 1); for (let i = glow.length - 1; i > 0; i--) { into(glow[i - 1]); put(1, glow[i].x); f2('one', 1 / glow[i].w, 1 / glow[i].h); f1('much', .92); gl.drawArrays(gl.TRIANGLES, 0, 3) }
        gl.disable(gl.BLEND)
      }
      into(null); common('film', m, Math.min(t, TIMES.end), canvas.width, canvas.height); put(1, full.x); i1('full', 1); put(2, glow[0].x); i1('glow', 2); put(3, beam.x); i1('beam', 3); f2('beamed', 1.33 / beam.w, 1.33 / beam.h); put(4, scene.x); i1('scene', 4); gl.uniform4f(on.at('burst'), ...m.burst); gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    clear() { into(null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT) },
    /** Until what was drawn is really there. */
    wait() { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return performance.now() },
    /** Draws the hardest moments where nobody sees them, the plainest way first, and gets finer only while the graphics card has time to spare. Nothing it can't do is ever asked of it. False if even the plainest is too much. */
    tune() {
      const worst = () => { let most = 0; for (const t of [3, 6.6, 11.3, 15]) { const from = performance.now(); it.draw(t); most = Math.max(most, it.wait() - from) } return most }
      it.level = LEVELS.length - 1; for (const t of [3, 11.3, 15]) { it.draw(t); it.wait() }
      let cost = Math.min(worst(), worst())
      if (cost > 60) { it.clear(); return false }
      // The next finer one takes about twice as long.
      while (level > 0 && cost * 2 * (where.screens ** .5) < 11) { it.level = level - 1; it.draw(3); it.wait(); cost = Math.min(worst(), worst()); if (cost * where.screens ** .5 > 14) { it.level = level + 1; break } }
      it.cost = cost; it.clear(); return true
    },
    gone() { gl.getExtension('WEBGL_lose_context')?.loseContext() },
  }
  return it
}
