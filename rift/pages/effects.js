/** The ways VoidSync opens, each a drawing over a picture of Discord that lies exactly where Discord is. What's behind is the live VoidSync. All go from `t` 0, nothing yet, to 1, all of VoidSync, and backwards to close. */
const VERTEX = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }'
const HEAD = `precision highp float;
uniform vec2 size, from; uniform vec4 box; uniform float t, unit, fine; uniform sampler2D shot;
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y) * 2. - 1.; }
float ease(float x) { x = clamp(x, 0., 1.); return x * x * x * (x * (x * 6. - 15.) + 10.); }
float smooth01(float a, float b, float x) { return ease((x - a) / (b - a)); }
// Less towards the border of where VoidSync goes, for what mustn't show it yet.
float brim(vec2 r) { vec2 m = min(r + (from - box.xy) / unit, (box.xy + box.zw - from) / unit - r); return smoothstep(0., 80., min(m.x, m.y)); }
// Nothing of it on Discord's column with friends and channels, and only a shine on the rest of what stays.
vec4 done(vec4 c, vec3 light, float strong) {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), off = max(max(box.xy - p, p - box.xy - box.zw), 0.) / unit;
  light *= exp(-length(off) / 16.) * (length(off) > 0. ? strong : 1.);
  if (p.x < box.x) light = vec3(0.);
  // Bright light doesn't cut off, it runs into white. A grain too fine to see keeps the glow without steps.
  light = (1. - exp(-light * 1.25)) * 1.1; light = max(light + (hash(gl_FragCoord.xy) - .5) / 255. * step(.004, light), 0.);
  float glow = clamp(max(light.r, max(light.g, light.b)), 0., 1.);
  // A light on what's there, which also shows where nothing is drawn.
  return vec4(min(max(c.rgb + (hash(gl_FragCoord.yx + .5) - .5) * .9 / 255. * c.a, 0.) * (1. - glow * .35) + light, vec3(1.)), max(c.a, glow));
}
`

/**
 * The rift: a crack tears the page.
 *   0 to .1    light gathers at the button, and the page bends towards it
 *   .05 to .49 the crack eats its way through in jerks, and small ones branch off
 *   .38 to .55 it strains: the gap breathes and burns brighter
 *   .47 to 1   the page gives way. A wave runs through it, strands between the edges stretch and snap, and VoidSync comes out of the void
 */
const RIFT = `// It wanders like a crack: wide bends, then small ones, then the grain of what it tears. It's calm at the start.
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

  gl_FragColor = done(c, light, 1. - .6 * open);
}`

/** What the black hole and the supernova have in common: a light leaves the button and flies in a bow to the middle, `C`. */
const FLIGHT = `
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec2 bow(vec2 C, float x) { vec2 k = vec2(C.x * .3, C.y + length(C) * .34); return 2. * (1. - x) * x * k + x * x * C; }
vec3 flight(vec2 r, vec2 C, float x) {
  if (x <= 0. || x >= 1.) return vec3(0.);
  vec3 light = vec3(0.); vec2 a = bow(C, x); float fade = smoothstep(0., .08, x) * (1. - smoothstep(.93, 1., x));
  for (int i = 1; i <= 9; i++) {
    float at = float(i) / 9.; vec2 b = bow(C, max(x - at * .34 * sin(3.14159 * min(x * 1.1, 1.)), 0.)), ab = b - a, ar = r - a;
    float l = clamp(dot(ar, ab) / max(dot(ab, ab), .01), 0., 1.), z = length(ar - ab * l), left = 1. - at + (1. - l) / 9.;
    light = max(light, vec3(.92, .86, 1.) * exp(-z * z / (.4 + 5. * left * left)) * left + vec3(.52, .3, 1.) * exp(-z / (2. + 9. * left)) * left * left * .6); a = b;
  }
  float z = length(r - bow(C, x));
  return (light + vec3(1., .96, 1.) * exp(-z * z / 34.) + vec3(.7, .5, 1.) * exp(-z / 13.) * .8 + vec3(.4, .2, .95) * exp(-z / 80.) * .3) * fade;
}
`

/**
 * The black hole: it swallows the page.
 *   0 to .18   a light flies to the middle
 *   .14 to .36 it collapses. The page bends around it, and a disk of fire lights up
 *   .3 to .82  the page turns, stretches and falls in, from its edges on. VoidSync is what was behind it
 *   .8 to 1    the hole is full, closes with a flash, and a last wave runs out
 */
