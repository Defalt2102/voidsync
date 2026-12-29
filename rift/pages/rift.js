/**
 * The rift. A picture of Discord lies exactly where Discord is, and this tears it open: what's behind it is the live VoidSync.
 * `t` runs from 0, nothing yet, to 1, all of VoidSync. Backwards it closes.
 */
const canvas = document.querySelector('canvas'), gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' })
const VERTEX = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }'
const FRAGMENT = `precision highp float;
uniform vec2 size, from; uniform vec4 box; uniform float t, unit; uniform sampler2D shot;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y) * 2. - 1.; }
float ease(float x) { x = clamp(x, 0., 1.); return x * x * x * (x * (x * 6. - 15.) + 10.); }
float smooth01(float a, float b, float x) { return ease((x - a) / (b - a)); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), far = box.xy + box.zw, way = far - from;
  float len = length(way); vec2 d = way / len, r = p - from;
  // Along the crack, from 0 at its start to 1 at the far corner, and how far away from it.
  float u = dot(r, d) / len, v = dot(r, vec2(-d.y, d.x));
  // It wanders like a crack: wide bends, then small ones. It's calm at the start.
  float s = u * len / unit, bend = (noise(vec2(s / 210., 3.7)) * 46. + noise(vec2(s / 74., 9.1)) * 17. + noise(vec2(s / 23., 5.3)) * 4.5) * smoothstep(0., .16, u);
  v -= bend * unit * (1. - .55 * smooth01(.35, 1., t));
  // First the crack runs, then it gives way, the start a little ahead.
  float tip = mix(-.02, 1.08, 1. - pow(1. - clamp(t / .4, 0., 1.), 2.2));
  float reach = max(abs(dot(box.xy - from, vec2(-d.y, d.x))), max(abs(dot(vec2(box.x + box.z, box.y) - from, vec2(-d.y, d.x))), abs(dot(vec2(box.x, box.y + box.w) - from, vec2(-d.y, d.x))))) + 90. * unit;
  float lens = sqrt(clamp((tip - u) * 2.6, 0., 1.)) * smoothstep(-.03, .05, u + .4 * smooth01(.3, .7, t));
  float slit = 5.5 * unit * smoothstep(0., .1, t) * lens, open = smooth01(.16 + .1 * clamp(u, 0., 1.), 1.03 + .09 * clamp(u, 0., 1.), t);
  // Torn edges ripple while they move, and lie still in the end.
  float torn = (noise(vec2(s / 95. + sign(v) * 13., t * 2.6)) * 34. + noise(vec2(s / 33. - sign(v) * 7., t * 3.4)) * 9.) * unit * sin(3.14159 * clamp(open, 0., 1.));
  float w = slit + open * reach + torn, h = abs(v) - w;
  float alive = smoothstep(0., .035, t) * (1. - smooth01(.84, 1., t)), here = smoothstep(-.012, .012, tip - u) * smoothstep(-.02, .015, u + smooth01(.25, .5, t));
  bool inside = p.x >= box.x && p.y >= box.y && p.x < far.x && p.y < far.y;
  float soft = 1.1 * unit, hole = (1. - smoothstep(-soft, soft, h)) * step(.0001, w) * here;
  if (t >= .999) hole = 1.;
  // The page is pulled a little towards the tear before it lets go.
  vec2 pull = vec2(-d.y, d.x) * sign(v) * exp(-max(h, 0.) / (46. * unit)) * 15. * unit * alive * here;
  vec4 page = vec4(0.);
  if (inside) { page = vec4(texture2D(shot, clamp((p + pull - box.xy) / box.zw, 0., 1.)).bgr, 1.); page.rgb *= 1. - .42 * exp(-max(h, 0.) / (70. * unit)) * alive * here; }
  // Behind it, the void first, and then VoidSync out of it.
  float deep = inside ? exp(min(h, 0.) / (mix(26., 150., open) * unit)) * alive : 0.;
  vec3 abyss = mix(vec3(.047, .027, .086), vec3(.22, .09, .46), exp(min(h, 0.) / (22. * unit)));
  vec4 behind = vec4(abyss, 1.) * min(deep * 1.05, 1.);
  vec4 c = mix(page, behind, hole);
  // Light on the edges: a thin bright line, violet around it, and a wide breath of it.
  float a = abs(h) / unit, near = smoothstep(-.06, .1, u) , flick = .86 + .14 * noise(vec2(s / 40., t * 9.));
  float line = exp(-a * a / 3.2), halo = exp(-a / 9.), breath = exp(-a / 46.) * .34;
  vec3 light = (vec3(.96, .92, 1.) * line + vec3(.60, .36, 1.) * halo * .95 + vec3(.42, .18, .92) * breath) * alive * here * flick;
  // The tip burns brightest while it runs.
  float head = exp(-length(vec2((u - tip) * len, v)) / (20. * unit)) * (1. - smoothstep(.34, .44, t)) * smoothstep(0., .03, t);
  light += vec3(.86, .74, 1.) * head * 1.3;
  // And it flashes where it starts.
  light += vec3(.55, .32, 1.) * exp(-length(r) / (24. * unit)) * smoothstep(0., .05, t) * (1. - smoothstep(.1, .6, t)) * .8;
  // What stays of Discord only gets the first moment of it, and a shine close to the opening.
  vec2 off = max(max(box.xy - p, p - far), 0.);
  light *= mix(exp(-length(off) / (16. * unit)) * (1. - .6 * open), 1., (1. - smoothstep(.1, .4, t)) * smoothstep(90. * unit, 40. * unit, length(r)));
  // Nothing of it on Discord's column with friends and channels.
  if (p.x < box.x) light = vec3(0.);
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
export function draw(t) { gl.uniform1f(uniform('t'), t); gl.drawArrays(gl.TRIANGLES, 0, 3) }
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
