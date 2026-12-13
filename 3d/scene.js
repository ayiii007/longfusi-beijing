(() => {
const THREE = window.THREE;
const OrbitControls = window.OrbitControls;
const GLTFLoader = window.GLTFLoader;
const RoomEnvironment = window.RoomEnvironment;
const $ = id => document.getElementById(id);

function failLoad(msg) {
  const el = $('loadMsg');
  if (el) el.textContent = msg;
  throw new Error(msg);
}

if (!THREE || !OrbitControls || !GLTFLoader) {
  failLoad('未加载本地 3D 引擎（vendor/three-bundle.min.js），请保持完整目录结构打开。');
}

try {
  const canvas = $('stage');
  // 3-tier WebGLRenderer fallback for laptop iGPUs, battery-saver mode, and older ANGLE drivers
  function createCompatibleRenderer(cv) {
    const tiers = [
      { opts: { canvas: cv, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'default' }, tier: 1 },
      { opts: { canvas: cv, antialias: false, logarithmicDepthBuffer: false, powerPreference: 'default' }, tier: 2 },
      { opts: { canvas: cv, antialias: false, logarithmicDepthBuffer: false, failIfMajorPerformanceCaveat: false }, tier: 3 },
    ];
    let lastErr = null;
    for (const t of tiers) {
      try {
        const r = new THREE.WebGLRenderer(t.opts);
        if (r && r.getContext()) return { renderer: r, tier: t.tier };
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('WebGL context unavailable');
  }

  let renderer, renderTier;
  try {
    ({ renderer, tier: renderTier } = createCompatibleRenderer(canvas));
  } catch (glErr) {
    failLoad('当前浏览器或设备未开启 WebGL 图形加速（常见于笔记本省电模式或关闭了浏览器硬件加速）。请在浏览器“设置 → 系统与性能”中开启“使用图形加速”，或切换 Chrome / Edge 后刷新页面。');
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, renderTier === 1 ? 2 : 1.25));
  renderer.shadowMap.enabled = renderTier < 3;
  renderer.shadowMap.type = renderTier === 1 ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const DAY_BG = new THREE.Color('#d9e5eb');
  const SUNSET_BG = new THREE.Color('#e8c7a7');
  scene.background = DAY_BG.clone();
  scene.fog = new THREE.FogExp2('#d9e5eb', 0.00095);

  if (RoomEnvironment && renderTier < 3) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.55;
      pmrem.dispose();
    } catch (envErr) {
      console.warn('PMREM skipped on compatibility GPU:', envErr);
    }
  }

  // near=2.0 -> 2000:1 depth precision instead of 5600:1
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 2.0, 2400);
  camera.position.set(188, 148, 252);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI * 0.475;
  controls.minDistance = 16;
  controls.maxDistance = 680;
  controls.target.set(52, 8, 14);

  const hemi = new THREE.HemisphereLight('#fff8eb', '#80887e', 0.72);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#fff2da', 2.35);
  sun.position.set(150, 220, 175);
  sun.castShadow = renderTier < 3;
  const smSize = renderTier === 1 ? 2048 : 1024;
  sun.shadow.mapSize.set(smSize, smSize);
  sun.shadow.camera.left = -280;
  sun.shadow.camera.right = 280;
  sun.shadow.camera.top = 280;
  sun.shadow.camera.bottom = -280;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 850;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  const models = { ancient: null, modern: null };
  let activeEra = 'modern';

  const labelGroups = {
    ancient: new THREE.Group(),
    modern: new THREE.Group(),
  };
  scene.add(labelGroups.ancient, labelGroups.modern);

  function makeLabel(text, x, y, z, bg) {
    const padX = 28;
    const h = 76;
    const font = 'bold 34px "Microsoft YaHei", "PingFang SC", sans-serif';
    const tmp = document.createElement('canvas').getContext('2d');
    tmp.font = font;
    const textW = Math.ceil(tmp.measureText(text).width);
    const w = Math.max(96, textW + padX * 2);

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.font = font;
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect(2, 4, w - 4, h - 8, 16);
    g.fill();
    g.strokeStyle = 'rgba(255,253,247,0.35)';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = '#fffdf7';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 1);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.position.set(x, y, z);
    const scaleH = 5.2;
    sp.scale.set(scaleH * (w / h), scaleH, 1);
    return sp;
  }

  // Blender +Y (North) -> glTF -Z (North), +X -> +X (East), +Z -> +Y (Up)
  // Verified directly against 《乾隆京城全图》 original scan (东钟西鼓; 前西转藏殿/前东大悲殿; 后西圆通殿/后东地藏殿; 西祖师殿/东伽蓝殿)
  const ANCIENT_LABELS = [
    ['南牌楼', -3.35, 13.5, 100.2],
    ['西牌楼', -40.85, 13.5, 58.4],
    ['东牌楼', 34.15, 13.5, 58.4],
    ['山门殿', -3.35, 14.5, 46.2],
    ['鼓楼', -34.55, 15.5, 25.5],
    ['钟楼', 27.85, 15.5, 25.5],
    ['天王殿', -3.35, 15.0, 6.1],
    ['转藏殿', -38.95, 13.0, -18.0],
    ['大悲殿', 32.25, 13.0, -18.0],
    ['慈天广覆殿', -3.35, 25.5, -44.5],
    ['圆通殿', -38.95, 13.0, -64.0],
    ['地藏殿', 32.25, 13.0, -64.0],
    ['万善正觉殿', -3.35, 19.5, -84.0],
    ['西御碑亭', -23.85, 16.5, -99.5],
    ['东御碑亭', 17.15, 16.5, -99.5],
    ['毗卢殿', -3.35, 21.5, -117.0],
    ['祖师殿', -25.15, 13.5, -143.5],
    ['法堂', -3.35, 15.0, -143.5],
    ['伽蓝殿', 18.45, 13.5, -143.5],
    ['金刚殿', -3.35, 14.5, -191.5],
    ['后罩楼', -3.35, 16.0, -212.5],
  ];
  for (const [t, x, y, z] of ANCIENT_LABELS) {
    labelGroups.ancient.add(makeLabel(t, x, y, z, 'rgba(122,56,30,0.88)'));
  }

  const MODERN_LABELS = [
    ['隆福大厦', 0, 38, 10],
    ['隆福文化中心', 0, 45, -24],
    ['人民出版社', -68, 46, 25],
    ['环游天地', 65, 17, 6],
    ['隆福寺南坊', 32, 23, 92],
    ['隆福寺东院', 196, 18, 96],
    ['隆福寺北里', 2, 26, -125],
    ['诺岸酒店', -6, 25, -198],
    ['东宫影剧院', 146, 19, 21],
    ['隆福寺街东口牌坊', 282.3, 15.5, 57.2],
  ];
  for (const [t, x, y, z] of MODERN_LABELS) {
    labelGroups.modern.add(makeLabel(t, x, y, z, 'rgba(34,88,73,0.88)'));
  }

  const loader = new GLTFLoader();
  if (window.DRACOLoader) {
    const dracoLoader = new window.DRACOLoader();
    dracoLoader.setDecoderPath('vendor/draco/');
    loader.setDRACOLoader(dracoLoader);
  }
  function b64ToArrayBuffer(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function ensureInlineIfFileProtocol() {
    if (location.protocol !== 'file:' || window.GLB_B64) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'models/glb-inline.js';
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('无法加载本地离线模型包 models/glb-inline.js'));
      document.head.appendChild(s);
    });
  }

  async function fetchArrayBufferWithProgress(url, label, attempt = 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      const resp = await fetch(url, { signal: controller.signal, cache: 'force-cache' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const total = Number(resp.headers.get('Content-Length') || 0);
      const bar = $('progBar');
      if (!resp.body || !total) {
        if (bar) bar.style.width = '65%';
        $('loadMsg').textContent = `正在下载${label}…`;
        const buf = await resp.arrayBuffer();
        if (bar) bar.style.width = '100%';
        return buf;
      }
      const reader = resp.body.getReader();
      const chunks = [];
      let loaded = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.byteLength;
        const pct = Math.min(99, Math.round((loaded / total) * 100));
        if (bar) bar.style.width = pct + '%';
        $('loadMsg').textContent = `正在下载${label}… ${pct}% (${(loaded / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB)`;
      }
      const merged = new Uint8Array(loaded);
      let off = 0;
      for (const c of chunks) { merged.set(c, off); off += c.byteLength; }
      if (bar) bar.style.width = '100%';
      $('loadMsg').textContent = `正在解析${label}三维网格…`;
      return merged.buffer;
    } catch (err) {
      if (attempt < 3) {
        $('loadMsg').textContent = `网络较慢，正在自动重试（第 ${attempt + 1} 次）…`;
        await new Promise(r => setTimeout(r, 1500 * attempt));
        return fetchArrayBufferWithProgress(url, label, attempt + 1);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  function loadEraModel(era) {
    if (models[era]) return Promise.resolve(models[era]);
    const label = era === 'modern' ? '当代隆福寺模型' : '清代隆福寺模型';
    return ensureInlineIfFileProtocol().then(() => new Promise((resolve, reject) => {
      const onLoaded = gltf => {
        const root = gltf.scene;
        root.traverse(obj => {
          if (obj.isMesh) {
            const nm = (obj.name || '').toLowerCase();
            const isGroundLayer = /ground|plaza|asphalt|road|median|paving|street|courtyard_brick|axial/.test(nm);
            obj.castShadow = !isGroundLayer;
            obj.receiveShadow = true;
          }
        });
        root.visible = (era === activeEra);
        scene.add(root);
        models[era] = root;
        resolve(root);
      };
      if (window.GLB_B64 && window.GLB_B64[era]) {
        try {
          if ($('progBar')) $('progBar').style.width = '85%';
          loader.parse(b64ToArrayBuffer(window.GLB_B64[era]), '', onLoaded, reject);
        } catch (err) {
          reject(err);
        }
      } else {
        fetchArrayBufferWithProgress(`models/${era}_longfusi.glb`, label)
          .then(buf => loader.parse(buf, '', onLoaded, reject))
          .catch(reject);
      }
    }));
  }

  function showLoadError(era, err) {
    console.error(err);
    $('loading').classList.remove('done');
    $('loadMsg').textContent = '模型加载超时或网络中断，请点击重试：' + (err?.message || err);
    const btn = $('retryBtn');
    if (btn) {
      btn.style.display = 'inline-block';
      btn.onclick = () => {
        btn.style.display = 'none';
        if ($('progBar')) $('progBar').style.width = '8%';
        setEra(era);
      };
    }
  }

  const CAM_LABELS = {
    modern:  { aerial: '全景', axis: '中轴', hero: '隆福大厦', north: '北里', east: '东院牌坊' },
    ancient: { aerial: '全景', axis: '中轴', hero: '大雄宝殿', north: '后院', east: '山门牌楼' },
  };

  function setEra(era) {
    document.querySelectorAll('#eraSwitch button').forEach(b => b.classList.toggle('active', b.dataset.era === era));
    activeEra = era;
    const lbls = CAM_LABELS[era] || CAM_LABELS.modern;
    document.querySelectorAll('#camButtons button').forEach(b => {
      if (lbls[b.dataset.cam]) b.textContent = lbls[b.dataset.cam];
    });
    if (!models[era]) {
      $('loading').classList.remove('done');
      if ($('retryBtn')) $('retryBtn').style.display = 'none';
      if ($('progBar')) $('progBar').style.width = '8%';
      $('loadMsg').textContent = '正在准备载入模型…';
      loadEraModel(era)
        .then(() => {
          $('loading').classList.add('done');
          setEra(era);
        })
        .catch(err => showLoadError(era, err));
      return;
    }
    if (models.ancient) models.ancient.visible = (era === 'ancient');
    if (models.modern) models.modern.visible = (era === 'modern');
    updateLabelsVisibility();
  }

  function updateLabelsVisibility() {
    const on = $('showLabels').checked;
    labelGroups.ancient.visible = on && activeEra === 'ancient';
    labelGroups.modern.visible = on && activeEra === 'modern';
  }

  document.querySelectorAll('#eraSwitch button').forEach(b => {
    b.onclick = () => setEra(b.dataset.era);
  });
  $('showLabels').onchange = updateLabelsVisibility;
  $('sunsetMode').onchange = e => {
    const s = e.target.checked;
    scene.background = (s ? SUNSET_BG : DAY_BG).clone();
    scene.fog.color.copy(scene.background);
    sun.color.set(s ? '#ffb66e' : '#fff2da');
    sun.position.set(s ? -210 : 150, s ? 78 : 220, s ? 170 : 175);
    sun.intensity = s ? 2.6 : 2.35;
  };

  // Era-aware architectural camera presets (Blender +Y North -> glTF -Z North, +X East -> +X East)
  const CAM_PRESETS = {
    modern: {
      aerial: { pos: [188, 148, 252], target: [52, 8, 14] },
      axis:   { pos: [26, 54, 162], target: [2, 16, -10] },
      hero:   { pos: [64, 52, 54],  target: [0, 26, -14] },
      north:  { pos: [88, 66, -68], target: [-2, 12, -142] },
      east:   { pos: [316, 20, 74], target: [262, 6, 58] },
    },
    ancient: {
      aerial: { pos: [188, 148, 252], target: [24, 8, -32] },
      axis:   { pos: [26, 46, 152], target: [2, 12, -36] },
      hero:   { pos: [62, 38, 36],  target: [2, 14, -26] },
      north:  { pos: [78, 48, -68], target: [2, 12, -140] },
      east:   { pos: [86, 30, 128], target: [16, 8, 70] },
    },
  };

  let camAnim = null;
  function flyTo(pos, target, duration = 0.85) {
    camAnim = {
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(...pos),
      startTarget: controls.target.clone(),
      endTarget: new THREE.Vector3(...target),
      t: 0,
      duration,
    };
  }

  let currentCamKey = 'aerial';
  document.querySelectorAll('#camButtons button').forEach(b => {
    b.onclick = () => {
      currentCamKey = b.dataset.cam;
      document.querySelectorAll('#camButtons button').forEach(x => x.classList.toggle('active', x === b));
      const setForEra = CAM_PRESETS[activeEra] || CAM_PRESETS.modern;
      const p = setForEra[currentCamKey];
      if (p) flyTo(p.pos, p.target);
    };
  });

  function onResize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  }
  addEventListener('resize', onResize);
  onResize();

  $('loadMsg').textContent = '正在载入当代隆福寺模型…';
  loadEraModel('modern')
    .then(() => {
      setEra('modern');
      $('loading').classList.add('done');
    })
    .catch(err => showLoadError('modern', err));

  window.LONGFUSI_3D = { scene, camera, controls, setEra, flyTo };

  let last = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (camAnim) {
      camAnim.t += dt / camAnim.duration;
      const k = Math.min(1, camAnim.t);
      const ease = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
      controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
      if (k >= 1) camAnim = null;
    }
    controls.update();
    const grp = labelGroups[activeEra];
    if (grp && grp.visible) {
      const streetLevel = camera.position.y < 32;
      for (const sp of grp.children) {
        if (!streetLevel) {
          sp.material.opacity = 1.0;
          sp.visible = true;
        } else {
          const dist = camera.position.distanceTo(sp.position);
          const op = THREE.MathUtils.clamp(1.35 - dist / 155, 0, 1);
          sp.material.opacity = op;
          sp.visible = op > 0.06;
        }
      }
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
} catch (err) {
  console.error(err);
  failLoad('3D 场景初始化失败：' + (err?.message || err));
}
})();