const HOLE = `${FLIGHT}
float born, feed, gone, pull, R, reach; vec2 C;
// Which place of the page is seen here.
vec2 source(vec2 q) {
  float early = mix(brim(q + C), 1., min(feed * 5., 1.)), d = max(length(q), .5), bent = born * (1. - feed) * 74. * early, s = sqrt(d * d + pull * pull) - bent * bent / (d + 14.);
  return C + turn(born * early * .62 * exp(-d / 130.) + feed * feed * 4.2 * 150. / (d + 95.)) * (q / d) * s;
}
float edge(vec2 at) {
  vec2 a = at + from / unit - box.xy / unit, b = box.zw / unit - a, m = min(a, b);
  return min(m.x, m.y) - 14. * min(feed * 9., 1.) + (1. - min(feed * 60., 1.)) * 4.;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), far = box.xy + box.zw, r = (p - from) / unit;
  bool inside = p.x >= box.x && p.y >= box.y && p.x < far.x && p.y < far.y;
  if (t >= .998) { gl_FragColor = vec4(0.); return; }
  C = (box.xy + box.zw * .5 - from) / unit; reach = length(box.zw) / unit * .5;
  vec2 q = r - C; float d = length(q);
  born = smooth01(.14, .34, t); feed = clamp((t - .3) / .52, 0., 1.); gone = smooth01(.81, .89, t);
  pull = reach * 1.5 * pow(feed, 2.3);
  R = 58. * born * (1. + .42 * smoothstep(.1, .9, feed)) * (1. - gone) * (1. + .1 * sin(t * 70.) * exp(-abs(t - .34) * 22.));
  float alive = smoothstep(0., .04, t) * (1. - smooth01(.9, .995, t)), there = born * (1. - gone);

  vec4 page = vec4(0.); vec3 light = vec3(0.); float line = 1e3, smooth1 = 1e3, out0 = 0.;
  if (inside) {
    vec2 at = source(q); float e = edge(at), g = length(vec2(edge(source(q + vec2(1., 0.))) - e, edge(source(q + vec2(0., 1.))) - e));
    g = clamp(g, .12, 6.); smooth1 = feed > 0. ? e / g : 1e3;
    line = feed > 0. ? (e - (noise(at / 46.) * 16. + noise(at / 15.) * 6. + noise(at / 5.) * 1.6 * fine) * min(feed * 9., 1.)) / g : 1e3;
    float cover = feed > 0. ? smoothstep(-.75 / unit, .75 / unit, line) : 1.;
    out0 = max(-line, 0.);
    if (cover > 0.) {
      vec2 uv = (at * unit + from - box.xy) / box.zw, apart = (q / max(d, 1.)) * there * (5. * exp(-d / 130.) + 3. * feed) * unit / box.zw;
      page = vec4(texture2D(shot, clamp(uv + apart, 0., 1.)).b, texture2D(shot, clamp(uv, 0., 1.)).g, texture2D(shot, clamp(uv - apart, 0., 1.)).r, 1.);
      // It gets darker and warmer the closer it comes, and drawn out into threads.
      float near = exp(-max(d - R, 0.) / (46. + 150. * feed)) * there;
      vec2 w = turn(2.6 * log(d + 20.) + t * 22.) * (q / max(d, 1.));
      float threads = noise(vec2(w.x * 7., w.y * 7.) + d / 160.) * .6 + noise(w * 19. + d / 70.) * .4 * fine;
      page.rgb = mix(page.rgb, page.rgb * vec3(1.15, .8, 1.1) * (1. - .55 * near), near);
      page.rgb += (vec3(1., .56, .3) * exp(-max(d - R, 0.) / 60.) + vec3(.5, .22, .95) * exp(-max(d - R, 0.) / 190.) * .6) * max(threads + .12, 0.) * there * smoothstep(.0, .5, feed + born * .3) * .85;
      page *= cover;
    }
    // Where the page is gone lies the void, and VoidSync comes out of it.
    if (cover < 1.) {
      float veil = mix(1., exp(-out0 / mix(40., 150., feed)), smooth01(.05, .5, feed)) * (1. - smooth01(.72, .97, t)) ;
      vec2 v = turn(120. / (d + 60.) + t * 2.2) * q;
      float cloud = noise(v / 130. + t) * .6 + noise(v / 49. - t * 2.) * .4 * fine;
      vec3 abyss = mix(vec3(.03, .014, .062), vec3(.2, .075, .43), clamp(cloud * .75 + .3, 0., 1.)) + vec3(.4, .17, .85) * exp(-out0 / 15.) * .6;
      vec2 g1 = v / 17., gi = floor(g1); float star = hash(gi + 3.); vec2 gp = fract(g1) - .5 - (vec2(hash(gi + 5.), hash(gi + 9.)) - .5) * .6;
      abyss += vec3(.85, .78, 1.) * step(.8, star) * exp(-dot(gp, gp) * 260.) * (.5 + .5 * sin(t * 40. + star * 90.)) * fine;
      page += vec4(min(abyss, 1.), 1.) * veil * (1. - cover);
    }
  }
  // The torn edge of the page glows, as the rift's does.
  float a = abs(line), burn = min(feed * 14., 1.) * alive * (1. - smooth01(.74, .84, t));
  light += (vec3(.97, .93, 1.) * exp(-a * a / 1.3) + vec3(.62, .38, 1.) * exp(-a / 5.5) * .8 + vec3(.45, .2, .96) * exp(-abs(smooth1) / 34.) * .34) * burn;
  // Sparks run ahead of it on their way in.
  if (fine > 0. && feed > 0.) {
    float lane = d / 15. , ring = floor(lane), k = hash1(ring + 3.), ang = atan(q.y, q.x) + t * (24. + 900. / (d + 30.)) + k * 6.28, way = mod(ang, 6.2832 / 3.) - 1.047;
    float z = abs(fract(lane) - .5) * 15., tail = way * d;
    light += (vec3(1., .82, .66) * exp(-z * z / 1.2) + vec3(.7, .4, 1.) * exp(-z / 3.) * .35) * step(.45, k) * smoothstep(-60. - 40. * k, 0., tail) * exp(-max(tail, 0.) * 1.5) * there * smoothstep(0., .2, feed) * smoothstep(R * 1.5, R * 2.2, d) * exp(-d / (120. + 260. * feed)) * 1.1;
  }

  // The hole. Its disk lies tilted, and the light of its far side comes over the top.
  if (R > .4) {
    vec2 o = turn(.34) * q / R; float l = length(o), dark = 1. - smoothstep(.985, 1.015, l);
    float spin = t * 30.; vec2 dir = o / max(l, .01);
    float halo = smoothstep(1., 1.08, l) * exp(-(l - 1.06) * 3.1), stripes = .62 + .38 * noise(turn(spin * .8 / (l * l + .4)) * dir * 5. + vec2(l * 9., 0.));
    float side = 1. - .5 * dir.x;
    vec3 fire = mix(vec3(1., .5, .2), vec3(1., .9, .76), exp(-(l - 1.) * 5.)); fire = mix(fire, vec3(.66, .28, 1.), smoothstep(1.35, 2.5, l));
    vec3 glow = fire * halo * stripes * side * 1.5 + vec3(1., .95, .9) * exp(-pow((l - 1.045) / .028, 2.)) * 1.5 * side + vec3(.5, .24, 1.) * exp(-max(l - 1., 0.) * .9) * .22 * step(1., l);
    // The part in front runs right across it.
    vec2 f = vec2(o.x, o.y / .17); float m = length(f), front = max(step(0., o.y), step(1., l));
    float band = smoothstep(1.25, 1.55, m) * exp(-max(m - 1.6, 0.) * 1.15) * smoothstep(4.6, 2.8, m);
    float grain = .5 + .5 * noise(vec2(m * 9., 3.)) + .5 * noise(turn(spin / pow(max(m, .5), 1.5)) * (f / max(m, .01)) * 3.5 + m * 2.);
    vec3 hot = mix(vec3(1., .93, .82), vec3(1., .56, .24), smoothstep(1.4, 2.4, m)); hot = mix(hot, vec3(.72, .3, 1.), smoothstep(2.3, 3.9, m));
    float show = born * born;
    page.rgb = mix(page.rgb, vec3(0.), dark); page.a = max(page.a, dark);
    light = light * (1. - dark) + (glow * show + hot * band * max(grain, .12) * (1. - .42 * clamp(o.x / 2., -1., 1.)) * front * 1.55 * show) * mix(brim(r), 1., min(feed * 5., 1.));
  }
  // It collapses, and in the end it's full: a flash each time, and a wave.
  float x = clamp((t - .84) / .15, 0., 1.), front = ease(x) * reach * 1.15, pop = smooth01(.8, .855, t) * (1. - smooth01(.86, .97, t)), start = smooth01(.168, .186, t) * (1. - smooth01(.186, .31, t));
  light += (vec3(1., .95, .98) * exp(-d * d / 260.) * 1.6 + vec3(1., .7, .5) * exp(-d / 26.) + vec3(.55, .28, 1.) * exp(-d / 110.) * .6) * pop;
  light += (vec3(1., .95, 1.) * exp(-d * d / 90.) * 1.3 + vec3(.6, .35, 1.) * exp(-d / 34.)) * start;
  float z = abs(d - front) / (1. + 2.5 * x);
  light += (vec3(.98, .9, 1.) * exp(-z * z / 2.) + vec3(.6, .36, 1.) * exp(-z / 11.) * .7 + vec3(.4, .2, .95) * exp(-z / 46.) * .25) * step(.0001, x) * (1. - x) * (1. - x * .4);
  light += flight(r, C, clamp((t - .005) / .17, 0., 1.)) * 1.1;
  float dist0 = length(r); light += (vec3(.94, .86, 1.) * exp(-dist0 * dist0 / 60.) + vec3(.55, .3, 1.) * exp(-dist0 / 26.)) * smoothstep(0., .02, t) * (1. - smooth01(.03, .16, t));
  gl_FragColor = done(page, inside ? light : light * .8, .8);
}`

