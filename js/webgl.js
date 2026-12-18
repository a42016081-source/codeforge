/* ============================================================
   CodeForge 2050 — neural core (three.js) + aurora shader
   Exposes window.HOLO = { set, busy, start, stop }
   ============================================================ */
(function () {
  'use strict';

  const AGENTS = [
    { id: 'architect', icon: '🧠', name: 'ARCHITECT' },
    { id: 'coder',     icon: '💻', name: 'CODER' },
    { id: 'ui',        icon: '🎨', name: 'UI' },
    { id: 'tester',    icon: '🧪', name: 'TESTER' },
    { id: 'reviewer',  icon: '📦', name: 'PACKER' }
  ];

  const COLORS = {
    idle: 0x4a4580,
    run: 0xa594ff,
    wait: 0xffc15e,
    done: 0x4dffc0,
    err: 0xff4d6d
  };

  const CSS = {
    idle: '#4a4580',
    run: '#a594ff',
    wait: '#ffc15e',
    done: '#4dffc0',
    err: '#ff4d6d'
  };

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coreCanvas = document.getElementById('core');

  const state = {};
  const pct = {};
  AGENTS.forEach(a => { state[a.id] = 'idle'; pct[a.id] = null; });

  let anyErr = false;
  let energyTarget = 0.15;

  let coreStart = () => {};
  let coreStop = () => {};
  let coreSetAgent = () => {};
  let coreBusy = () => {};
  let coreRenderStatic = () => {};
  let coreResume = () => {};

  function isCalm() {
    return reduce.matches || document.body.classList.contains('low-power');
  }

  /* ============================================================
     AURORA SHADER
     ============================================================ */
  const auroraCanvas = document.getElementById('aurora');
  let aGL = null;
  let aProg = null;
  let aUniforms = {};
  let aRaf = 0;
  let aRunning = false;
  let aLast = 0;
  let aT0 = performance.now();
  let aEnergy = 0.15;
  let aETarget = 0.15;
  let aErr = 0;
  let aErrTarget = 0;

  const AURORA_VS = [
    'attribute vec2 p;',
    'void main(){',
    '  gl_Position = vec4(p, 0.0, 1.0);',
    '}'
  ].join('\n');

  const AURORA_FS = [
    'precision highp float;',
    'uniform vec2 u_res;',
    'uniform float u_t;',
    'uniform float u_energy;',
    'uniform float u_err;',
    'float hash(vec2 p){',
    '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);',
    '}',
    'float noise(vec2 p){',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash(i);',
    '  float b = hash(i + vec2(1.0, 0.0));',
    '  float c = hash(i + vec2(0.0, 1.0));',
    '  float d = hash(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    'float fbm(vec2 p){',
    '  float v = 0.0;',
    '  float a = 0.5;',
    '  for(int i = 0; i < 4; i++){',
    '    v += a * noise(p);',
    '    p = p * 2.03 + vec2(3.1, 1.7);',
    '    a *= 0.5;',
    '  }',
    '  return v;',
    '}',
    'void main(){',
    '  vec2 uv = gl_FragCoord.xy / u_res;',
    '  vec2 p = uv * 3.0;',
    '  float t = u_t * (0.055 + u_energy * 0.16);',
    '  float n1 = fbm(p + vec2(t, -t * 0.6));',
    '  float n2 = fbm(p * 1.7 + vec2(-t * 1.2, t * 0.4) + n1 * 1.4);',
    '  vec3 col = vec3(0.012, 0.008, 0.035);',
    '  vec3 ion = vec3(0.38, 0.32, 1.0);',
    '  vec3 plasma = vec3(1.0, 0.32, 0.78);',
    '  vec3 mint = vec3(0.2, 0.95, 0.72);',
    '  vec3 red = vec3(1.0, 0.16, 0.28);',
    '  float band = smoothstep(0.2, 0.9, n2);',
    '  col += ion * band * 0.22;',
    '  col += plasma * smoothstep(0.55, 1.0, n1) * 0.18;',
    '  col += mint * smoothstep(0.75, 1.0, n2) * 0.08;',
    '  col += red * u_err * (0.35 + 0.35 * sin(u_t * 6.0 + uv.y * 8.0)) * smoothstep(0.3, 0.8, n1);',
    '  vec2 q = uv - 0.5;',
    '  float vig = smoothstep(0.95, 0.25, length(q));',
    '  col *= vig;',
    '  col += vec3(0.02) * sin(uv.y * u_res.y * 1.5 + u_t * 2.0) * 0.3;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('[aurora] shader error:', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  }

  function initAurora() {
    if (!auroraCanvas) return;
    const gl = auroraCanvas.getContext('webgl', {
      antialias: false,
      alpha: true,
      powerPreference: 'low-power'
    });
    if (!gl) {
      auroraCanvas.style.display = 'none';
      return;
    }
    aGL = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, AURORA_VS);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, AURORA_FS);
    if (!vs || !fs) {
      auroraCanvas.style.display = 'none';
      return;
    }

    aProg = gl.createProgram();
    gl.attachShader(aProg, vs);
    gl.attachShader(aProg, fs);
    gl.linkProgram(aProg);
    if (!gl.getProgramParameter(aProg, gl.LINK_STATUS)) {
      console.warn('[aurora] link error:', gl.getProgramInfoLog(aProg));
      auroraCanvas.style.display = 'none';
      return;
    }
    gl.useProgram(aProg);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const loc = gl.getAttribLocation(aProg, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    aUniforms = {
      res: gl.getUniformLocation(aProg, 'u_res'),
      t: gl.getUniformLocation(aProg, 'u_t'),
      energy: gl.getUniformLocation(aProg, 'u_energy'),
      err: gl.getUniformLocation(aProg, 'u_err')
    };

    resizeAurora();
    aRunning = true;
    aLast = performance.now();
    aT0 = aLast;
    if (isCalm()) {
      auroraFrame(aLast, true);
    } else {
      aRaf = requestAnimationFrame(auroraLoop);
    }

    window.addEventListener('resize', resizeAurora, { passive: true });
  }

  function resizeAurora() {
    if (!aGL || !auroraCanvas) return;
    const d = Math.min(1.6, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(window.innerWidth * d));
    const h = Math.max(1, Math.floor(window.innerHeight * d));
    if (auroraCanvas.width !== w || auroraCanvas.height !== h) {
      auroraCanvas.width = w;
      auroraCanvas.height = h;
    }
    aGL.viewport(0, 0, w, h);
    if (isCalm()) auroraFrame(performance.now(), true);
  }

  function auroraFrame(now, staticMode) {
    if (!aGL || !aProg) return;
    const dt = staticMode ? 0 : Math.min(0.05, (now - aLast) / 1000);
    aLast = now;

    if (staticMode) {
      aEnergy = aETarget;
      aErr = aErrTarget;
    } else {
      aEnergy += (aETarget - aEnergy) * Math.min(1, dt * 3);
      aErr += (aErrTarget - aErr) * Math.min(1, dt * 5);
    }

    aGL.uniform2f(aUniforms.res, auroraCanvas.width, auroraCanvas.height);
    aGL.uniform1f(aUniforms.t, staticMode ? 0 : (now - aT0) / 1000);
    aGL.uniform1f(aUniforms.energy, aEnergy);
    aGL.uniform1f(aUniforms.err, aErr);
    aGL.drawArrays(aGL.TRIANGLE_STRIP, 0, 4);
  }

  function auroraLoop(now) {
    if (!aRunning) return;
    if (isCalm()) {
      aRaf = 0;
      auroraFrame(now, true);
      return;
    }
    aRaf = requestAnimationFrame(auroraLoop);
    auroraFrame(now, false);
  }

  function auroraResume() {
    if (!aGL || !aRunning) return;
    if (isCalm()) {
      auroraFrame(performance.now(), true);
      return;
    }
    cancelAnimationFrame(aRaf);
    aLast = performance.now();
    aRaf = requestAnimationFrame(auroraLoop);
  }

  document.addEventListener('visibilitychange', () => {
    if (!aGL) return;
    if (document.hidden) {
      cancelAnimationFrame(aRaf);
      aRaf = 0;
    } else if (aRunning) {
      auroraResume();
    }
  });

  function setAuroraEnergy(v) {
    aETarget = v;
    if (isCalm()) auroraFrame(performance.now(), true);
  }

  function setAuroraError(v) {
    aErrTarget = v;
    if (isCalm()) auroraFrame(performance.now(), true);
  }

  /* ============================================================
     THREE.JS NEURAL CORE
     ============================================================ */
  function initThree() {
    const T = window.THREE;
    const renderer = new T.WebGLRenderer({
      canvas: coreCanvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0, 10.6);

    const root = new T.Group();
    scene.add(root);

    function glowTexture() {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.25, 'rgba(255,255,255,.75)');
      g.addColorStop(0.55, 'rgba(255,255,255,.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const tex = new T.CanvasTexture(c);
      tex.minFilter = T.LinearFilter;
      tex.magFilter = T.LinearFilter;
      return tex;
    }

    const glowTex = glowTexture();

    /* core */
    const coreGroup = new T.Group();
    root.add(coreGroup);

    const coreGlow = new T.Sprite(new T.SpriteMaterial({
      map: glowTex,
      color: 0x8a7dff,
      transparent: true,
      opacity: 0.85,
      blending: T.AdditiveBlending,
      depthWrite: false
    }));
    coreGlow.scale.set(4.2, 4.2, 1);
    coreGroup.add(coreGlow);

    const coreMesh = new T.Mesh(
      new T.SphereGeometry(0.55, 24, 24),
      new T.MeshBasicMaterial({ color: 0xcfc6ff })
    );
    coreGroup.add(coreMesh);

    const coreWire = new T.Mesh(
      new T.IcosahedronGeometry(1.05, 1),
      new T.MeshBasicMaterial({
        color: 0x8a7dff,
        wireframe: true,
        transparent: true,
        opacity: 0.55
      })
    );
    coreGroup.add(coreWire);

    const ringA = new T.Mesh(
      new T.TorusGeometry(1.45, 0.012, 8, 64),
      new T.MeshBasicMaterial({
        color: 0x8a7dff,
        transparent: true,
        opacity: 0.5
      })
    );
    ringA.rotation.x = 1.1;
    coreGroup.add(ringA);

    const ringB = new T.Mesh(
      new T.TorusGeometry(1.85, 0.01, 8, 64),
      new T.MeshBasicMaterial({
        color: 0xff5fd2,
        transparent: true,
        opacity: 0.35
      })
    );
    ringB.rotation.y = 1.0;
    ringB.rotation.x = 0.4;
    coreGroup.add(ringB);

    /* agents */
    const nodes = [];
    const nodePos = AGENTS.map(() => new T.Vector3());

    function makeLabel(agent) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 112;
      const ctx = c.getContext('2d');
      const tex = new T.CanvasTexture(c);
      tex.minFilter = T.LinearFilter;
      tex.magFilter = T.LinearFilter;

      const sprite = new T.Sprite(new T.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        depthTest: false
      }));
      sprite.scale.set(1.7, 0.74, 1);
      sprite.renderOrder = 10;

      return {
        canvas: c,
        ctx,
        tex,
        sprite,
        icon: agent.icon,
        name: agent.name
      };
    }

    function drawLabel(node, p, s) {
      const { canvas, ctx, tex, icon, name } = node.label;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '44px serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(icon, w / 2, h * 0.38);

      ctx.font = '700 20px "Space Grotesk", system-ui, sans-serif';
      ctx.fillStyle = s === 'idle' ? 'rgba(145,141,187,.9)' : 'rgba(240,237,255,.96)';
      const text = p != null ? `${name} ${Math.round(p)}%` : name;
      ctx.fillText(text, w / 2, h * 0.78);
      tex.needsUpdate = true;
    }

    AGENTS.forEach((a, i) => {
      const g = new T.Group();
      root.add(g);

      const sphere = new T.Mesh(
        new T.SphereGeometry(0.26, 20, 20),
        new T.MeshBasicMaterial({ color: COLORS.idle })
      );
      g.add(sphere);

      const ring = new T.Mesh(
        new T.TorusGeometry(0.42, 0.018, 8, 40),
        new T.MeshBasicMaterial({
          color: COLORS.idle,
          transparent: true,
          opacity: 0.6
        })
      );
      g.add(ring);

      const halo = new T.Sprite(new T.SpriteMaterial({
        map: glowTex,
        color: COLORS.idle,
        transparent: true,
        opacity: 0.25,
        blending: T.AdditiveBlending,
        depthWrite: false
      }));
      halo.scale.set(1.5, 1.5, 1);
      g.add(halo);

      const label = makeLabel(a);
      label.sprite.position.set(0, 1.05, 0);
      g.add(label.sprite);

      const beamGeo = new T.BufferGeometry();
      beamGeo.setAttribute(
        'position',
        new T.BufferAttribute(new Float32Array(6), 3)
      );
      const beamMat = new T.LineBasicMaterial({
        color: COLORS.idle,
        transparent: true,
        opacity: 0.18
      });
      const beam = new T.Line(beamGeo, beamMat);
      root.add(beam);

      nodes.push({
        id: a.id,
        group: g,
        sphere,
        ring,
        halo,
        label,
        beam,
        beamGeo,
        beamMat,
        base: -Math.PI / 2 + (i * 2 * Math.PI) / AGENTS.length,
        lastState: null,
        lastPct: null
      });
    });

    /* particles */
    const PCOUNT = 90;
    const pPos = new Float32Array(PCOUNT * 3);
    const pCol = new Float32Array(PCOUNT * 3);
    const pData = [];
    for (let i = 0; i < PCOUNT; i++) {
      pData.push({
        a: i % AGENTS.length,
        p: Math.random(),
        v: 0.5 + Math.random() * 0.9,
        off: Math.random() * Math.PI * 2
      });
    }
    const particleGeo = new T.BufferGeometry();
    particleGeo.setAttribute('position', new T.BufferAttribute(pPos, 3));
    particleGeo.setAttribute('color', new T.BufferAttribute(pCol, 3));
    const particleMat = new T.PointsMaterial({
      size: 0.085,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: T.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true
    });
    const particles = new T.Points(particleGeo, particleMat);
    root.add(particles);

    /* state application */
    const BEAM_OP = { idle: 0.18, wait: 0.36, done: 0.42, run: 0.92, err: 0.9 };
    const HALO_OP = { idle: 0.22, wait: 0.45, done: 0.45, run: 0.9, err: 0.9 };

    coreSetAgent = function (id, s, p) {
      const node = nodes.find(n => n.id === id);
      if (!node) return;
      if (node.lastState === s && node.lastPct === p) return;

      const col = COLORS[s] || COLORS.idle;
      node.sphere.material.color.setHex(col);
      node.ring.material.color.setHex(col);
      node.ring.material.opacity = s === 'idle' ? 0.45 : 0.8;
      node.halo.material.color.setHex(col);
      node.halo.material.opacity = HALO_OP[s] || 0.25;
      node.beamMat.color.setHex(col);
      node.beamMat.opacity = BEAM_OP[s] || 0.2;

      node.lastState = s;
      node.lastPct = p;
      drawLabel(node, p, s);
    };

    AGENTS.forEach(a => {
      coreSetAgent(a.id, state[a.id], pct[a.id]);
    });

    coreBusy = function (b) {
      energyTarget = b ? 1 : 0.15;
    };

    /* animation */
    let coreEnergy = 0.15;
    let raf = 0;
    let coreRunning = false;
    let last = performance.now();
    let t0 = last;

    function update(t, dt) {
      const target = anyErr ? 0.9 : energyTarget;
      coreEnergy += (target - coreEnergy) * (dt ? Math.min(1, dt * 4) : 1);

      const col = anyErr ? COLORS.err : (coreEnergy > 0.55 ? 0xa594ff : 0x8a7dff);
      coreGlow.material.color.setHex(col);
      coreWire.material.color.setHex(col);
      ringA.material.color.setHex(col);

      coreGlow.scale.setScalar(4.0 + coreEnergy * 0.8 + Math.sin(t * 2.2) * 0.12);
      coreMesh.scale.setScalar(1 + 0.04 * Math.sin(t * 2.2) + coreEnergy * 0.05);
      coreWire.rotation.x = t * 0.12;
      coreWire.rotation.y = t * 0.18;
      ringA.rotation.z = t * 0.25;
      ringB.rotation.z = -t * 0.18;
      ringB.rotation.y = 1 + t * 0.1;

      const spin = 0.16 * (1 + coreEnergy * 0.9);

      nodes.forEach((n, i) => {
        const a = n.base + t * spin;
        const r = 3.05;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        const z = Math.sin(t * 0.55 + i * 1.3) * 0.32;

        n.group.position.set(x, y, z);
        nodePos[i].set(x, y, z);

        const bp = n.beamGeo.attributes.position.array;
        bp[0] = 0; bp[1] = 0; bp[2] = 0;
        bp[3] = x; bp[4] = y; bp[5] = z;
        n.beamGeo.attributes.position.needsUpdate = true;

        const s = state[n.id];
        const pulse = s === 'run' ? 1 + 0.12 * Math.sin(t * 7 + i * 1.7) : 1;
        n.ring.scale.setScalar(pulse);
        n.halo.scale.setScalar(
          1.5 + (s === 'run' ? 0.25 * Math.sin(t * 5 + i) : 0) + coreEnergy * 0.1
        );
        n.sphere.scale.setScalar(
          s === 'run' ? 1 + 0.08 * Math.sin(t * 9 + i) : 1
        );
        n.ring.rotation.z = t * (s === 'run' ? 2.2 : 0.4) + i;
        n.group.rotation.y = Math.sin(t * 0.5 + i) * 0.15;
      });

      /* particles */
      for (let i = 0; i < PCOUNT; i++) {
        const pd = pData[i];
        const st = state[AGENTS[pd.a].id];
        const idx = i * 3;

        if (st === 'run') {
          if (dt) {
            pd.p += dt * pd.v;
            if (pd.p > 1) pd.p -= 1;
          }
          const np = nodePos[pd.a];
          const len = Math.hypot(np.x, np.y) || 1;
          const perpX = -np.y / len;
          const perpY = np.x / len;
          const off = Math.sin(pd.p * Math.PI) * 0.16 * (0.4 + (pd.off % 1));

          pPos[idx] = np.x * pd.p + perpX * off;
          pPos[idx + 1] = np.y * pd.p + perpY * off;
          pPos[idx + 2] = np.z * pd.p;

          pCol[idx] = 0.8;
          pCol[idx + 1] = 0.72;
          pCol[idx + 2] = 1.0;
        } else {
          pPos[idx] = 0;
          pPos[idx + 1] = 0;
          pPos[idx + 2] = 0;
          pCol[idx] = 0;
          pCol[idx + 1] = 0;
          pCol[idx + 2] = 0;
        }
      }
      particleGeo.attributes.position.needsUpdate = true;
      particleGeo.attributes.color.needsUpdate = true;
    }

    function renderFrame(now, staticMode) {
      const dt = staticMode ? 0 : Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = staticMode ? 0 : (now - t0) / 1000;
      update(t, dt);
      renderer.render(scene, camera);
    }

    function loop(now) {
      if (!coreRunning) return;
      if (isCalm()) {
        raf = 0;
        renderFrame(now, true);
        return;
      }
      raf = requestAnimationFrame(loop);
      renderFrame(now, false);
    }

    function resize() {
      const w = coreCanvas.clientWidth;
      const h = coreCanvas.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (isCalm()) renderFrame(performance.now(), true);
    }

    coreStart = function () {
      coreRunning = true;
      resize();
      if (isCalm()) {
        renderFrame(performance.now(), true);
      } else {
        last = performance.now();
        t0 = last;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(loop);
      }
    };

    coreStop = function () {
      coreRunning = false;
      cancelAnimationFrame(raf);
      raf = 0;
    };

    coreRenderStatic = function (now) {
      if (!coreRunning) return;
      renderFrame(now || performance.now(), true);
    };

    coreResume = function () {
      if (!coreRunning) return;
      if (isCalm()) {
        renderFrame(performance.now(), true);
        return;
      }
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (coreRunning) {
        if (isCalm()) renderFrame(performance.now(), true);
        else {
          last = performance.now();
          raf = requestAnimationFrame(loop);
        }
      }
    });

    if (window.ResizeObserver) {
      new ResizeObserver(resize).observe(coreCanvas);
    } else {
      window.addEventListener('resize', resize);
    }
  }

  /* ============================================================
     2D FALLBACK (agar three.js load na ho)
     ============================================================ */
  function init2D() {
    if (!coreCanvas) return;
    const cx = coreCanvas.getContext('2d');
    if (!cx) return;

    let W = 0;
    let raf = 0;
    let running = false;
    let last = performance.now();
    let t0 = last;
    let energy = 0.15;

    function fit() {
      const w = coreCanvas.clientWidth;
      if (!w) return false;
      const d = Math.min(2, window.devicePixelRatio || 1);
      W = w;
      coreCanvas.width = coreCanvas.height = Math.round(w * d);
      cx.setTransform(coreCanvas.width / w, 0, 0, coreCanvas.width / w, 0, 0);
      return true;
    }

    function draw(now, staticMode) {
      if (!W && !fit()) return;
      const t = staticMode ? 0 : (now - t0) / 1000;
      const dt = staticMode ? 0 : Math.min(0.05, (now - last) / 1000);
      last = now;

      const target = anyErr ? 0.9 : energyTarget;
      energy += (target - energy) * (dt ? Math.min(1, dt * 4) : 1);

      const c = W / 2;
      const col = anyErr ? CSS.err : (energy > 0.55 ? '#a594ff' : '#8a7dff');

      cx.clearRect(0, 0, W, W);
      cx.save();
      cx.translate(c, c);
      cx.rotate(t * 0.08);
      cx.strokeStyle = col;
      cx.globalAlpha = 0.22;
      cx.lineWidth = 1;
      cx.beginPath();
      cx.arc(0, 0, W * 0.44, 0, Math.PI * 2);
      cx.stroke();
      cx.restore();

      const R = W * 0.32;
      const nr = W * 0.055;

      AGENTS.forEach((a, i) => {
        const ang = -Math.PI / 2 + (i * 2 * Math.PI) / AGENTS.length + t * 0.18;
        const x = c + Math.cos(ang) * R;
        const y = c + Math.sin(ang) * R;
        const s = state[a.id];
        const color = CSS[s] || CSS.idle;

        cx.save();
        cx.globalAlpha = s === 'idle' ? 0.2 : s === 'run' ? 0.95 : 0.42;
        cx.strokeStyle = color;
        cx.lineWidth = s === 'run' ? 2 : 1.2;
        if (s === 'run') {
          cx.setLineDash([6, 6]);
          cx.lineDashOffset = -t * 60;
        }
        cx.beginPath();
        cx.moveTo(c, c);
        cx.lineTo(x, y);
        cx.stroke();
        cx.restore();

        cx.save();
        cx.fillStyle = 'rgba(12,9,28,.92)';
        cx.strokeStyle = color;
        cx.lineWidth = s === 'run' ? 2.4 : 1.5;
        if (s !== 'idle') {
          cx.shadowColor = color;
          cx.shadowBlur = s === 'run' ? 18 : 8;
        }
        cx.beginPath();
        cx.arc(x, y, nr, 0, Math.PI * 2);
        cx.fill();
        cx.stroke();
        cx.restore();

        cx.globalAlpha = 1;
        cx.textAlign = 'center';
        cx.textBaseline = 'middle';
        cx.font = `${nr}px serif`;
        cx.fillStyle = '#fff';
        cx.fillText(a.icon, x, y);

        cx.font = `700 ${Math.max(9, W * 0.026)}px "Space Grotesk", sans-serif`;
        cx.fillStyle = s === 'idle' ? '#918dbb' : color;
        const label = pct[a.id] != null
          ? `${a.name} ${Math.round(pct[a.id])}%`
          : a.name;
        cx.fillText(label, x, y + nr + W * 0.032);
      });

      const g = cx.createRadialGradient(c, c, 0, c, c, W * 0.16);
      g.addColorStop(0, 'rgba(255,255,255,.95)');
      g.addColorStop(0.25, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      cx.fillStyle = g;
      cx.beginPath();
      cx.arc(c, c, W * 0.16, 0, Math.PI * 2);
      cx.fill();
    }

    function loop(now) {
      if (!running) return;
      if (isCalm()) {
        raf = 0;
        draw(now, true);
        return;
      }
      raf = requestAnimationFrame(loop);
      draw(now, false);
    }

    coreStart = function () {
      running = true;
      fit();
      if (isCalm()) draw(performance.now(), true);
      else {
        last = performance.now();
        t0 = last;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(loop);
      }
    };

    coreStop = function () {
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    };

    coreRenderStatic = function (now) {
      if (running) draw(now || performance.now(), true);
    };

    coreResume = function () {
      if (!running) return;
      if (isCalm()) draw(performance.now(), true);
      else {
        cancelAnimationFrame(raf);
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };

    if (window.ResizeObserver) {
      new ResizeObserver(() => {
        fit();
        if (isCalm() && running) draw(performance.now(), true);
      }).observe(coreCanvas);
    }
  }

  /* ============================================================
     PUBLIC API
     ============================================================ */
  const api = {
    set(id, s, p) {
      if (!(id in state)) return;
      state[id] = s;
      pct[id] = p;
      const err = AGENTS.some(a => state[a.id] === 'err');
      if (err !== anyErr) {
        anyErr = err;
        setAuroraError(err ? 1 : 0);
      }
      coreSetAgent(id, s, p);
      if (isCalm()) coreRenderStatic(performance.now());
    },

    busy(b) {
      energyTarget = b ? 1 : 0.15;
      coreBusy(!!b);
      setAuroraEnergy(b ? 1 : 0.15);
      if (isCalm()) coreRenderStatic(performance.now());
    },

    start() {
      coreStart();
      if (isCalm()) auroraFrame(performance.now(), true);
    },

    stop() {
      coreStop();
    }
  };

  /* quality changes */
  document.addEventListener('cf:quality', () => {
    if (isCalm()) {
      auroraFrame(performance.now(), true);
      coreRenderStatic(performance.now());
    } else {
      auroraResume();
      coreResume();
    }
  });

  if (reduce.addEventListener) {
    reduce.addEventListener('change', () => {
      document.dispatchEvent(new CustomEvent('cf:quality'));
    });
  }

  initAurora();

  if (coreCanvas) {
    if (window.THREE) initThree();
    else init2D();
  }

  window.HOLO = api;
})();