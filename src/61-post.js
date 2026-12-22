// ================================================================ 61-post.js
try {
// ===== 61-post: from the rendered scene to the canvas (PERF.md §3)  (OWNER: renderer) =====
// Desktop: scene (HDR, MSAA 0 / 2 / 4, depth) -> AO (half res) -> sun shafts (quarter res) -> bloom pyramid -> COMBINE (all of it + grade +
//          tone curve, one pass) -> FXAA when there is no MSAA -> PRESENT.
// Phones:  scene (RGBA8 MSAA, toned in the materials) -> small bloom -> PRESENT (grade included).
// PRESENT is the only pass that touches the canvas: it upscales (Catmull-Rom + contrast-adaptive sharpening) from whatever part of the
// targets the dynamic resolution uses (AF.drs.k: a viewport, never a reallocation) and it can present the last frame again from where
// the camera is by now: FRAME GENERATION. With a 30 fps simulation on a 60 Hz screen every other refresh is such a reprojected frame, so
// looking around and moving through the world stay at the full refresh rate for the price of one full-screen pass.
{
  const P = AF.post = AF.post || {}, MB = AF.MOBILE, R = AF.renderer, G = AF.GFX;
  P.bypass = AF.Q.has('nopost') || (!MB && !AF.gfx.halfFloatTargets);
  P.enabled = false; P.raysEnabled = true;
  const V2 = (x = 0, y = 0) => new THREE.Vector2(x, y), V4 = () => new THREE.Vector4(), u = (value) => ({ value });
  const VS = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  // uS: xy = the part of the targets in use, zw = its last texel centre (never sample past it)
  const HEAD = 'uniform vec4 uS; varying vec2 vUv; vec2 S(vec2 uv) { return clamp(uv * uS.xy, vec2(0.0), uS.zw); }\nfloat lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }\n';
  const uS = u(V4());
  const mat = (fs, uniforms, o) => new THREE.ShaderMaterial(Object.assign({ uniforms: Object.assign({ uS }, uniforms), vertexShader: VS, fragmentShader: HEAD + fs, depthTest: false, depthWrite: false, toneMapped: false, fog: false }, o));
  const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri, null), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad); qs.matrixWorldAutoUpdate = false;
  const draw = (m, rt) => { quad.material = m; R.setRenderTarget(rt); R.render(qs, qc); };

  // ------------------------------------------------------------ grade (per hour, both paths)
  const GRADE = `
    uniform vec3 uLo; uniform vec3 uHi; uniform float uSat; uniform float uVig; uniform float uAspect;
    vec3 grade(vec3 c, vec2 uv) {      // display space
      float l = lum(c);
      c = max(mix(vec3(l), c, uSat), 0.0) * mix(uLo, uHi, smoothstep(0.05, 0.8, l));
      vec2 q = uv - 0.5; q.x *= mix(1.0, uAspect, 0.4);
      return c * (1.0 - dot(q, q) * uVig);
    }`;
  const gU = { uLo: u(new THREE.Vector3(1, 1, 1)), uHi: u(new THREE.Vector3(1, 1, 1)), uSat: u(1.05), uVig: u(0.3), uAspect: u(16 / 9) };
  // [sun height, lows, highs, saturation]
  const GK = [
    [-0.4, [0.92, 0.98, 1.14], [1.07, 1.01, 0.93], 1.08], [-0.1, [0.94, 0.96, 1.12], [1.07, 1.00, 0.94], 1.08], [-0.02, [0.97, 0.94, 1.08], [1.07, 0.98, 0.95], 1.08],
    [0.05, [0.98, 0.95, 1.04], [1.08, 0.99, 0.90], 1.10], [0.16, [0.97, 0.99, 1.03], [1.05, 1.00, 0.94], 1.08], [0.4, [0.98, 1.00, 1.02], [1.02, 1.00, 0.98], 1.06], [0.7, [0.99, 1.00, 1.02], [1.01, 1.00, 0.99], 1.05],
  ];
  const gradeAt = (s, ind) => {
    let i = 1; while (i < GK.length - 1 && s > GK[i][0]) i++;
    const a = GK[i - 1], b = GK[i], t = AF.clamp((s - a[0]) / (b[0] - a[0]), 0, 1), k = 1 - ind * 0.7, lo = gU.uLo.value, hi = gU.uHi.value;
    lo.set(1 + (AF.lerp(a[1][0], b[1][0], t) - 1) * k, 1 + (AF.lerp(a[1][1], b[1][1], t) - 1) * k, 1 + (AF.lerp(a[1][2], b[1][2], t) - 1) * k);
    hi.set(1 + (AF.lerp(a[2][0], b[2][0], t) - 1) * k, 1 + (AF.lerp(a[2][1], b[2][1], t) - 1) * k, 1 + (AF.lerp(a[2][2], b[2][2], t) - 1) * k);
    gU.uSat.value = AF.lerp(a[3], b[3], t);
  };

  // ------------------------------------------------------------ PRESENT
  const M_PRESENT = mat(`
    uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform sampler2D tBloom; uniform vec2 uIn; uniform float uSharp; uniform float uUp; uniform float uWarp; uniform float uBloomK; uniform float uGradeOn;
    uniform mat4 uOldInv; uniform mat4 uNewVP; uniform vec3 uSubC; uniform vec3 uSubH; uniform vec3 uSubV; uniform float uNearLock;
    ${GRADE}
    vec3 T(vec2 px) { return texture2D(tDiffuse, clamp(px / uIn, vec2(0.0), uS.zw)).rgb; }
    // where does the surface now seen at uv sit in the last rendered frame? Fixed-point search through its depth; the followed subject
    // (box uSubC +- uSubH) carries on with its own motion, and whatever is attached to the camera (first-person hands, cockpit) stays put
    vec2 reproject(vec2 uv) {
      vec2 s = uv;
      for (int i = 0; i < 3; i++) {
        float z = texture2D(tDepth, S(s)).r; vec4 w = uOldInv * vec4(s * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 p = w.xyz / w.w;
        if (dot(p, p) < uNearLock) { if (i == 0) return uv; break; }
        vec3 b = abs(p - uSubC); if (b.x < uSubH.x && b.y < uSubH.y && b.z < uSubH.z) p += uSubV;
        vec4 q = uNewVP * vec4(p, 1.0); if (q.w < 0.01) break;
        s += uv - (q.xy / q.w * 0.5 + 0.5);
      }
      return clamp(s, 0.0, 1.0);
    }
    void main() {
      vec2 uv = uWarp > 0.5 ? reproject(vUv) : vUv, pos = uv * uS.xy * uIn; vec3 col;
      if (uUp > 0.5) {
        vec2 tc = floor(pos - 0.5) + 0.5, f = pos - tc;      // 5 bilinear taps = Catmull-Rom without its corners
        vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
        vec2 w12 = w1 + w2, t0 = tc - 1.0, t3 = tc + 2.0, t12 = tc + w2 / w12;
        float a = w12.x * w0.y, b = w0.x * w12.y, c = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y;
        col = (T(vec2(t12.x, t0.y)) * a + T(vec2(t0.x, t12.y)) * b + T(t12) * c + T(vec2(t3.x, t12.y)) * d + T(vec2(t12.x, t3.y)) * e) / (a + b + c + d + e);
      } else col = T(pos);
      if (uSharp > 0.0) {      // contrast-adaptive sharpening against the four source neighbours
        vec3 n = T(pos - vec2(0.0, 1.0)), s = T(pos + vec2(0.0, 1.0)), w = T(pos - vec2(1.0, 0.0)), r = T(pos + vec2(1.0, 0.0));
        vec3 mn = min(min(n, s), min(w, r)), mx = max(max(n, s), max(w, r));
        vec3 k = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0)) * (-1.0 / mix(9.0, 5.0, uSharp));
        col = clamp((col + (n + s + w + r) * k) / (1.0 + 4.0 * k), min(mn, col), max(mx, col));
      }
      if (uGradeOn > 0.5) { vec3 b = texture2D(tBloom, S(uv)).rgb * uBloomK; col = grade(col + b - col * b, uv); }
      gl_FragColor = vec4(clamp(col + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 0.0, 1.0), 1.0);
    }`, Object.assign({ tDiffuse: u(null), tDepth: u(null), tBloom: u(null), uIn: u(V2(1280, 720)), uSharp: u(0.5), uUp: u(1), uWarp: u(0), uBloomK: u(0), uGradeOn: u(MB ? 1 : 0), uOldInv: u(new THREE.Matrix4()), uNewVP: u(new THREE.Matrix4()), uSubC: u(new THREE.Vector3()), uSubH: u(new THREE.Vector3()), uSubV: u(new THREE.Vector3()), uNearLock: u(0) }, gU));

  // ------------------------------------------------------------ bloom pyramid (dual filter): knee on the way in, tents on the way out
  const M_DOWN = mat(`uniform sampler2D tDiffuse; uniform vec2 uPx; uniform vec2 uKnee;
    void main() { vec2 o = uPx; vec2 c = vUv; vec3 s = texture2D(tDiffuse, S(c)).rgb * 4.0;
      s += texture2D(tDiffuse, S(c + o)).rgb + texture2D(tDiffuse, S(c - o)).rgb + texture2D(tDiffuse, S(c + vec2(o.x, -o.y))).rgb + texture2D(tDiffuse, S(c - vec2(o.x, -o.y))).rgb; s *= 0.125;
      if (uKnee.x > 0.0) { s = min(s, vec3(24.0)); float l = max(max(s.r, s.g), s.b), k = clamp(l - uKnee.x + uKnee.y, 0.0, 2.0 * uKnee.y); k = max(k * k / (4.0 * uKnee.y + 1e-4), l - uKnee.x); s *= k / max(l, 1e-4); }
      gl_FragColor = vec4(s, 1.0); }`, { tDiffuse: u(null), uPx: u(V2()), uKnee: u(V2()) });
  const M_UP = mat(`uniform sampler2D tDiffuse; uniform vec2 uPx; uniform float uK;
    void main() { vec2 o = uPx; vec2 c = vUv; vec3 s = texture2D(tDiffuse, S(c + vec2(o.x * 2.0, 0.0))).rgb + texture2D(tDiffuse, S(c - vec2(o.x * 2.0, 0.0))).rgb + texture2D(tDiffuse, S(c + vec2(0.0, o.y * 2.0))).rgb + texture2D(tDiffuse, S(c - vec2(0.0, o.y * 2.0))).rgb;
      s += (texture2D(tDiffuse, S(c + o)).rgb + texture2D(tDiffuse, S(c - o)).rgb + texture2D(tDiffuse, S(c + vec2(o.x, -o.y))).rgb + texture2D(tDiffuse, S(c - vec2(o.x, -o.y))).rgb) * 2.0;
      gl_FragColor = vec4(s / 12.0 * uK, 1.0); }`, { tDiffuse: u(null), uPx: u(V2()), uK: u(1) }, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });

  // ------------------------------------------------------------ desktop passes
  const DEPTH = `uniform sampler2D tDepth; uniform mat4 uInvProj; vec3 vp(vec2 uv) { vec2 z = vec2(textureSize(tDepth, 0)), t = (floor(S(uv) * z + 0.01) + 0.5) / z; vec4 v = uInvProj * vec4(t / uS.xy * 2.0 - 1.0, texture2D(tDepth, t).x * 2.0 - 1.0, 1.0); return v.xyz / v.w; }\n`;
  const dU = { tDepth: u(null), uInvProj: u(new THREE.Matrix4()) };
  // horizon-style AO: 6-12 taps on a noisy spiral at half resolution; the blur below removes the noise
  const M_AO = MB ? null : mat(DEPTH + `uniform vec2 uFull; uniform float uP11; uniform float uN;
    void main() {
      float d = texture2D(tDepth, S(vUv)).x; if (d >= 0.99999) { gl_FragColor = vec4(1.0, 9e3, 0.0, 1.0); return; }
      vec3 P = vp(vUv); vec2 tx = 1.0 / uFull; vec3 r = vp(vUv + vec2(tx.x, 0.0)) - P, l = P - vp(vUv - vec2(tx.x, 0.0)), t = vp(vUv + vec2(0.0, tx.y)) - P, b = P - vp(vUv - vec2(0.0, tx.y));
      vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b)); float z = -P.z, rW = 1.15 * clamp(1.0 + z * 0.02, 1.0, 6.0), rS = min(rW * uP11 * 0.5 / z, 0.12), asp = uFull.y / uFull.x;
      float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, sum = 0.0;
      for (int i = 0; i < 12; i++) { if (float(i) >= uN) break; float a = (float(i) + 0.5) / uN, an = a * 14.0 + g; vec3 v = vp(vUv + vec2(cos(an) * asp, sin(an)) * rS * (0.12 + 0.88 * a)) - P; float vv = dot(v, v);
        sum += max(0.0, 1.0 - vv / (rW * rW)) * max(0.0, dot(v, N) - 0.0025 * z - 0.01) / (sqrt(vv) + 0.01 * rW); }
      gl_FragColor = vec4(mix(max(0.0, 1.0 - 2.2 * sum / uN), 1.0, smoothstep(260.0, 520.0, z)), z, 0.0, 1.0); }`, Object.assign({ uFull: u(V2()), uP11: u(1), uN: u(6) }, dU));
  const M_AOB = MB ? null : mat(`uniform sampler2D tAO; uniform vec2 uPx; void main() { vec2 c0 = texture2D(tAO, S(vUv)).xy; float s = 0.0, w = 0.0; for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { vec2 c = texture2D(tAO, S(vUv + (vec2(float(x), float(y)) + 0.5) * uPx)).xy; float k = exp(-abs(c.y - c0.y) / (0.01 * c0.y + 0.03)) + 1e-4; s += c.x * k; w += k; } gl_FragColor = vec4(s / w, c0.y, 0.0, 1.0); }`, { tAO: u(null), uPx: u(V2()) });
  const M_RAYS = MB ? null : mat(`uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform vec2 uSun; uniform float uAspect2;
    void main() { vec2 uv = vUv, dl = (uv - uSun) * 0.93 / 24.0; float il = 1.0, s = 0.0; uv -= dl * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      for (int i = 0; i < 24; i++) { uv -= dl; vec2 q = clamp(uv, 0.0, 1.0); float sky = step(0.99999, texture2D(tDepth, S(q)).r); vec2 dv = (q - uSun) * vec2(uAspect2, 1.0); s += sky * exp(-dot(dv, dv) * 9.0) * clamp(lum(texture2D(tDiffuse, S(q)).rgb) - 0.45, 0.0, 3.0) * il; il *= 0.955; }
      gl_FragColor = vec4(vec3(s * 0.05), 1.0); }`, { tDiffuse: u(null), tDepth: u(null), uSun: u(V2()), uAspect2: u(1.78) });
  const M_COMB = MB ? null : mat(`uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform sampler2D tAO; uniform sampler2D tBloom; uniform sampler2D tRays; uniform float uAOK; uniform float uBloomK; uniform float uRaysK; uniform float uGlare; uniform vec3 uSunCol; uniform vec2 uSun; uniform float uExposure; uniform vec2 uNF; uniform vec2 uHalf;
    ${GRADE} ${AF.TONE_GLSL}
    void main() {
      vec2 uv = S(vUv); vec3 c = clamp(texture2D(tDiffuse, uv).rgb, 0.0, 64.0);
      float dz = texture2D(tDepth, uv).r, sky = step(0.99999, dz), z = 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - (dz * 2.0 - 1.0) * (uNF.y - uNF.x));
      if (uAOK > 0.0 && sky < 0.5) {      // depth-aware upsample of the half-resolution occlusion
        vec2 hp = vUv * uHalf - 0.5, b = floor(hp), f = hp - b; float s = 0.0, w = 0.0;
        for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { vec2 o = vec2(float(i), float(j)), a = texture2D(tAO, S((b + o + 0.5) / uHalf)).xy; float k = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y) / (0.002 + abs(a.y - z) / max(z, 1.0)); s += a.x * k; w += k; }
        float ao = mix(1.0, s / max(w, 1e-5), uAOK), l = lum(c); c *= mix(ao, 1.0, smoothstep(0.7, 2.5, l));      // lamps and windows are not occluded
      }
      c += texture2D(tBloom, uv).rgb * uBloomK;
      if (uRaysK > 0.0) c += texture2D(tRays, uv).rgb * uSunCol * uRaysK * (sky > 0.5 ? 0.6 : 1.0 - exp(-z / 140.0));
      if (uGlare > 0.0) { vec2 dv = (vUv - uSun) * vec2(uAspect, 1.0); float r2 = dot(dv, dv); c += uSunCol * (exp(-r2 * 14.0) * 0.35 + exp(-r2 * 140.0) * 0.65) * uGlare; }
      c = afTone(c * uExposure);
      c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      gl_FragColor = vec4(grade(c, vUv), 1.0); }`, Object.assign({ tDiffuse: u(null), tDepth: u(null), tAO: u(null), tBloom: u(null), tRays: u(null), uAOK: u(0), uBloomK: u(0), uRaysK: u(0), uGlare: u(0), uSunCol: u(new THREE.Color(1, 0.8, 0.5)), uSun: u(V2()), uExposure: u(1), uNF: u(V2(0.1, 2500)), uHalf: u(V2()) }, gU));
  const M_FXAA = MB ? null : mat(`uniform sampler2D tDiffuse; uniform vec2 uPx; float L(vec2 o) { return dot(texture2D(tDiffuse, S(vUv + o * uPx)).rgb, vec3(0.299, 0.587, 0.114)); }
    void main() { vec3 m = texture2D(tDiffuse, S(vUv)).rgb; float lM = dot(m, vec3(0.299, 0.587, 0.114)), nw = L(vec2(-1.0, -1.0)), ne = L(vec2(1.0, -1.0)), sw = L(vec2(-1.0, 1.0)), se = L(vec2(1.0, 1.0));
      float mn = min(lM, min(min(nw, ne), min(sw, se))), mx = max(lM, max(max(nw, ne), max(sw, se))); if (mx - mn < max(0.035, mx * 0.12)) { gl_FragColor = vec4(m, 1.0); return; }
      vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se)); dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * 0.03125, 0.0078125)), -8.0, 8.0) * uPx;
      vec3 a = 0.5 * (texture2D(tDiffuse, S(vUv - dir / 6.0)).rgb + texture2D(tDiffuse, S(vUv + dir / 6.0)).rgb), b = a * 0.5 + 0.25 * (texture2D(tDiffuse, S(vUv - dir * 0.5)).rgb + texture2D(tDiffuse, S(vUv + dir * 0.5)).rgb); float lB = dot(b, vec3(0.299, 0.587, 0.114));
      gl_FragColor = vec4(lB < mn || lB > mx ? a : b, 1.0); }`, { tDiffuse: u(null), uPx: u(V2()) });

  // ------------------------------------------------------------ targets: allocated at the base resolution, used through a viewport
  const T = P.targets = { w: 0, h: 0, scene: null, ldr: null, aa: null, ao: null, aob: null, rays: null, bloom: [] }, all = [];
  const mk = (div, o) => { const rt = new THREE.WebGLRenderTarget(4, 4, Object.assign({ depthBuffer: false, generateMipmaps: false }, o)); rt.userData = { div }; all.push(rt); return rt; };
  const HDR = MB ? { type: THREE.UnsignedByteType } : { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type };
  const msaa = () => (MB ? 4 : AF.gfx.tierCfg().msaa || 0);
  const size = V2(), vpOf = (rt, k) => { const w = Math.max(1, Math.round(rt.width * k)), h = Math.max(1, Math.round(rt.height * k)); rt.viewport.set(0, 0, w, h); rt.scissor.set(0, 0, w, h); };
  const fit = () => {
    R.getSize(size); const pr = AF.basePR(), w = Math.max(8, Math.round(size.x * pr)), h = Math.max(8, Math.round(size.y * pr));
    if (T.w !== w || T.h !== h) { T.w = w; T.h = h; for (const rt of all) { const d = rt.userData.div; rt.setSize(Math.max(2, Math.ceil(w / d)), Math.max(2, Math.ceil(h / d))); } P.valid = false; }
    if (T.scene.samples !== msaa()) { T.scene.samples = msaa(); T.scene.dispose(); P.valid = false; }
    const k = AF.drs.k; if (P._k !== k || P._w !== w || P._h !== h) { P._k = k; P._w = w; P._h = h; for (const rt of all) vpOf(rt, k); const vw = T.scene.viewport.z, vh = T.scene.viewport.w; uS.value.set(vw / w, vh / h, (vw - 0.5) / w, (vh - 0.5) / h); }
    gU.uAspect.value = w / h;
  };
  AF.onBuild('post', 700, () => {
    if (P.bypass) return;
    const st = MB ? { type: THREE.UnsignedByteType, samples: 4, depthBuffer: true } : { type: THREE.HalfFloatType, samples: msaa(), depthBuffer: true };
    T.scene = P.sceneRT = mk(1, st); T.scene.texture.name = 'af.scene'; T.scene.resolveDepthBuffer = true;
    T.scene.depthTexture = AF.gfx.depthTexture = new THREE.DepthTexture(4, 4); T.scene.depthTexture.type = THREE.UnsignedIntType;
    if (MB) { T.scene.texture.colorSpace = THREE.SRGBColorSpace; T.scene.texture.internalFormat = 'RGBA8'; T.scene.isXRRenderTarget = true; }   // three then applies the tone curve + sRGB in the materials, like on the canvas
    if (!MB) { T.ldr = mk(1); T.aa = mk(1); T.ao = mk(2, { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); T.aob = mk(2, { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); T.rays = mk(4); }
    for (let i = 0; i < (MB ? 3 : 5); i++) T.bloom.push(mk(MB ? 4 << i : 2 << i, HDR));
    P.enabled = true; AF.upscaleOn = !AF.SHOT && !AF.Q.has('noupscale'); AF.applyPR();
    if (G.onChange) G.onChange(() => { P._k = -1; });
    AF.on('resize', () => { P._k = -1; });
    // every full-screen program, linked with the scene's while nothing is on screen
    P.warmJobs = () => { const jobs = []; if (!R.compileAsync) return jobs; for (const [m, rt] of [[M_PRESENT, null], [M_DOWN, T.bloom[0]], [M_UP, T.bloom[0]], [M_AO, T.ao], [M_AOB, T.ao], [M_RAYS, T.rays], [M_COMB, T.ldr], [M_FXAA, T.aa]]) { if (!m) continue; quad.material = m; R.setRenderTarget(rt); jobs.push(R.compileAsync(qs, qc)); } return jobs; };
  });

  const sunW = new THREE.Vector3(), dirV = new THREE.Vector3(), PX = (rt, m) => m.value.set(1 / rt.width / uS.value.x, 1 / rt.height / uS.value.y);
  const bloom = (src, knee, soft, k) => {
    let from = src; const n = T.bloom.length;
    for (let i = 0; i < n; i++) { const U = M_DOWN.uniforms; U.tDiffuse.value = from.texture; PX(from, U.uPx); U.uKnee.value.set(i ? 0 : knee, soft); draw(M_DOWN, T.bloom[i]); from = T.bloom[i]; }
    const ac = R.autoClear; R.autoClear = false;
    for (let i = n - 1; i > 0; i--) { const U = M_UP.uniforms; U.tDiffuse.value = T.bloom[i].texture; PX(T.bloom[i], U.uPx); U.uK.value = k; draw(M_UP, T.bloom[i - 1]); }
    R.autoClear = ac;
  };
  // the frame as it was rendered: what a generated frame reprojects
  const last = { inv: new THREE.Matrix4(), pos: new THREE.Vector3(), q: new THREE.Quaternion(), dp: new THREE.Vector3(), dq: new THREE.Quaternion(), sub: new THREE.Vector3(), dsub: new THREE.Vector3(), t: 0, n: 0 };
  const rel = new THREE.Matrix4(), qi = new THREE.Quaternion(), nq = new THREE.Quaternion(), ID = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), np = new THREE.Vector3(), vm = new THREE.Matrix4();
  const remember = (cam) => {
    const L = last, F = AF.shadowFocus; cam.getWorldQuaternion(nq); np.setFromMatrixPosition(cam.matrixWorld);
    L.dp.subVectors(np, L.pos); L.dq.copy(nq).multiply(qi.copy(L.q).invert()); L.dsub.subVectors(F, L.sub);
    L.pos.copy(np); L.q.copy(nq); L.sub.copy(F); L.n++;
    rel.compose(new3.set(0, 0, 0), nq, ONE); L.inv.multiplyMatrices(rel, cam.projectionMatrixInverse); L.cut = L.dp.lengthSq() > 36 || Math.abs(L.dq.w) < 0.94;   // a jump, not a movement
    P.valid = true;
  };
  const new3 = new THREE.Vector3();
  const present = (src, warp) => {
    const U = M_PRESENT.uniforms, up = R.getPixelRatio() > AF.renderPR() * 1.02 || AF.drs.k < 0.999;
    U.tDiffuse.value = src.texture; U.uIn.value.set(src.width, src.height); U.uUp.value = up || warp ? 1 : 0; U.uSharp.value = up ? (MB ? 0.4 : 0.5) : 0.15; U.uWarp.value = warp ? 1 : 0; U.tDepth.value = warp ? T.scene.depthTexture : null;
    draw(M_PRESENT, null);
  };
  P.frame = () => {
    const cam = AF.camera, S = AF.scene; fit();
    const n = AF.time.night || 0, ind = (AF.atmos && AF.atmos.indoor) || 0, s = AF.atmos && AF.atmos.sunVec ? AF.atmos.sunVec.y : 0.3; gradeAt(s, ind); gU.uVig.value = AF.lerp(0.32, 0.42, n);
    R.setRenderTarget(T.scene); R.render(S, cam);
    if (AF.world.occlusion) AF.world.occlusion.query(cam);
    if (MB) {
      const k = AF.lerp(0.16, 0.5, n); M_PRESENT.uniforms.uBloomK.value = k; bloom(T.scene, AF.lerp(0.86, 0.62, n), 0.1, 0.8);
      M_PRESENT.uniforms.tBloom.value = T.bloom[0].texture; P.out = T.scene;
    } else {
      const cfg = AF.gfx.tierCfg(), C = M_COMB.uniforms, dt = T.scene.depthTexture; C.tDiffuse.value = T.scene.texture; C.tDepth.value = dt; C.uNF.value.set(cam.near, cam.far);
      const ao = cfg.ao > 0 && !AF.Q.has('noao'); C.uAOK.value = ao ? 0.8 * (1 - 0.2 * ind) : 0;
      if (ao) { const A = M_AO.uniforms; A.tDepth.value = dt; A.uInvProj.value.copy(cam.projectionMatrixInverse); A.uFull.value.set(T.w * uS.value.x, T.h * uS.value.y); A.uP11.value = cam.projectionMatrix.elements[5]; A.uN.value = Math.min(12, cfg.ao); draw(M_AO, T.ao); M_AOB.uniforms.tAO.value = T.ao.texture; PX(T.ao, M_AOB.uniforms.uPx); draw(M_AOB, T.aob); C.tAO.value = T.aob.texture; C.uHalf.value.set(T.ao.width * uS.value.x, T.ao.height * uS.value.y); }
      // sun on screen: shafts + glare
      const sd = (AF.atmos && AF.atmos.sunVec) || AF.time.sunDir; cam.getWorldDirection(dirV); sunW.copy(sd).multiplyScalar(1000).add(cam.position).project(cam);
      const sx = sunW.x * 0.5 + 0.5, sy = sunW.y * 0.5 + 0.5, off = Math.max(Math.abs(sx - 0.5), Math.abs(sy - 0.5)) - 0.5, on = AF.smooth(0.5, 0, off) * AF.smooth(0.05, 0.45, dirV.dot(sd)), gold = AF.smooth(0.55, 0.06, s) * AF.smooth(-0.04, 0.02, s);
      const rk = P.raysEnabled && cfg.rays ? on * (0.35 + 0.65 * gold) * (1 - n) : 0; C.uSun.value.set(sx, sy); if (AF.atmos && AF.atmos.skyU) C.uSunCol.value.copy(AF.atmos.skyU.uSunCol.value);
      if (rk > 0.004) { const Y = M_RAYS.uniforms; Y.tDiffuse.value = T.scene.texture; Y.tDepth.value = dt; Y.uSun.value.set(sx, sy); Y.uAspect2.value = T.w / T.h; draw(M_RAYS, T.rays); C.tRays.value = T.rays.texture; }
      C.uRaysK.value = rk > 0.004 ? rk * AF.lerp(0.95, 1.4, ind) : 0; C.uGlare.value = on * AF.smooth(-0.03, 0.03, s) * (1 - ind) * 0.08 * (0.5 + 0.5 * gold);
      const e = R.toneMappingExposure || 1; C.uExposure.value = e; bloom(T.scene, AF.lerp(1.5, 0.75, n) / Math.max(e, 0.3), 0.4, 0.9); C.tBloom.value = T.bloom[0].texture; C.uBloomK.value = AF.lerp(AF.lerp(0.05, 0.16, n), 0.06, ind);
      draw(M_COMB, T.ldr); P.out = T.ldr;
      if (msaa() === 0) { M_FXAA.uniforms.tDiffuse.value = T.ldr.texture; PX(T.ldr, M_FXAA.uniforms.uPx); draw(M_FXAA, T.aa); P.out = T.aa; }
    }
    remember(cam); present(P.out, false); R.setRenderTarget(null);
  };
  AF.renderFrame = () => {
    if (!P.enabled) { R.setRenderTarget(null); R.render(AF.scene, AF.camera); return; }
    try { P.frame(); } catch (e) { AF.warnOnce('post failed, rendering directly', e); P.enabled = false; AF.upscaleOn = false; R.setRenderTarget(null); AF.applyPR(); R.render(AF.scene, AF.camera); }
  };

  // ------------------------------------------------------------ frame generation
  // Between two rendered frames: carry the camera (and the followed subject) on at the speed of the last step and reproject the last
  // frame there. f = time since that frame / the step between frames. Never across a cut, a teleport or a pause.
  const HALF = { walk: [0.75, 1.15, 0.75, 0.95], drive: [3.4, 1.8, 3.4, 0.9], fly: [9, 3.2, 9, 0], jetski: [2.2, 1.6, 2.2, 0.6] };
  P.generate = (f) => {
    const L = last; if (!P.enabled || !P.valid || !P.out || L.cut || L.n < 3 || AF.paused || AF.contextLost) return false;
    const U = M_PRESENT.uniforms, cam = AF.camera, F = AF.shadowFocus; f = Math.min(1, f);
    nq.copy(ID).slerp(L.dq, f).multiply(L.q); np.copy(L.dp).multiplyScalar(f);
    vm.compose(np, nq, ONE).invert(); U.uNewVP.value.multiplyMatrices(cam.projectionMatrix, vm); U.uOldInv.value.copy(L.inv);
    const fp = AF.view && AF.view.fp && AF.view.fp(), h = HALF[AF.mode] || HALF.walk, sub = !fp && HALF[AF.mode];
    U.uSubC.value.set(F.x - L.pos.x, F.y + h[3] - L.pos.y, F.z - L.pos.z); if (sub) U.uSubH.value.set(h[0], h[1], h[2]); else U.uSubH.value.set(-1, -1, -1);
    U.uSubV.value.copy(L.dsub).multiplyScalar(f); U.uNearLock.value = fp ? (AF.mode === 'walk' ? 1.0 : 3.2) : 0;
    try { present(P.out, true); R.setRenderTarget(null); } catch (e) { AF.warnOnce('frame generation', e); AF.frameGen.on = false; return false; }
    P.gen = (P.gen || 0) + 1; return true;
  };

  AF.test('post: a frame renders, and can be reprojected', () => {
    let err = '', gen = false; const was = AF.paused;
    try { AF.renderFrame(); AF.renderFrame(); AF.renderFrame(); AF.paused = false; last.cut = false; gen = P.generate(0.5); } catch (e) { err = String(e && e.message); } finally { AF.paused = was; }
    return { ok: !err && (P.bypass ? !P.enabled : P.enabled && gen), info: err || (P.bypass ? 'direct renderer' : T.w + 'x' + T.h + ' x' + AF.drs.k + ', msaa ' + T.scene.samples + ', bloom ' + T.bloom.length + ' levels, generated ' + gen) };
  });
}
} catch (e) { AF.partError('61-post.js', e); }