/**
 * The supernova: a star burns the page away.
 *   0 to .16   a spark flies to the middle
 *   .13 to .4  it grows into a star, with flames and rays, and lights the page
 *   .39 to .5  it collapses. All light goes with it, for a moment it's nearly dark
 *   .5 to 1    it bursts. The shock throws the page outwards and burns it, and the cloud it leaves clears into VoidSync
 */
const NOVA = `${FLIGHT}
// Clouds in clouds, each layer turned, so nothing runs along a grid.
float puffs(vec2 p) { mat2 m = mat2(1.62, 1.18, -1.18, 1.62); float a = noise(p) * .5; p = m * p + 3.1; a += noise(p) * .27; p = m * p + 5.7; a += noise(p) * .14; if (fine > 0.) { p = m * p + 1.3; a += noise(p) * .08; } return a; }
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), far = box.xy + box.zw, r = (p - from) / unit;
  bool inside = p.x >= box.x && p.y >= box.y && p.x < far.x && p.y < far.y;
  if (t >= .998) { gl_FragColor = vec4(0.); return; }
  vec2 C = (box.xy + box.zw * .5 - from) / unit, q = r - C; float d = max(length(q), .01), reach = length(box.zw) / unit * .5; vec2 dir = q / d;
  float grow = smooth01(.142, .32, t), fall = smooth01(.39, .492, t), x = clamp((t - .497) / .49, 0., 1.), after = step(.0001, x);
  float star = grow * (1. - fall), S = 40. * grow * (1. + .06 * sin(t * 60.) + .22 * smooth01(.3, .4, t)) * (1. - fall) + 3. * star, hush = smooth01(.41, .49, t) * (1. - smooth01(.497, .515, t)), calm = brim(r);

  // The front of the blast. It's fast at first, and never quite round.
  float F = reach * 1.42 * (1. - pow(1. - x, 2.3)), lobes = noise(dir * 1.7 + 4.) * .17 + noise(dir * 4.2 + 9. + t) * .08 + noise(dir * 11. + t * 2.) * .035;
  float shell = F * (1. + lobes) + noise(q / 26. + t * 3.) * 7. * min(x * 8., 1.), h = d - shell;
  vec4 page = vec4(0.); vec3 light = vec3(0.);
  float out1 = max(h, 0.);
  if (inside) {
    // Heat makes the page shimmer, the collapse draws it in, the blast throws it out.
    vec2 move = vec2(noise(q / 21. + vec2(0., t * 26.)), noise(q / 21. + vec2(9., t * 26.))) * 3.2 * star * exp(-max(d - S, 0.) / 90.) * fine;
    move += dir * (26. * fall * (1. - after) * exp(-d / 120.) * min(d / 30., 1.) - after * (34. * exp(-out1 / 34.) + 15. * exp(-out1 / 130.)) * (1. - x * .5));
    vec2 uv = (p - box.xy + move * unit) / box.zw, apart = move * unit * .1 / box.zw;
    page = vec4(texture2D(shot, clamp(uv + apart, 0., 1.)).b, texture2D(shot, clamp(uv, 0., 1.)).g, texture2D(shot, clamp(uv - apart, 0., 1.)).r, 1.);
    page.rgb *= 1. - .62 * hush * (1. - .5 * exp(-d / 60.)) * calm - .25 * star * (1. - exp(-d / 260.)) * calm;
    // It lies in the light of the star, and chars before it's gone.
    page.rgb += page.rgb * (vec3(1.5, .95, .6) * star * exp(-d / 170.)) + vec3(.34, .15, .2) * star * exp(-d / 150.) * .5;
    page.rgb = mix(page.rgb, page.rgb * vec3(.5, .22, .2), after * exp(-out1 / 26.) * .85);
    page.rgb += vec3(1., .42, .3) * after * exp(-out1 / 17.) * .5 * max(noise(q / 9. + 3.) + .35, 0.) * (1. - x * .6);
  }
  float hole = after * (1. - smoothstep(-.8 / unit, .8 / unit, h));
  // What the star was made of flies apart, and keeps its shape while it does.
  vec4 inner = vec4(0.);
  if (hole > 0. && inside) {
    float in0 = clamp(-h / max(shell, 1.), 0., 1.), k0 = d / max(F, 1.); vec2 m = q / max(F, 1.) * 1.7;
    vec2 warp = vec2(puffs(m * 1.1 + 4.), puffs(m * 1.1 + 17.)), w = m + warp * 1.15;
    float dust = puffs(w * 1.25 + 8.) + .5, lit = puffs(w * 2.1 - warp * 1.6 + 30.) + .5, vein = 1. - abs(puffs(w * 1.7 + 50.)) * 2.;
    // Fingers point outwards near the front, where it still pushes. Fine threads hang between the clouds.
    float fingers = pow(clamp(noise(dir * 8. + warp * 2.6) * .55 + noise(dir * 21. + warp * 4.) * .35 + .45, 0., 1.), 2.) * smoothstep(.62, .05, in0), threads = pow(clamp(vein, 0., 1.), 16.) * smoothstep(.3, .75, lit);
    vec3 tint = mix(vec3(.3, .44, 1.), vec3(.64, .26, .98), smoothstep(.75, .35, in0 + warp.x * .5)); tint = mix(tint, vec3(1., .3, .52), smoothstep(.5, .16, in0 + warp.y * .5)); tint = mix(tint, vec3(1., .68, .4), smoothstep(.56, .9, lit) * .6);
    vec3 cloud = vec3(.03, .014, .065) + tint * (pow(clamp(dust, 0., 1.), 2.2) * .72 + pow(clamp(lit, 0., 1.), 5.) * .55) * (.55 + .6 * smoothstep(.2, .8, lit)) + tint * fingers * .55 + mix(tint, vec3(1., .9, .86), .5) * threads * .5 + vec3(1., .5, .5) * exp(-in0 * 11.) * .5;
    vec2 g = q / max(.35 + x, .4) / 19., gi = floor(g); float k = hash(gi + 3.); vec2 gp = fract(g) - .5 - (vec2(hash(gi + 5.), hash(gi + 9.)) - .5) * .6;
    cloud += vec3(.92, .86, 1.) * step(.78, k) * exp(-dot(gp, gp) * 300.) * (.55 + .45 * sin(t * 45. + k * 90.)) * fine;
    // It clears from the middle on, its threads last.
    float clear = smooth01(.13, .96, x + (1. - in0) * -.22 + .1), veil = (1. - clear) * (1. - smooth01(.84, 1., x));
    veil = clamp(veil + (threads * .5 + pow(clamp(lit, 0., 1.), 3.) * .5) * .5 * (1. - clear) * clear * 3. * (1. - smooth01(.7, 1., x)), 0., 1.);
    inner = vec4(1. - exp(-cloud * 1.35), 1.) * veil;
    light += tint * (threads * .4 + fingers * .22) * (1. - smooth01(.45, .9, x)) * smoothstep(1., .5, in0);
  }
  vec4 c = mix(page, inner, hole);

  // The front: white where it burns, then rose and violet.
  float a = abs(h), last = 1. - smooth01(.72, .97, x), flick = .8 + .2 * noise(dir * 9. + t * 26.);
  light += (vec3(1., .96, .95) * exp(-a * a / 1.6) + vec3(1., .5, .62) * exp(-a / 6.) * .75 + vec3(.62, .28, 1.) * exp(-a / 26.) * .34 + vec3(.36, .16, .9) * exp(-a / 100.) * .2) * after * flick * last;
  // A thin first wave runs ahead of it.
  float ahead = abs(d - F * 1.32 - 26.) / (1. + x * 2.); light += (vec3(.8, .86, 1.) * exp(-ahead * ahead / 1.6) + vec3(.4, .5, 1.) * exp(-ahead / 12.) * .35) * after * (1. - smooth01(.1, .62, x)) * .8;
  // Embers fly out in lanes of their own.
  if (fine > 0. && x > 0.) for (int i = 0; i < 2; i++) {
    float n = i == 0 ? 47. : 83., lane = (atan(q.y, q.x) / 6.28318 + .5) * n, cell = floor(lane), k = hash1(cell + float(i) * 31.), at = shell + (18. + 120. * k * k) * (1. - pow(1. - x, 3.)) - 10.;
    float z = (fract(lane) - .5 - (k - .5) * .5) * 6.28318 * d / n, back = at - d, long1 = 12. + 34. * k;
    light += (vec3(1., .88, .74) * exp(-z * z / (.5 + k)) + vec3(1., .45, .5) * exp(-abs(z) / 3.) * .4) * step(.42, k) * smoothstep(long1, 0., back) * smoothstep(-1.5, 0., back) * (1. - smooth01(.35, .8, x)) * smoothstep(20., 60., F);
  }

  // The star: it boils, throws flames, and shines in rays.
  if (star > .001) {
    vec2 o = q / S; float l = length(o), ball = 1. - smoothstep(.96, 1.04, l), bow = sqrt(max(1. - l * l, 0.));
    vec2 on = o * (1. + .35 * (1. - bow)); float boil = noise(on * 3.1 + vec2(t * 9., -t * 5.)) * .55 + noise(on * 7.3 - vec2(t * 13., t * 7.)) * .3 + noise(on * 15. + t * 18.) * .15 * fine;
    vec3 body = mix(vec3(1., .5, .22), vec3(1., .93, .8), clamp(.62 + boil * .8 + bow * .35, 0., 1.)); body = mix(body, vec3(.98, .4, .66), pow(1. - bow, 3.) * .75);
    float tongue = noise(dir * 3.5 + vec2(t * 7., 0.)) * .5 + noise(dir * 9. - vec2(0., t * 12.)) * .32 + noise(dir * 21. + t * 20.) * .18 * fine, over = max(l - 1., 0.);
    float flame = exp(-over * (4.2 - 2.4 * tongue)) * (.75 + .5 * tongue), rays = pow(max(noise(dir * 6. + 5. + t * 1.6) * .6 + noise(dir * 15. - t * 2.2) * .4 + .5, 0.), 3.);
    c.rgb = mix(c.rgb, body, ball * min(star * 3., 1.)); c.a = max(c.a, ball * min(star * 3., 1.));
    light = light * (1. - ball) + ((vec3(1., .74, .46) * flame + vec3(1., .42, .5) * exp(-over * 1.3) * .42 + vec3(.55, .25, 1.) * exp(-over * .5) * .24) + vec3(1., .72, .62) * rays * exp(-over * .55) * .5) * (1. - ball) * min(star * 1.6, 1.) * (.2 + .8 * calm) + vec3(1., .9, .8) * ball * bow * .35 * star;
  }
  // Its light is drawn in, then all of it comes back at once.
  float into = clamp((t - .4) / .095, 0., 1.), ring = abs(d - (1. - ease(into)) * 190.) / 1.4;
  light += (vec3(1., .86, .9) * exp(-ring * ring / 2.) + vec3(.7, .4, 1.) * exp(-ring / 9.) * .5) * step(.001, into) * step(into, .999) * into * .8;
  float seed = smooth01(.45, .49, t) * (1. - smooth01(.56, .66, t)), burst = smooth01(.492, .507, t) * (1. - smooth01(.507, .64, t));
  light += (vec3(1., .94, .9) * exp(-d * d / 70.) * 1.4 + vec3(.85, .45, .9) * exp(-d / 28.)) * smooth01(.142, .158, t) * (1. - smooth01(.16, .28, t));
  light += (vec3(1.) * exp(-d * d / 26.) * 1.6 + vec3(.75, .7, 1.) * exp(-d / 12.)) * seed;
  vec2 o = abs(turn(.12) * q); float cross = exp(-o.y * o.y / 3. - o.x / 210.) + exp(-o.x * o.x / 3. - o.y / 130.) + (exp(-o.y / 7. - o.x / 120.) + exp(-o.x / 7. - o.y / 80.)) * .3;
  light += (vec3(1., .97, 1.) * exp(-d / 74.) * 2.2 + vec3(.95, .6, .9) * exp(-d / 260.) * .8 + vec3(.95, .92, 1.) * cross * 1.2) * burst;
  light += flight(r, C, clamp((t - .005) / .155, 0., 1.)) * 1.1;
  float dist0 = length(r); light += (vec3(.94, .86, 1.) * exp(-dist0 * dist0 / 60.) + vec3(.55, .3, 1.) * exp(-dist0 / 26.)) * smoothstep(0., .02, t) * (1. - smooth01(.03, .16, t));
  gl_FragColor = done(c, light, .8);
}`

