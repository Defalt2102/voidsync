/**
 * The rift. A picture of Discord lies exactly where Discord is, and this tears it open: what's behind it is the live VoidSync.
 * `t` runs from 0, nothing yet, to 1, all of VoidSync. Backwards it closes. In between:
 *   0 to .1    light gathers at the button, and the page bends towards it
 *   .05 to .49 the crack eats its way through in jerks, and small ones branch off
 *   .38 to .55 it strains: the gap breathes and burns brighter
 *   .47 to 1   the page gives way. A wave runs through it, strands between the edges stretch and snap, and VoidSync comes out of the void
 */
const canvas = document.querySelector('canvas'), gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' })
const VERTEX = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }'
const FRAGMENT = `precision highp float;
uniform vec2 size, from; uniform vec4 box; uniform float t, unit, fine; uniform sampler2D shot;
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y) * 2. - 1.; }
float ease(float x) { x = clamp(x, 0., 1.); return x * x * x * (x * (x * 6. - 15.) + 10.); }
float smooth01(float a, float b, float x) { return ease((x - a) / (b - a)); }
// It wanders like a crack: wide bends, then small ones, then the grain of what it tears. It's calm at the start.
float bend(float s) { return (noise(vec2(s / 230., 3.7)) * 52. + noise(vec2(s / 78., 9.1)) * 17. + noise(vec2(s / 24., 5.3)) * 4.6 + noise(vec2(s / 8., 1.9)) * 1.1) * smoothstep(0., 130., s); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), far = box.xy + box.zw, way = far - from;
  float len = length(way) / unit; vec2 d = normalize(way), n = vec2(-d.y, d.x), r = (p - from) / unit;
  // Along the crack and away from it, in the same measure on every screen.
  float s = dot(r, d), u = s / len, v = dot(r, n), straight = 1. - .55 * smooth01(.55, .97, t);
  float b0 = bend(s), slope = (bend(s + 3.) - b0) / 3. * straight; v -= b0 * straight;
  // A line's true thickness, also where it runs steeply.
  float true1 = 1. / sqrt(1. + slope * slope);

  // The crack runs in jerks: it holds, then leaps.
  float x = clamp((t - .05) / .44, 0., 1.), tip = (x - .034 * sin(x * 25.133)) * 1.1 * step(.0001, x), behind = tip - u;
  float strain = smooth01(.38, .51, t) * (1. - smooth01(.54, .7, t));
  float alive = smoothstep(0., .05, t) * (1. - smooth01(.9, .995, t)), here = smoothstep(-.004, .006, behind) * smoothstep(-6., 5., s + len * .3 * smooth01(.5, .66, t));
  float taper = sqrt(clamp(behind * 3.2, 0., 1.)) * smoothstep(-10., 26., s + len * .3 * smooth01(.5, .66, t));
  float slit = taper * (2.2 + 5.5 * smoothstep(0., .5, behind) + strain * (5. + 2.5 * sin(t * 130. + s * .02)));
  // Then it gives way, the start a little ahead, and quickly in the middle of it.
  float gone0 = clamp((t - .47 - .09 * clamp(u, 0., 1.)) / .47, 0., 1.), open = mix(ease(gone0), gone0 * gone0 * (3. - 2. * gone0), .6);
  vec2 c0 = (box.xy - from) / unit, c1 = (vec2(far.x, box.y) - from) / unit, c2 = (vec2(box.x, far.y) - from) / unit;
  float reach = max(abs(dot(c0, n)), max(abs(dot(c1, n)), abs(dot(c2, n)))) + 130.;
  // The two edges aren't alike. They ripple while they move and lie still in the end.
  float side = v < 0. ? -1. : 1., moving = sin(3.14159 * open);
  float torn = (noise(vec2(s / 105. + side * 13., t * 3.2)) * 42. + noise(vec2(s / 36. - side * 7., t * 4.)) * 12. + noise(vec2(s / 11. + side * 3., 2.)) * 3.2) * moving + noise(vec2(s / 13. + side * 5., 7.)) * .9 * taper;
  float w = slit + open * reach + torn, raw = abs(v) - w, h = raw * mix(1., true1, exp(-abs(raw) / 14.) * (1. - open));
  // Small cracks branch off behind the tip, each a little later than the one before.
  float twig = 1e3, twiglit = 0.;
  for (int i = -1; i <= 1; i++) {
    float cell = floor(s / 92.) + float(i), k = hash1(cell + 2.), at = (cell + .2 + .6 * hash1(cell + 7.)) * 92., sg = hash1(cell + 11.) < .5 ? -1. : 1.;
    float grown = smoothstep(0., .1, tip - at / len), most = (24. + 92. * k * k) * grown, a = v * sg, lean = .55 + .9 * hash1(cell + 5.);
    float q = clamp(a / max(most, 1.), 0., 1.), off = s - at - a * lean - noise(vec2(a / 15., cell)) * 7. * q;
    float dist = max(abs(off) * .72 - 1.5 * (1. - q) * grown, max(-a - 4., a - most));
    if (at > 30. && at < len && grown > 0. && dist < twig) { twig = dist; twiglit = (1. - q * .75) * grown; }
  }
  twiglit *= 1. - smooth01(.62, .8, t);

  bool inside = p.x >= box.x && p.y >= box.y && p.x < far.x && p.y < far.y;
  float soft = .75 / unit, hole = (1. - smoothstep(-soft, soft, h)) * step(.0001, w) * here;
  hole = max(hole, (1. - smoothstep(-soft, soft, twig)) * twiglit * step(.02, twiglit));
  if (t >= .998) hole = 1.;

  // The page gives: towards the light at first, away from the edges as they curl, and with a wave when it lets go.
  float gather = smoothstep(0., .07, t) * (1. - smooth01(.1, .32, t)), dist0 = length(r), out1 = max(h, 0.);
  float go = clamp((t - .5) / .4, 0., 1.), front = go * (reach + 160.), ring = exp(-pow((abs(v) - front) / 46., 2.)) * (1. - go) * smoothstep(0., .06, go) * fine;
  float first = clamp((t - .05) / .3, 0., 1.), ring0 = exp(-pow((dist0 - first * 420.) / 26., 2.)) * (1. - first) * (1. - first) * step(.001, first) * fine;
  vec2 move = n * side * (exp(-out1 / 30.) * (9. + 22. * moving) + exp(-out1 / 120.) * 16. * moving) * alive * here - n * side * ring * 15.;
  move -= r / max(dist0, 1.) * (gather * 20. * exp(-dist0 / 70.) * min(dist0 / 12., 1.) + ring0 * 9.);
  vec4 page = vec4(0.);
  if (inside) {
    vec2 q = p - box.xy + move * unit, split = move * unit * .085;
    // Its colours come apart a little where it bends the most.
    page = vec4(texture2D(shot, clamp((q + split) / box.zw, 0., 1.)).b, texture2D(shot, clamp(q / box.zw, 0., 1.)).g, texture2D(shot, clamp((q - split) / box.zw, 0., 1.)).r, 1.);
    // It curls up at the edge: a shadow, a shine on the bow, and the rest gets darker with it.
    page.rgb *= 1. - (.55 * exp(-out1 / 20.) + .3 * exp(-out1 / 110.)) * alive * here - .22 * gather * exp(-dist0 / 240.);
    float bow = exp(-pow((out1 - 15. - 10. * moving) / 8., 2.)) * moving * here * alive;
    page.rgb += vec3(.46, .34, .72) * bow * .3 + vec3(.5, .34, .95) * (ring * .17 + ring0 * .2);
  }

  // Behind it lies the void, with clouds and stars in it, and VoidSync comes out from its middle.
  vec4 inner = vec4(0.);
  float depth = max(-h, 0.);
  if (hole > 0. && inside && alive > 0.) {
    float veil = mix(1., exp(-depth / mix(30., 170., open)), smooth01(.04, .42, open)) * alive;
    vec2 q = r + n * side * t * 60.;
    float cloud = noise(q / 120. + t * 1.3) * .6 + noise(q / 47. - t * 2.) * .4 * fine;
    vec3 abyss = mix(vec3(.03, .014, .062), vec3(.2, .075, .43), clamp(cloud * .75 + .3, 0., 1.)) + vec3(.4, .17, .85) * exp(-depth / 15.) * .7;
    vec2 g = q / 17., gi = floor(g); float star = hash(gi + 3.); vec2 gp = fract(g) - .5 - (vec2(hash(gi + 5.), hash(gi + 9.)) - .5) * .6;
    abyss += vec3(.85, .78, 1.) * step(.8, star) * exp(-dot(gp, gp) * 260.) * (.5 + .5 * sin(t * 40. + star * 90.)) * fine;
    inner = vec4(min(abyss, 1.), 1.) * veil;
  }
  vec4 c = mix(page, inner, hole);

  // Light: a hair of white along the edge, violet around it, and a wide breath of it.
  float a = abs(h), flick = .84 + .16 * noise(vec2(s / 44., t * 26.)), power = 1. + .75 * strain;
  float young = exp(-max(behind, 0.) * 5.) * (1. - smooth01(.44, .56, t));
  vec2 rim = min(p - box.xy + vec2(1e4, 0.), far - p) / unit; float brim = smoothstep(-8., 90., min(rim.x + 1e4, rim.y));
  float wide = brim * smoothstep(-90., 110., behind * len) * smoothstep(-90., 60., s + len * .3 * smooth01(.5, .66, t));
  vec3 light = ((vec3(.97, .93, 1.) * exp(-a * a / (1.1 + young * 2.)) + vec3(.62, .38, 1.) * exp(-a / 6.5) * .85) * here + (vec3(.45, .2, .96) * exp(-a / 30.) * .34 + vec3(.3, .12, .8) * exp(-a / 105.) * .17) * wide) * alive * flick * power;
  float tw = max(twig, 0.); light += (vec3(.9, .82, 1.) * exp(-tw * tw / .9) * .8 + vec3(.5, .27, 1.) * exp(-tw / 5.) * .4) * twiglit * alive * flick * step(0., h);
  // Pulses run along it to where it's still tearing.
  float pulse = pow(.5 + .5 * sin(s / 38. - t * 95.), 8.) * smoothstep(.12, .3, t) * (1. - smooth01(.5, .62, t));
  light += vec3(.62, .42, 1.) * exp(-a / 5.) * pulse * here * .6;
  // Strands hold the two edges together, until they're stretched too far.
  if (fine > 0. && open > 0. && open < .62) for (int i = -1; i <= 1; i++) {
    float cell = floor(s / 58.) + float(i), k = hash1(cell + 31.), at = (cell + .5 + (k - .5) * .9) * 58., most = 26. + 210. * k * hash1(cell + 17.), gone = smoothstep(most, most * 1.5, w);
    float y = clamp(v / max(w, 1.), -1., 1.), thin = mix(1., y * y, .8) * (1. + 2.2 * hash1(cell + 3.)) * (1. - gone) * smoothstep(gone * .9, gone * .9 + .12, abs(y) + .12 * (1. - gone));
    float sway = (sin(y * 3. + k * 40.) * 14. + noise(vec2(v / 13. + k * 50., t * 9.)) * 6. + sin(t * 60. + k * 90.) * 3.) * (1. - y * y) + (hash1(cell + 23.) - .5) * 46. * y, z = abs(s - at - sway);
    light += (vec3(.88, .78, 1.) * exp(-z * z / max(thin * thin, .02)) + vec3(.5, .26, 1.) * exp(-z / 7.) * .3 * thin) * smoothstep(.02, .7, thin) * step(abs(v), w) * smoothstep(0., 12., w - slit) * here * step(.3, k) * alive;
  }
  // Embers come off the edges and drift away.
  if (fine > 0.) {
    vec2 q = r + n * side * -(t * 190.) + d * t * 40., g = q / 27., gi = floor(g); float k = hash(gi + 21.);
    vec2 gp = fract(g) - .5 - (vec2(hash(gi + 2.), hash(gi + 4.)) - .5) * .7; float near = exp(-pow((h - 26.) / 42., 2.));
    light += vec3(.8, .62, 1.) * step(.72, k) * exp(-dot(gp, gp) * (260. + 500. * k)) * near * (.45 + .55 * sin(t * 55. + k * 200.)) * here * alive * smoothstep(.1, .3, t);
  }
  // The tip burns brightest, more so when it leaps.
  vec2 e = vec2((u - tip) * len, v); float leap = .55 + .45 * -cos(x * 25.133), running = (1. - smoothstep(.93, 1., x)) * smoothstep(0., .02, x);
  light += (vec3(1., .96, 1.) * exp(-dot(e, e) / (20. + 60. * leap)) + vec3(.68, .44, 1.) * exp(-length(e) / (10. + 16. * leap)) * (.7 + .6 * leap) + vec3(.42, .2, .95) * exp(-length(e) / 75.) * .3) * running;
  // Where it starts, light gathers first.
  light += (vec3(.94, .86, 1.) * exp(-dist0 * dist0 / (14. + 90. * gather)) + vec3(.55, .3, 1.) * exp(-dist0 / (12. + 26. * gather)) + vec3(.4, .18, .95) * exp(-dist0 / 110.) * .28) * smoothstep(0., .06, t) * (1. - smooth01(.16, .5, t));
  // And when it gives way, all of it lights up for a moment.
  float burst = smooth01(.46, .52, t) * (1. - smooth01(.52, .72, t));
  light += (vec3(.8, .66, 1.) * exp(-a / 22.) * .55 + vec3(.4, .18, .95) * exp(-a / 190.) * .3 * brim) * burst * here;

  // What stays of Discord only gets the first moment of it, and a shine close to the opening.
  vec2 off = max(max(box.xy - p, p - far), 0.) / unit;
  light *= exp(-length(off) / 16.) * (length(off) > 0. ? 1. - .6 * open : 1.);
  // Nothing of it on Discord's column with friends and channels.
  if (p.x < box.x) light = vec3(0.);
  // Bright light doesn't cut off, it runs into white. A grain too fine to see keeps the glow without steps.
  light = (1. - exp(-light * 1.25)) * 1.1 ; light = max(light + (hash(gl_FragCoord.xy) - .5) / 255. * step(.004, light), 0.);
  float glow = clamp(max(light.r, max(light.g, light.b)), 0., 1.);
  // A light on what's there, which also shows where nothing is drawn.
  gl_FragColor = vec4(min(c.rgb * (1. - glow * .35) + light, vec3(1.)), max(c.a, glow));
}`