/**
 * The constellation: stars light up over the page, and what lies between them turns over.
 *   0 to .34   one star after another, from the button on, and lines from each to the next
 *   .3 to .92  the pieces between them turn over in a wave. Their backs are VoidSync
 *   .7 to 1    the stars gleam once more and go out
 */
const STARS = `const float L = 168.;
float len;
float cross2(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }
// Where a star is. The first one is the button.
vec2 star(vec2 g) { return (vec2(g.x + g.y * .5, g.y * .866) + (vec2(hash(g + 11.3), hash(g + 47.7)) - .5) * .5 * step(.5, abs(g.x) + abs(g.y))) * L; }
float lit(vec2 g, vec2 a) { return .02 + .27 * length(a) / len + .05 * hash(g + 5.1) * step(1., length(a)); }
float out1(vec2 a) { return .66 + .25 * length(a) / len; }
vec3 sides(vec2 a, vec2 b, vec2 c, vec2 r) { return vec3(cross2(c - b, r - b) / length(c - b), cross2(a - c, r - c) / length(a - c), cross2(b - a, r - a) / length(b - a)); }
vec3 shine(vec2 g, vec2 a, vec2 r) {
  float on = lit(g, a), off = out1(a), k = hash(g + 23.9), big = length(a) < 1. ? 1.5 : .55 + .95 * k * k, now = smoothstep(0., .035, t - on) * (1. - smooth01(off, off + .085, t));
  float flash = exp(-max(t - on, 0.) * 22.) * step(on, t) + .9 * exp(-pow((t - off) / .024, 2.)), twinkle = .8 + .2 * sin(t * 70. + k * 80.);
  vec2 e = r - a, o = abs(e); float z = length(e), near = smoothstep(104., 40., z), ray = (8. + 15. * flash) * big;
  vec3 warm = mix(vec3(.55, .76, 1.), vec3(1., .74, .4), step(.6, hash(g + 61.)));
  float spikes = exp(-o.y * o.y / .7 - o.x / ray) + exp(-o.x * o.x / .7 - o.y / ray);
  return (vec3(1.) * exp(-z * z / (5.5 * big * (1. + flash))) * 1.5 + warm * (exp(-z / (6. * big + 6. * flash)) * .9 + spikes * (.55 + .7 * flash)) + mix(warm, vec3(.3, .4, 1.), .6) * exp(-z / 30.) * (.2 + .5 * flash)) * now * twinkle * near;
}
float turns(vec2 M) { return .3 + .37 * length(M) / len; }
vec3 line(vec2 ga, vec2 gb, vec2 a, vec2 b, vec2 r, float z) {
  float ta = lit(ga, a), tb = lit(gb, b), y = clamp(dot(r - a, b - a) / dot(b - a, b - a), 0., 1.); if (tb < ta) y = 1. - y;
  float x = (t - min(ta, tb)) / (abs(tb - ta) + .05), key = hash(ga + gb + 3.3), off = out1((a + b) * .5), main1 = step(.46, key), when = turns((a + b) * .5);
  // Some lines make the picture, the others are only a hint. Once the pieces turn, those carry the light.
  float there = smoothstep(0., .04, x - y) * (1. - .72 * smooth01(when, when + .07, t)) * (1. - smooth01(off - .02, off + .06, t)) * (.09 + .91 * main1), l = length(b - a), front = (y - x) * l;
  z = abs(z);
  return (vec3(.84, .92, 1.) * exp(-z * z / .5) * .7 + vec3(.3, .5, 1.) * exp(-z / 4.) * .3) * there + vec3(.8, .9, 1.) * exp(-(z * z + front * front) / 16.) * step(0., x) * step(x, 1.) * (.35 + .65 * main1);
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), far = box.xy + box.zw, r = (p - from) / unit;
  bool inside = p.x >= box.x && p.y >= box.y && p.x < far.x && p.y < far.y;
  if (t >= .998) { gl_FragColor = vec4(0.); return; }
  len = length(far - from) / unit;
  // The three stars around this place: from a guess, across the side it's beyond, until it's within.
  vec2 g = vec2(r.x - r.y * .57735, r.y * 1.1547) / L, f = fract(g); g = floor(g); float way = f.x + f.y > 1. ? 1. : -1.;
  vec2 ga, gb, gc, a, b, c; vec3 e;
  for (int i = 0; i < 5; i++) {
    float far1 = step(0., way);
    ga = g + far1; gb = g + vec2(1. - far1, far1); gc = g + vec2(far1, 1. - far1); a = star(ga); b = star(gb); c = star(gc); e = sides(a, b, c, r);
    float low = min(e.x, min(e.y, e.z)); if (low >= 0.) break;
    if (low == e.y) g += vec2(way, 0.); else if (low == e.z) g += vec2(0., way);
    way = -way;
  }
  // The piece turns away from the button, some a little askew.
  vec2 M = (a + b + c) / 3.; float k = hash(ga * 3. + gb + gc * 7.), begins = turns(M) + .03 * k, x = clamp((t - begins) / .215, 0., 1.);
  float angle = 3.14159 * mix(ease(x), x * x * (3. - 2. * x), .5), co = cos(angle), si = sin(angle), askew = atan(M.y, M.x) + (k - .5) * .5;
  vec2 n = vec2(cos(askew), sin(askew)), ax = vec2(-n.y, n.x), q = (r - M) / (1. - .1 * si);
  const float D = 420.; float v = dot(q, n), y = v * D / (abs(D * co - v * si) < .01 ? .01 : D * co - v * si), depth = D + y * si;
  vec2 o = M + ax * dot(q, ax) * depth / D + n * y * (co < 0. ? -1. : 1.);
  vec3 eo = sides(a, b, c, o); float rim = min(eo.x, min(eo.y, eo.z)) * max(abs(co), .06), tile = x <= 0. || x >= 1. ? 1. : smoothstep(-.7 / unit, .7 / unit, rim) * step(0., depth);

  vec4 here = vec4(0.); vec3 light = vec3(0.); float calm = mix(brim(r), 1., smooth01(.3, .45, t));
  float dusk = smooth01(0., 1., (t - .05 - .25 * length(r) / len) / .22) * calm;
  if (inside) {
    // Behind the pieces there's the night.
    if (tile < 1.) {
      vec2 w = r * .9 + vec2(t * 60., 0.); float cloud = noise(w / 140. + 3.) * .6 + noise(w / 52. - t) * .4 * fine;
      vec3 night = mix(vec3(.012, .016, .05), vec3(.07, .12, .36), clamp(cloud * .8 + .35, 0., 1.));
      vec2 s = w / 15., si2 = floor(s); float h1 = hash(si2 + 3.); vec2 sp = fract(s) - .5 - (vec2(hash(si2 + 5.), hash(si2 + 9.)) - .5) * .6;
      here = vec4(night + vec3(.85, .9, 1.) * step(.72, h1) * exp(-dot(sp, sp) * 230.) * (.5 + .5 * sin(t * 50. + h1 * 90.)), 1.);
    }
    vec4 piece = vec4(0.);
    if (co >= 0. && x < 1.) {
      vec2 uv = (o * unit + from - box.xy) / box.zw; vec4 s = texture2D(shot, clamp(uv, 0., 1.));
      piece = vec4(s.bgr * (1. - .3 * dusk) * (1. - .55 * si), 1.);
      // Light runs over it as it turns.
      piece.rgb += vec3(.42, .56, 1.) * exp(-pow((angle - .75 - y * .007) / .3, 2.)) * .3 * min(si * 3., 1.);
    } else if (x < 1.) {
      // Its back is a window: dark at first, then clear.
      float dark = si * si * .7; piece = vec4(vec3(.03, .045, .13) * dark, dark);
      light += vec3(.45, .6, 1.) * exp(-pow((angle - 2.3 + y * .007) / .3, 2.)) * .26 * min(si * 3., 1.) * tile;
    }
    here = mix(here, piece, tile);
    light += (vec3(.88, .94, 1.) * exp(-rim * rim / .6) * .8 + vec3(.32, .5, 1.) * exp(-max(rim, 0.) / 5.) * .32) * smoothstep(-1.6, -.4, rim) * sqrt(si) * step(.001, x) * step(x, .999);
  }
  light += line(gb, gc, b, c, r, e.x) + line(gc, ga, c, a, r, e.y) + line(ga, gb, a, b, r, e.z) + shine(ga, a, r) + shine(gb, b, r) + shine(gc, c, r);
  // The button lights the first one.
  float dist0 = length(r); light += (vec3(.9, .95, 1.) * exp(-dist0 * dist0 / 50.) + vec3(.4, .55, 1.) * exp(-dist0 / 34.) * .8) * smoothstep(0., .025, t) * (1. - smooth01(.05, .24, t));
  gl_FragColor = done(here, light, .7);
}`

/**
 * The sunrise: the page is a planet, seen from orbit, and sets.
 *   0 to .3    night falls on it, and its edge begins to glow
 *   .24 to .45 the sun comes over the edge
 *   .37 to .97 the planet sinks away, and VoidSync is in the sky above it
 *   .7 to 1    the sun fades into it
 */
const DAWN = `void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), far = box.xy + box.zw, way = far - from, r = (p - from) / unit;
  bool inside = p.x >= box.x && p.y >= box.y && p.x < far.x && p.y < far.y;
  if (t >= .998) { gl_FragColor = vec4(0.); return; }
  float len = length(way) / unit; vec2 d = normalize(way), n = vec2(-d.y, d.x), at = vec2(dot(r, d), dot(r, n));
  // Its edge goes slowly until the sun is up, and then gives way.
  float slow = -34. + len * (.27 * smooth01(.02, .52, t)), x = clamp((t - .37) / .6, 0., 1.), go = mix(x * x * x, ease(x), .55), edge = slow + (len * .73 + 190.) * go;
  float big = len * 1.25, side1 = len * .04; vec2 core = vec2(edge + big, side1), away = at - core; float full = length(away), h = full - big; away /= full;
  vec2 up = d * away.x + n * away.y;
  vec2 sun = vec2(slow + 20. - 62. * smooth01(.22, .5, t) - 26. * smooth01(.45, 1., t), side1), es = at - sun; float z = length(es);
  float rise = smooth01(.2, .4, t), fade = 1. - smooth01(.62, .95, t), shining = rise * fade, gleam = smooth01(.27, .35, t) * (1. - smooth01(.36, .56, t));
  float alive = smoothstep(0., .1, t) * (1. - smooth01(.86, .99, t)), calm = mix(brim(r), 1., smooth01(.26, .42, t)), along = exp(-abs(at.y - side1) / (150. + 260. * rise));

  vec4 c = vec4(0.); vec3 light = vec3(0.); float deep = max(-h, 0.), high = max(h, 0.);
  if (inside) {
    // It's a globe: what's near its edge bends away, and lies in the night.
    vec2 uv = (p - box.xy + up * unit * (24. * exp(-deep / 34.) + 7. * exp(-deep / 150.)) * smooth01(.0, .2, t)) / box.zw, apart = up * unit * 2.4 * exp(-deep / 26.) * alive / box.zw;
    vec3 page = vec3(texture2D(shot, clamp(uv + apart, 0., 1.)).b, texture2D(shot, clamp(uv, 0., 1.)).g, texture2D(shot, clamp(uv - apart, 0., 1.)).r);
    float night = smooth01(.0, .32, t) * calm, dawn = shining * exp(-max(z - 30., 0.) / 210.) * exp(-deep / 120.);
    vec3 day = page * mix(vec3(1.), vec3(.36, .42, .66), night) * (1. - .45 * night * exp(-deep / 60.) * (1. - dawn));
    day += page * vec3(1.7, 1.05, .55) * dawn + vec3(.34, .17, .07) * dawn * .8;
    // Air lies over it, thicker towards the edge, with clouds that catch the light.
    vec2 cl = vec2(at.y * .9, deep * 3.4 + 40. * noise(vec2(at.y / 90., 2.))); float cloud = noise(cl / 58. + vec2(t * 2., 0.)) * .6 + noise(cl / 21. + vec2(t * 3., 4.)) * .4 * fine;
    day += (vec3(.1, .28, .85) * exp(-deep / 26.) * .55 + mix(vec3(.2, .36, .8), vec3(1., .6, .32), dawn) * smoothstep(.05, .6, cloud) * exp(-deep / 38.) * (.2 + .7 * dawn)) * alive * (.35 + .65 * along) * calm;
    float cover = 1. - smoothstep(-.75 / unit, .75 / unit, h);
    // The sky above: night, with stars, that opens onto VoidSync.
    float veil = mix(1., exp(-high / mix(46., 230., x)), smooth01(.1, .5, t)) * (1. - smooth01(.66, .97, t));
    vec2 w = r + vec2(t * 26., 0.), g = w / 16., gi = floor(g); float k = hash(gi + 3.); vec2 gp = fract(g) - .5 - (vec2(hash(gi + 5.), hash(gi + 9.)) - .5) * .6;
    vec3 sky = mix(vec3(.012, .018, .06), vec3(.05, .13, .42), exp(-high / 90.)) + vec3(.07, .05, .2) * max(noise(w / 120.) + .2, 0.) + vec3(.9, .94, 1.) * step(.76, k) * exp(-dot(gp, gp) * 250.) * (.55 + .45 * sin(t * 40. + k * 90.)) * (1. - exp(-high / 60.));
    c = mix(vec4(sky, 1.) * veil, vec4(day, 1.), cover);
  }
  // The air at its edge: a hair of light, gold near the sun, then turquoise and blue in layers.
  float ragged = 1. + .16 * noise(vec2(at.y / 70., t * 5.)), a = high / ragged, air = alive * calm * step(0., h);
  vec3 low = mix(vec3(.45, .82, 1.), vec3(1., .74, .42), along * rise);
  vec3 glow = (mix(vec3(.75, .93, 1.), vec3(1., .95, .84), along * rise) * exp(-a / 1.7) * 1.1 + low * exp(-a / 6.5) * .72 + vec3(.12, .46, 1.) * exp(-pow((a - 9.) / 9., 2.)) * .4 + vec3(.1, .3, 1.) * exp(-a / 27.) * .5 + vec3(.12, .14, .72) * exp(-a / 90.) * .3);
  light += glow * air * (.16 + .84 * along) * (.75 + .5 * gleam) + mix(vec3(.4, .75, 1.), vec3(1., .8, .5), along * rise) * exp(-deep / 1.5) * step(h, 0.) * alive * calm * (.12 + .7 * along);

  // The sun. The planet hides it, but not its glow.
  float seen = smoothstep(-2., 2., h), over = mix(exp(-deep / 26.), 1., seen), ang = atan(es.y, es.x), S = 15. * smoothstep(0., .7, shining) + .1;
  float rays = pow(clamp(noise(vec2(ang * 5.1, 3. + t * 2.)) * .5 + noise(vec2(ang * 13., 8. - t * 3.)) * .32 + noise(vec2(ang * 31., t * 4.)) * .18 + .5, 0., 1.), 2.6) * smoothstep(3.14159, 2.7, abs(ang));
  light += (vec3(1., .98, .92) * (1. - smoothstep(S - 2., S + 2., z)) * 2.6 + vec3(1., .9, .68) * exp(-max(z - S, 0.) / 7.) * 1.1) * seen * shining;
  light += (vec3(1., .74, .4) * exp(-z / 34.) * .85 + vec3(1., .5, .26) * exp(-z / 95.) * .34 + vec3(.5, .3, .8) * exp(-z / 260.) * .16 + vec3(1., .8, .52) * rays * exp(-z / (74. + 60. * gleam)) * .8) * over * shining * calm;
  // As it breaks through, light runs along the edge.
  float bar = abs(h) / 1.6; light += (vec3(1., .96, .88) * exp(-bar * bar) + vec3(1., .72, .42) * exp(-abs(h) / 8.) * .5) * exp(-abs(at.y - side1) / (60. + 300. * gleam)) * gleam * 1.5 * calm;
  light += (vec3(1., .97, .9) * exp(-z * z / 700.) * 1.4 + vec3(1., .7, .4) * exp(-z / 130.) * .4) * gleam * mix(.4, 1., seen);
  // A lens sees it, too.
  if (fine > 0. && inside) {
    vec2 mid = vec2(len * .5, 0.) - sun; float flare = shining * smoothstep(.0, 30., edge - sun.x) * .8;
    for (int i = 0; i < 4; i++) {
      float k = float(i), q = length(es - mid * (.42 + k * .33 + k * k * .06)), R = 10. + 15. * hash1(k + 4.) + k * 7.;
      light += mix(vec3(.3, .75, .9), vec3(.95, .45, .5), hash1(k + 2.)) * ((1. - smoothstep(R * .55, R, q)) * .045 + exp(-pow((q - R * .84) / (R * .13), 2.)) * .03) * flare;
    }
  }
  float dist0 = length(r); light += (vec3(1., .95, .86) * exp(-dist0 * dist0 / 60.) + vec3(.4, .6, 1.) * exp(-dist0 / 30.) * .8) * smoothstep(0., .03, t) * (1. - smooth01(.05, .24, t));
  gl_FragColor = done(c, light, .75);
}`