function program() {
  const p = gl.createProgram()
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s) }
  gl.linkProgram(p); gl.useProgram(p)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(p, 'a'), 2, gl.FLOAT, false, 0, 0)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  return name => gl.getUniformLocation(p, name)
}
const uniform = gl && program()

/** `box` is where VoidSync goes and `from` where the crack starts, in the page's own units. `picture` has four bytes a pixel, blue first. */
export function set({ box, from, picture, width, height }) {
  const k = devicePixelRatio
  canvas.width = Math.round(innerWidth * k); canvas.height = Math.round(innerHeight * k)
  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, picture)
  gl.uniform2f(uniform('size'), canvas.width, canvas.height); gl.uniform2f(uniform('from'), from.x * k, from.y * k); gl.uniform1f(uniform('unit'), k * Math.min(1.35, Math.max(.8, box.height / 620)))
  gl.uniform4f(uniform('box'), ...['x', 'y', 'width', 'height'].map(n => Math.round(box[n] * k)))
}
/** Whether there's time for the strands, embers and waves too. */
let fine = 1
export function draw(t) { gl.uniform1f(uniform('fine'), fine); gl.uniform1f(uniform('t'), t); gl.drawArrays(gl.TRIANGLES, 0, 3) }
export const clear = () => { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT) }