/**
 * The meteor shower: each one burns a trail through the page.
 *   0 to .44   a big one leaves the button and crosses the page
 *   .15 to .82 the others follow, more and more of them
 *   .47 to .98 their trails grow into each other, and VoidSync is behind them
 */
const METEOR = `const float W = 60.;
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), far = box.xy + box.zw, way = far - from, r = (p - from) / unit;
  bool inside = p.x >= box.x && p.y >= box.y && p.x < far.x && p.y < far.y;
  if (t >= .998) { gl_FragColor = vec4(0.); return; }
  float len = length(way) / unit; vec2 d = normalize(way + vec2(0., way.x * .1)), n = vec2(-d.y, d.x); float s = dot(r, d), v = dot(r, n), lane0 = floor(v / W + .5);
  vec3 light = vec3(0.), lamp = vec3(0.); vec3 burns = vec3(0.); float h = 1e3, side = 1., since = 0., opened = 0., heat = 0.;
  for (int i = -2; i <= 2; i++) {
    float lane = lane0 + float(i), first = step(abs(lane), .5), k = mix(hash1(lane + 40.), .5, first), k2 = hash1(lane + 71.), k3 = hash1(lane + 95.), z = mix(.42 + .75 * k3 * k3, 1.5, first);
    float a = v - (lane + (k - .5) * .6) * W, starts = mix(.15 + .37 * k2, .03, first), takes = mix(.2 + .1 * k3, .4, first), begin = mix(-150., 0., first), span = len + 190. - begin;
    float head = begin + span * (t - starts) / takes, behind = head - s, age = behind / span * takes;
    // How wide its trail is: a slit at first, and later it burns on to both sides.
    float open = smooth01(0., 1., (t - .47 - .11 * clamp(s / len, 0., 1.) - .05 * k3) / .35) * smoothstep(0., .05, age), ripple = behind > 0. ? 1. + .3 * noise(vec2(s / 150. + lane * 9., sign(a) * 4.)) + .1 * noise(vec2(s / 41. - t * 9., sign(a) * 7. + lane)) : 1.;
    float w = behind > 0. ? z * 4.4 * sqrt(min(behind / (30. * z), 1.)) * mix(1., .55, smoothstep(.02, .2, age)) * ripple + open * (W * 1.62 + 30. * (ripple - 1.) * (1. - open)) + 3. * smoothstep(.03, .2, age) * ripple : 0.;
    float h1 = behind > 0. ? abs(a) - w : length(vec2(a, behind));     // Most are ice, a few are gold.
    vec3 tint = mix(mix(vec3(.26, .62, 1.), vec3(.25, .95, .86), k), vec3(1., .62, .26), step(.76, k2) * (1. - first)), pale = mix(tint, vec3(1.), .72);
    float near = smoothstep(134., 50., abs(a));
    if (h1 < h) { h = h1; side = sign(a); since = age; opened = open; burns = tint; heat = behind > 0. ? near * (exp(-age * 7.) * .7 + .9 * sin(3.14159 * open)) * smoothstep(0., .02, age) : 0.; }
    float flies = smoothstep(0., .03, t - starts) * near, tail = max(behind, 0.), e = length(vec2(a, behind * (behind > 0. ? .42 : 1.)));
    light += (vec3(1.) * exp(-e * e / (11. * z * z)) * 1.7 + pale * exp(-e / (5.5 * z)) * 1.1 + tint * exp(-e / (21. * z)) * .5 + tint * exp(-length(vec2(a, behind)) / 74.) * .2 * z) * flies;
    lamp += mix(tint, vec3(1.), .3) * exp(-length(vec2(a, behind * .7)) / 58.) * z * flies;
    // What's too far away to be seen isn't worked out.
    if (behind > 0. && abs(a) < 58. * z) {
      // The tail: white in the middle, then its colour, in threads.
      float thread = .72 + .28 * noise(vec2(s / 90. - t * 40., a / (2. * z) + lane * 5.)), thin = z * (1.2 + 2.6 * exp(-tail / 60.));
      light += (vec3(1.) * exp(-a * a / (thin * thin)) * exp(-tail / (120. * z)) * 1.1 + pale * exp(-abs(a) / (2.4 * z)) * exp(-tail / (210. * z)) * .8 + tint * exp(-abs(a) / (9. * z)) * exp(-tail / (330. * z)) * .5) * thread * near;
      // Sparks come off it and drift apart.
      if (fine > 0. && age < .3 && abs(a) < z * (5. + 210. * age) + 12.) for (int j = 0; j < 2; j++) {
        float c = 17. + 12. * float(j), u = (s + age * 260. * (.3 + float(j))) / c, cell = floor(u), q = hash1(cell + lane * 17. + float(j) * 53.), q2 = hash1(cell + lane * 29. + 7.);
        vec2 o = vec2((fract(u) - .5 - (q2 - .5) * .5) * c, a - (q - .5) * 2. * z * (5. + 210. * age)); float o2 = dot(o, o);
        light += (vec3(1.) * exp(-o2 / 1.1) + tint * exp(-sqrt(o2) / 2.6) * .55) * step(.3, q2) * exp(-age * (9. + 9. * q2)) * smoothstep(0., .012, age) * (.55 + .45 * sin(t * 160. + q * 90.)) * near;
      }
    }
  }
  // The edges glow while they burn.
  float b = abs(h); light += (mix(burns, vec3(1.), .72) * exp(-b * b / 1.1) * .8 + burns * exp(-b / 5.) * .55 + burns * exp(-b / 26.) * .2) * heat;
  vec4 c = vec4(0.);
  if (inside) {
    float o = max(h, 0.), hot = exp(-since * 6.) * .6 + sin(3.14159 * opened);
    vec2 move = n * side * exp(-o / 13.) * 7. * hot * step(0., since) * unit, uv = (p - box.xy - move) / box.zw, apart = move * .16 / box.zw;
    vec3 page = vec3(texture2D(shot, clamp(uv + apart, 0., 1.)).b, texture2D(shot, clamp(uv, 0., 1.)).g, texture2D(shot, clamp(uv - apart, 0., 1.)).r);
    // They light it as they pass, and it chars where they burn it.
    lamp *= mix(brim(r), 1., smooth01(.4, .6, t)); page = page * (1. - .28 * smooth01(.04, .3, t) * mix(brim(r), 1., smooth01(.2, .4, t))) * (1. + lamp * 1.1) + lamp * .07;
    page *= 1. - .6 * exp(-o / 9.) * min(hot, 1.) * step(0., since);
    float hole = 1. - smoothstep(-.75 / unit, .75 / unit, h), deep = max(-h, 0.); c = vec4(page, 1.) * (1. - hole);
    // In the trails there's the night they come from, and its stars are lines, too.
    if (hole > 0.) {
      float veil = mix(1., exp(-deep / 26.), smooth01(.15, .8, opened)) * (1. - smooth01(.66, .97, t));
      vec2 w = vec2(s - t * 700., v), g = w / vec2(74., 7.), gi = floor(g); float k = hash(gi + 3.); vec2 gp = fract(g) - .5;
      float cloud = noise(vec2(s / 190. - t * 3., v / 50.)) * .6 + noise(vec2(s / 70. - t * 6., v / 19.)) * .4 * fine;
      vec3 night = mix(vec3(.01, .02, .055), vec3(.03, .17, .36), clamp(cloud * .8 + .35, 0., 1.)) + vec3(.7, .9, 1.) * step(.8, k) * exp(-gp.y * gp.y * 60. - gp.x * gp.x * 16.) * .55;
      c += vec4(night, 1.) * veil * hole;
    }
  }
  float dist0 = length(r); light += (vec3(.94, .98, 1.) * exp(-dist0 * dist0 / 70.) + vec3(.3, .65, 1.) * exp(-dist0 / 28.)) * smoothstep(0., .02, t) * (1. - smooth01(.06, .24, t));
  gl_FragColor = done(c, light * (1. - smooth01(.9, .995, t)), 1.);
}`