// Graphics cards prepare a drawing the first time they do it. That's now, so nobody waits for it later.
if (gl) { set({ box: { x: 0, y: 0, width: 8, height: 8 }, from: { x: 0, y: 0 }, picture: new Uint8Array(4), width: 1, height: 1 }); draw(.5); clear() }

const frame = () => new Promise(requestAnimationFrame)
/** Plays it and says how long each picture took. */
export async function play(ms, backwards) {
  const took = []
  globalThis.at = 0
  let start = await frame(), last = start
  for (;;) {
    const now = await frame()
    // Tests stop it on the way to take pictures.
    if (globalThis.hold < (now - start) / ms) { start = now - globalThis.hold * ms; if (globalThis.at === globalThis.hold) { await new Promise(r => setTimeout(r, 200)); continue } }
    const x = globalThis.hold <= (now - start) / ms ? globalThis.hold : Math.min(1, (now - start) / ms)
    took.push(now - last); last = now
    // A graphics card that can't keep up goes without the finest parts.
    if (took.length === 14 && globalThis.hold === undefined && took.slice(4).sort((a, b) => a - b)[5] > 26) fine = 0
    globalThis.at = x; draw(backwards ? 1 - x : x)
    if (x === 1) return took
  }
}
if (globalThis.program) {
  globalThis.program.onRift(async o => {
    if (!gl) return globalThis.program.rift('failed')
    try {
      set(o); draw(o.backwards ? 1 : 0)
      // Until it's really on the screen, nothing behind it may change.
      await frame(); await frame(); globalThis.program.rift('ready')
      const took = await play(o.ms, o.backwards); (globalThis.times ??= []).push(took)
      await frame(); globalThis.program.rift('done', took)
    } catch (e) { console.error(e); globalThis.program.rift('failed') }
  })
  // What it was drawn with needn't stay in memory.
  globalThis.program.onRiftOver(() => { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); canvas.width = canvas.height = 1; clear() })
}
globalThis.rift = { set, draw }