export const EFFECTS = {
  rift: { name: 'Rift', about: 'Tears the page open', draw: RIFT }, hole: { name: 'Black hole', about: 'Swallows the page', draw: HOLE }, nova: { name: 'Supernova', about: 'Burns the page away', draw: NOVA },
  stars: { name: 'Constellation', about: 'Turns it over between the stars', draw: STARS }, dawn: { name: 'Sunrise', about: 'Lets the page set like a planet', draw: DAWN }, meteor: { name: 'Meteor shower', about: 'Burns trails through the page', draw: METEOR },
}

/** Draws them on a canvas. `use` says which one, and is slow the first time: graphics cards prepare a drawing then. */
export function painter(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' })
  if (!gl) return null
  // Preparing takes a moment. Where the browser does that beside the page, nothing stands still meanwhile.
  const beside = gl.getExtension('KHR_parallel_shader_compile'), programs = {}
  let uniform = null, now = null
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  const make = kind => (programs[kind] ??= (() => {
    const p = gl.createProgram(), at = {}, parts = [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, HEAD + EFFECTS[kind].draw]].map(([type, text]) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); return s })
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p)
    return { p, parts, uniform: name => (at[name] ??= gl.getUniformLocation(p, name)) }
  })())
  const it = {
    get kind() { return now },
    async ready(kind) { const { p } = make(kind); while (beside && !gl.isContextLost() && !gl.getProgramParameter(p, beside.COMPLETION_STATUS_KHR)) await new Promise(r => setTimeout(r, 16)) },
    use(kind) {
      const m = make(now = EFFECTS[kind] ? kind : 'rift')
      if (!gl.getProgramParameter(m.p, gl.LINK_STATUS)) throw new Error(m.parts.map(s => gl.getShaderInfoLog(s)).join(' '))
      gl.useProgram(m.p); uniform = m.uniform
    },
    /** `box` is where VoidSync goes and `from` where it starts, in the page's own units. `picture` has four bytes a pixel, blue first. */
    set({ box, from, unit, picture, width, height }, k = devicePixelRatio, w = innerWidth, h = innerHeight) {
      canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); gl.viewport(0, 0, canvas.width, canvas.height)
      if (picture) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, picture)
      it.place({ box, from, unit }, k)
    },
    place({ box, from, unit }, k) {
      gl.uniform2f(uniform('size'), canvas.width, canvas.height); gl.uniform2f(uniform('from'), from.x * k, from.y * k); gl.uniform1f(uniform('unit'), k * (unit ?? Math.min(1.35, Math.max(.8, box.height / 620))))
      gl.uniform4f(uniform('box'), ...['x', 'y', 'width', 'height'].map(n => Math.round(box[n] * k)))
    },
    draw(t, fine = 1) { gl.uniform1f(uniform('fine'), fine); gl.uniform1f(uniform('t'), t); gl.drawArrays(gl.TRIANGLES, 0, 3) },
    /** Until what was drawn is really there. Says when that is. */
    wait() { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return performance.now() },
    clear() { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT) },
    warm() { it.set({ box: { x: 0, y: 0, width: 8, height: 8 }, from: { x: 0, y: 0 }, picture: new Uint8Array(4), width: 1, height: 1 }); it.draw(.5); it.clear() },
    /** What it was drawn with needn't stay in memory. */
    rest() { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); canvas.width = canvas.height = 1; it.clear() },
  }
  return it
}
