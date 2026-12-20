/* =========================================================
   World — three.js のシーン、紙の小道具、ステージの組み立て
   v2: 軽量化（Lambert・影1枚・画質自動調整）／ランダム生成の子ども部屋
   ========================================================= */
(function () {
  const W = {};
  let renderer, scene, camera, maxAniso = 4;
  const PATH_Z = 0.6;
  W.PATH_Z = PATH_Z;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

  W.init = function (container) {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // 解像度は控えめに（重さの一番の原因）。実際の値は resize で画素数の上限内に収める
    // 描く細かさの上限。PCは1.25まで（重くならないように）、高精細なスマホ・タブレットは1.75まで
    const touch = matchMedia('(pointer: coarse)').matches;
    W.dpr = Math.min(window.devicePixelRatio || 1, touch ? 1.75 : 1.25);
    renderer.setPixelRatio(W.dpr);
    // 影は毎コマ描き直さない（必要なときだけ更新）
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    container.appendChild(renderer.domElement);
    maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 200);
    camera.position.set(4, 3.6, 13);
    W.renderer = renderer; W.scene = scene; W.camera = camera;
    W.resize();
    window.addEventListener('resize', W.resize);
  };

  // 画質の自動調整（重いときは解像度→影の順に落とす）
  W.setQuality = function (dpr, shadows) {
    W.dpr = dpr; W.resize();
    if (shadows !== undefined && renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows;
      scene.traverse(o => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); } });
    }
  };

  W.resize = function () {
    const w = window.innerWidth, h = window.innerHeight, a = w / h;
    // 描く画素数の上限（約220万＝フルHD強）。大きい画面・高DPIでも重くならないように
    const MAX_PX = 2.2e6;
    // ただし等倍（1）より下げると全体がぼやけるので、下げるのは 1 まで
    const floorPR = Math.min(1, window.devicePixelRatio || 1);
    renderer.setPixelRatio(Math.max(floorPR, Math.min(W.dpr, Math.sqrt(MAX_PX / (w * h)))));
    renderer.setSize(w, h);
    const ctrl = 0, vh = h, va = w / vh;   // 縦画面もゲーム画面は全面
    camera.aspect = va;
    // 縦長のときは「横にどれだけ見えるか」を一定にして画角を決める（床ばかり映らないように）
    camera.fov = va >= 1.1 ? 36 : Math.max(30, Math.min(56, 2 * Math.atan(3.8 / (va * 15.5)) * 180 / Math.PI));
    W.lookY = va >= 1.1 ? 2.4 : 2.75;
    if (ctrl > 0) camera.setViewOffset(w, vh, 0, 0, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    W.camDist = va >= 1.6 ? 13 : va >= 1.1 ? 13 * Math.pow(1.6 / va, 0.7) : 15.5;
  };

  // 紙の絵用テクスチャ：透明部分の色を紙の色で埋めてからアップロード
  // （そのままだと縮小時に透明部分の黒がにじんで、ふちが黒くボツボツ見える）
  W.paperTex = function (canvas) {
    const w = canvas.width, h = canvas.height;
    const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const sr = (h - 1 - y) * w * 4, dr = y * w * 4;
      for (let x = 0; x < w * 4; x += 4) {
        const a = d[sr + x + 3];
        if (a < 8) { out[dr + x] = 251; out[dr + x + 1] = 246; out[dr + x + 2] = 234; out[dr + x + 3] = 0; }
        else { out[dr + x] = d[sr + x]; out[dr + x + 1] = d[sr + x + 1]; out[dr + x + 2] = d[sr + x + 2]; out[dr + x + 3] = a; }
      }
    }
    const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = maxAniso;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };

  W.tex = function (canvas) {
    const t = new THREE.CanvasTexture(canvas);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = maxAniso;
    return t;
  };

  const sharpen = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('texture2D( map, vUv )', 'texture2D( map, vUv, -0.5 )'); };
  W.sharpen = sharpen;
  // 紙の板（下端中央 or pivot[px,py] が原点）
  W.paper = function (src, h, o = {}) {
    const t = src.isTexture ? src : (o.basic ? W.tex(src) : W.paperTex(src));
    const img = t.image, w = o.w || h * img.width / img.height;
    const geo = new THREE.PlaneGeometry(w, h);
    if (o.pivot) { const s = h / img.height; geo.translate(w / 2 - o.pivot[0] * s, o.pivot[1] * s - h / 2, 0); }
    else geo.translate(o.anchorX || 0, o.center ? 0 : h / 2, 0);
    let mat;
    if (o.basic) {
      mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: !o.additive, side: THREE.DoubleSide, fog: o.fog !== false, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending, color: o.color || 0xffffff, opacity: o.opacity == null ? 1 : o.opacity });
    } else if (o.unlit) {
      // 明かりの影響を受けない、絵のままの色（サンタと同じ）
      mat = new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.08, alphaToCoverage: true, side: THREE.DoubleSide, toneMapped: false, fog: false });
    } else {
      // alphaToCoverage：ふちをなめらかに（アンチエイリアス）
      mat = new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.08, alphaToCoverage: true, side: THREE.DoubleSide, color: o.color || 0xffffff });
      if (o.glow) { mat.emissive = new THREE.Color(0xffffff); mat.emissiveMap = t; mat.emissiveIntensity = o.glow; }
    }
    // 絵を少しくっきり：遠くで使う縮小版（ミップマップ）を一段手前のものに寄せる（LODバイアス）
    if (!o.additive) mat.onBeforeCompile = sharpen;
    const m = new THREE.Mesh(geo, mat);
    if (!o.basic) {
      m.castShadow = o.cast !== false; m.receiveShadow = !!o.receive;
      if (m.castShadow) m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t, alphaTest: 0.45, side: THREE.DoubleSide });
    }
    m.userData.w = w; m.userData.h = h;
    return m;
  };

  W.blob = function (size) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.45),
      new THREE.MeshBasicMaterial({ map: W.tex(Sprites.get('blob')), transparent: true, depthWrite: false, opacity: 0.75 }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.015; m.renderOrder = 1;
    return m;
  };

  const _v = new THREE.Vector3();
  W.project = function (v) {
    _v.copy(v).project(camera);
    return { x: (_v.x * 0.5 + 0.5) * window.innerWidth, y: (-_v.y * 0.5 + 0.5) * window.innerHeight, behind: _v.z > 1 };
  };

  // 影の更新：部屋が組み上がる最初の数秒は毎コマ、その後は6コマに1回（月の光は動かないので十分）
  let frameNo = 0;
  W.shadowBurst = 0;
  W.render = function () {
    frameNo++;
    if (renderer.shadowMap.enabled && (W.shadowBurst > 0 || frameNo % 6 === 0)) renderer.shadowMap.needsUpdate = true;
    if (W.shadowBurst > 0) W.shadowBurst--;
    renderer.render(scene, camera);
  };

  /* ---------------- ビルドの部品 ---------------- */
  function easeOutBack(k) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); }

  function newStage(id) {
    const root = new THREE.Group(); scene.add(root);
    const st = { id, root, pops: [], updaters: [], sleepers: [], hides: [], creaks: [], toys: [], moons: [], interacts: [], t: 0 };
    W.shadowBurst = 200;   // 家具が起き上がる間は影を毎コマ更新
    st.add = function (src, h, x, z, o = {}) {
      const m = W.paper(src, h, o);
      m.position.set(x, o.y || 0, z);
      if (o.ry) m.rotation.y = o.ry;
      root.add(m);
      if (o.pop !== false && !o.basic) st.pops.push({ m, d: 0.1 + Math.max(0, x) * 0.02 + (o.popDelay || 0) });
      return m;
    };
    st.update = function (dt) {
      st.t += dt;
      for (const p of st.pops) {
        if (p.done) continue;
        const k = Math.min(1, Math.max(0, (st.t - p.d) / 0.55));
        p.m.rotation.x = -(1 - easeOutBack(k)) * 1.45;
        p.m.visible = st.t > p.d - 0.05;
        if (k >= 1) { p.m.rotation.x = 0; p.done = true; }
      }
      st.updaters.forEach(f => f(dt, st.t));
    };
    st.dispose = function () {
      scene.remove(root);
      root.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        mats.forEach(m => { ['map', 'emissiveMap'].forEach(k => m[k] && m[k].dispose()); m.dispose(); });
        if (o.customDepthMaterial) o.customDepthMaterial.dispose();
      });
    };
    return st;
  }

  function tiled(canvas) { const t = W.tex(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }

  function rectMesh(x1, y1, x2, y2, z, mat, tileW, tileH) {
    const g = new THREE.PlaneGeometry(x2 - x1, y2 - y1);
    const p = g.attributes.position, uv = g.attributes.uv, cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + cx) / tileW, (p.getY(i) + cy) / tileH);
    const m = new THREE.Mesh(g, mat); m.position.set(cx, cy, z); m.receiveShadow = true;
    return m;
  }

  function wall(st, canvas, tile, x0, x1, height, z, holes, color) {
    const mat = new THREE.MeshLambertMaterial({ map: tiled(canvas), color: color || 0xffffff });
    let cur = x0;
    holes.slice().sort((a, b) => a.x - b.x).forEach(h => {
      const a = h.x - h.w / 2, b = h.x + h.w / 2;
      if (a > cur) st.root.add(rectMesh(cur, 0, a, height, z, mat, tile, tile));
      if (h.h < height) st.root.add(rectMesh(a, h.h, b, height, z, mat, tile, tile));
      cur = b;
    });
    if (cur < x1) st.root.add(rectMesh(cur, 0, x1, height, z, mat, tile, tile));
  }

  function floor(st, canvas, tile, x0, x1, z0, z1, y = 0) {
    const mat = new THREE.MeshLambertMaterial({ map: tiled(canvas) });
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    const p = g.attributes.position, uv = g.attributes.uv, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + cx) / tile, (p.getY(i) - cz) / tile);
    const m = new THREE.Mesh(g, mat); m.rotation.x = -Math.PI / 2; m.position.set(cx, y, cz); m.receiveShadow = true;
    st.root.add(m); return m;
  }

  function decal(st, canvas, x, z, w, d, o = {}) {
    const t = W.tex(canvas); if (o.repeatU) { t.wrapS = THREE.RepeatWrapping; t.repeat.set(o.repeatU, 1); }
    const mat = o.additive
      ? new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: o.opacity == null ? 1 : o.opacity })
      : new THREE.MeshLambertMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, o.y || 0.012, z); m.receiveShadow = !o.additive; st.root.add(m); return m;
  }

  function sideWall(st, canvas, tile, x, height, z0, z1) {
    const mat = new THREE.MeshLambertMaterial({ map: tiled(canvas), color: 0xb8b8c8 });
    const g = new THREE.PlaneGeometry(z1 - z0, height);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i)) / tile, (p.getY(i) + height / 2) / tile);
    const m = new THREE.Mesh(g, mat); m.rotation.y = x < 5 ? Math.PI / 2 : -Math.PI / 2; m.position.set(x, height / 2, (z0 + z1) / 2); m.receiveShadow = true;
    st.root.add(m);
  }

  function baseboard(st, x0, x1, z, col = 0xf1e8d8) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.28, 0.08), new THREE.MeshLambertMaterial({ color: col }));
    m.position.set((x0 + x1) / 2, 0.14, z + 0.04); m.receiveShadow = true; st.root.add(m);
  }

  const DOOR_H = 3.9, DOOR_W = DOOR_H * 180 / 380;
  W.DOOR_W = DOOR_W; W.DOOR_H = DOOR_H;
  function doorway(st, x, z, kind, interior, opts = {}) {
    const w = DOOR_W, h = DOOR_H;
    const inTex = W.tex(Sprites.get(interior === 'warm' ? 'warm' : 'dark'));
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w + 1.2, h + 0.4), new THREE.MeshBasicMaterial({ map: inTex, fog: false }));
    back.position.set(x, (h + 0.4) / 2, z - 1.4); st.root.add(back);
    const inFloor = new THREE.Mesh(new THREE.PlaneGeometry(w + 1.2, 1.4), new THREE.MeshBasicMaterial({ color: interior === 'warm' ? 0x5a3420 : 0x0c0b10 }));
    inFloor.rotation.x = -Math.PI / 2; inFloor.position.set(x, 0.005, z - 0.7); st.root.add(inFloor);
    [-1, 1].forEach(s => { const side = new THREE.Mesh(new THREE.PlaneGeometry(1.4, h + 0.4), new THREE.MeshBasicMaterial({ color: interior === 'warm' ? 0x3a2414 : 0x08080c })); side.rotation.y = -s * Math.PI / 2; side.position.set(x + s * (w / 2 + 0.6), (h + 0.4) / 2, z - 0.7); st.root.add(side); });
    const fmat = new THREE.MeshLambertMaterial({ color: opts.frame || 0xf3ece0 });
    const fl = new THREE.Mesh(new THREE.BoxGeometry(0.16, h + 0.16, 0.16), fmat); fl.position.set(x - w / 2 - 0.08, (h + 0.16) / 2, z + 0.06);
    const fr = fl.clone(); fr.position.x = x + w / 2 + 0.08;
    const ft = new THREE.Mesh(new THREE.BoxGeometry(w + 0.32, 0.16, 0.16), fmat); ft.position.set(x, h + 0.08, z + 0.06);
    [fl, fr, ft].forEach(m => { m.castShadow = true; m.receiveShadow = true; st.root.add(m); });
    if (opts.noPanel) return { x, setOpen() { }, p: 1 };
    const pivot = new THREE.Group(); pivot.position.set(x - w / 2, 0, z + 0.02);
    const panel = W.paper(Sprites.get('door', kind), h, { w, receive: true });
    panel.position.x = w / 2; pivot.add(panel); st.root.add(pivot);
    // ドアを開けたときに見える裏側。名札のない裏用の絵（ドアノブは開く側）を裏向きに貼る
    panel.material.side = THREE.FrontSide;
    const backP = W.paper(Sprites.get('door', kind, true), h, { w, receive: true, cast: false });
    backP.material.side = THREE.FrontSide; backP.rotation.y = Math.PI; backP.position.set(w / 2, 0, -0.005);
    pivot.add(backP);
    return { x, z, pivot, panel, p: 0, setOpen(p) { this.p = Math.max(0, Math.min(1, p)); pivot.rotation.y = -this.p * 1.7; } };
  }

  // 影は部屋全体を一度にカバーして固定（カメラに合わせて動かすと影がチラつくため）
  function moonLight(st, color, intensity, pos, cx, halfW = 13) {
    const d = new THREE.DirectionalLight(color, intensity);
    d.position.set(cx + pos[0], pos[1], pos[2]); d.target.position.set(cx, 0, -1);
    d.castShadow = true;
    const ms = halfW > 14 ? 2048 : 1024; d.shadow.mapSize.set(ms, ms);
    const c = d.shadow.camera; c.left = -halfW; c.right = halfW; c.top = 10; c.bottom = -4; c.near = 1; c.far = 50;
    d.shadow.bias = -0.0008; d.shadow.normalBias = 0.03;
    st.root.add(d); st.root.add(d.target);
    return d;
  }

  function point(st, color, intensity, dist, x, y, z) {
    const p = new THREE.PointLight(color, intensity, dist, 2); p.position.set(x, y, z); st.root.add(p); return p;
  }

  function makeSleeper(st, def) {
    const s = Object.assign({ range: 7, talks: [], canPeek: false, base: null }, def);
    if (s.mesh) s.base = { x: s.mesh.position.x, y: s.mesh.position.y, rz: s.mesh.rotation.z };
    s.setTex = function (k) {
      if (s.mesh && s.tex && s.tex[k]) { s.mesh.material.map = s.tex[k]; if (s.mesh.customDepthMaterial) s.mesh.customDepthMaterial.map = s.tex[k]; }
      if (s.onTex) s.onTex(k);
    };
    st.sleepers.push(s); return s;
  }

  function texSet(name, keys) { const o = {}; keys.forEach(k => o[k] = W.paperTex(Sprites.get(name, k))); return o; }

  /* ---------------- ステージ ---------------- */
  const builders = {};

  // ① 子ども部屋の前（ろうか）
  builders.hallway = function () {
    const st = newStage('hallway');
    st.name = 'こども部屋の前'; st.minX = 0.6; st.maxX = 5.2; st.startX = 1.4; st.camMin = 3.6; st.camMax = 3.6;
    st.bgColor = 0x07070d;
    const DX = 5.2;
    const holes = [{ x: DX, w: DOOR_W, h: DOOR_H }, { x: -3.2, w: DOOR_W, h: DOOR_H }];
    const wp = Sprites.get('wallpaper', 'hall');
    wall(st, wp, 2.2, -9, 16, 12, -3, holes);
    wall(st, Sprites.get('wallpaper', 'wainscot'), 1.7, -9, 16, 1.7, -2.97, holes);
    floor(st, Sprites.get('floor', 'darkwood'), 3, -12, 20, -3, 16);
    decal(st, Sprites.get('runner'), 3.5, 0.5, 25, 1.8, { repeatU: 25 / 2.6 });
    doorway(st, -3.2, -3, 'wood', 'warm', { noPanel: true });
    const kd = doorway(st, DX, -3, 'kids', 'dark');
    st.add(Sprites.get('frame', 1), 1.2, 0.6, -2.96, { y: 3.6, pop: false });
    st.add(Sprites.get('frame', 0), 1.0, 2.5, -2.96, { y: 4.1, pop: false });
    st.add(Sprites.get('frame', 2), 1.0, 11.4, -2.96, { y: 4.0, pop: false });
    // 廊下のクリスマスツリー
    st.add(Sprites.get('tree'), 4.3, 8.3, -2.3);
    st.add(Sprites.get('giftPile'), 0.9, 8.3, -1.7);
    const bulbs = [], cols = ['255,90,90', '120,170,255', '255,220,110', '255,140,220', '150,255,170'];
    for (let i = 0; i < 14; i++) {
      const t = Math.random(), y = 1.05 + (1 - t) * 2.7, half = 0.28 + t * 1.05;
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: W.tex(Sprites.get('glow', cols[i % 5])), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      b.position.set(8.3 + (Math.random() * 2 - 1) * half * 0.85, y, -2.2); b.userData.ph = Math.random() * 6; st.root.add(b); bulbs.push(b);
    }
    const tl = point(st, 0xffc8a0, 1.0, 7, 8.3, 2.4, -1.4);
    st.updaters.push((dt, t) => { bulbs.forEach(b => { b.material.opacity = 0.35 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2.4 + b.userData.ph)); }); tl.intensity = 0.9 + Math.sin(t * 1.7) * 0.2; });
    st.add(Sprites.get('photoTable'), 2.0, 11.3, -2.6);
    st.add(Sprites.get('plant'), 2.4, 13.2, -2.5);
    st.add(Sprites.get('shoeRack'), 1.55, 1.5, -2.6, { unlit: true });   // スリッパはメンバーカラーがわかるように、暗くしない
    point(st, 0xff9a50, 1.0, 7, -3.2, 2.2, -2.2);
    st.root.add(new THREE.HemisphereLight(0x6a7ab4, 0x1a120c, 0.6));
    moonLight(st, 0x9fb2e6, 0.35, [-4, 14, 12], 3.6, 12);
    st.interacts.push({ type: 'holdDoor', x: DX, range: 1.0, door: kd, label: 'そっと開ける' });
    st.tip = 'ドアの前に立って、ボタンを長押し…ゆ〜っくり開けよう';
    st.goal = 'こども部屋のドアをそっと開けよう';
    return st;
  };

  // ② 子ども部屋（毎回ランダム）
  builders.bedroom = function () {
    const st = newStage('bedroom');
    // 部屋の広さ：5種類を各20%（超ひろいは距離がかなり長い）
    const sizeKey = pick(['short', 'mid', 'long', 'xlong', 'huge']);
    const L = { short: 10.5, mid: 14, long: 18, xlong: 22, huge: 30 }[sizeKey] + rand(-0.5, 0.5);
    st.sizeLabel = { short: 'せまい部屋', mid: 'ふつうの部屋', long: 'ひろい部屋', xlong: 'とてもひろい部屋', huge: '超ひろい部屋' }[sizeKey];
    const bedX = L + 2.7, RW = L + 6.4;
    st.name = 'こども部屋'; st.minX = 1.3; st.maxX = L; st.startX = 2.3; st.camMin = 5.6; st.camMax = Math.max(5.6, L - 0.5);
    st.bgColor = 0x07070d; st.length = L;
    const wp = Sprites.get('wallpaper', 'kids');
    wall(st, wp, 2.2, -1, RW, 12, -3, [{ x: 1.3, w: DOOR_W, h: DOOR_H }], 0xa9b6d6);
    sideWall(st, wp, 2.2, -1, 12, -3, 7); sideWall(st, wp, 2.2, RW, 12, -3, 7);
    baseboard(st, -1, RW, -3);
    floor(st, Sprites.get('floor', 'carpet'), 2.5, -8, RW + 8, -3, 16).material.color.setHex(0x8f93b0);
    const door = doorway(st, 1.3, -3, 'kids', 'dark', { frame: 0xe9e1d2 });

    // ---- 配置（隠れ場所どうしは横に重ならないように並べる） ----
    const start = 3.7, end = L - 1.5;
    const HIDE = { toyBox: ['toyBox', 1.9, 'おもちゃ箱'], teddy: ['teddy', 2.6, 'くまのぬいぐるみ'], plant: ['plant', 2.7, 'かんようしょくぶつ'], basket: ['basket', 1.9, 'せんたくかご'] };
    const widthOf = (k) => { const [sp, h] = HIDE[k]; const c = Sprites.get(sp); return h * c.width / c.height; };
    const types = shuffle(Object.keys(HIDE));
    let H = Math.max(1, Math.min(6, Math.round((L - 6) / 4)));
    const left = start - 0.6, right = end + 1.2;
    const typeAt = (i) => types[i % types.length];   // 種類より数が多いときはくり返し使う
    const sumW = (n) => { let t = 0; for (let i = 0; i < n; i++) t += widthOf(typeAt(i)); return t; };
    while (H > 1 && sumW(H) + 0.4 * (H + 1) > right - left) H--;
    const slack = Math.max(0, right - left - sumW(H) - 0.4 * (H + 1));
    const hidePl = [];
    let cur = left;
    for (let i = 0; i < H; i++) {
      const k = typeAt(i), w = widthOf(k);
      const x = cur + 0.4 + rand(0, slack / H) + w / 2;
      hidePl.push({ x, k, w }); cur = x + w / 2;
    }
    // ネコとおもちゃは、隠れ場所や互いと重ならない所へ
    const okX = (x, gapHide, others, gapOther) =>
      hidePl.every(h => Math.abs(h.x - x) >= h.w / 2 + gapHide) && others.every(o => Math.abs(o - x) >= gapOther) && Math.abs(x - st.startX) >= 1.2;
    // ペット（犬か猫）：広い部屋は2匹
    const nPets = L >= 20 ? 2 : 1, petX = [];
    for (let t = 0; t < 120 && petX.length < nPets; t++) { const x = rand(start, end); if (okX(x, 0.5, petX, 4)) petX.push(x); }
    const T = L < 12 ? 1 : L < 16 ? 2 : L < 24 ? 3 : 4, toyX = [];
    for (let t = 0; t < 160 && toyX.length < T; t++) { const x = rand(start, end); if (okX(x, 0.15, toyX.concat(petX), 1.6)) toyX.push(x); }
    if (!toyX.length) toyX.push(rand(start, end));
    // きしむ床板（おもちゃ・ネコと重ならない場所）
    const P = L < 12 ? 1 : L < 24 ? 2 : 3, plankX = [];
    for (let tries = 0; tries < 40 && plankX.length < P; tries++) {
      const x = rand(start, end);
      if (toyX.some(t => Math.abs(t - x) < 1.1) || plankX.some(p => Math.abs(p - x) < 1.8) || Math.abs(x - st.startX) < 1) continue;
      plankX.push(x);
    }

    // ---- 窓と月明かり ----
    const nWin = L > 24 ? 3 : L > 15 ? 2 : 1, winX = [];
    for (let tries = 0; tries < 60 && winX.length < nWin; tries++) {
      const x = rand(4, L - 0.5);
      if (winX.some(w => Math.abs(w - x) < 5)) continue;
      winX.push(x);
    }
    const pool = Sprites.get('moonPool');
    winX.forEach(wx => {
      st.add(Sprites.get('window', true), 3.1, wx, -2.96, { y: 1.9, pop: false, glow: 0.35, cast: false });
      st.add(Sprites.get('curtain', '#e6a7c0', '#c983a3'), 4.6, wx - 1.45, -2.82, { y: 0.5, cast: false });
      st.add(Sprites.get('curtain', '#e6a7c0', '#c983a3'), 4.6, wx + 1.45, -2.82, { y: 0.5, cast: false });
      const mx = wx + 0.7;
      decal(st, pool, mx, 0.15, 2.4, 3.6, { additive: true, opacity: 0.95, y: 0.02 });
      st.moons.push({ x: mx, half: 0.95 });
    });

    // ---- 壁の飾り（かぶらない所に） ----
    const used = winX.map(w => [w - 2.3, w + 2.3]);
    const free = (x, r) => !used.some(([a, b]) => x + r > a && x - r < b) && x - r > 2.6;
    const deco = [['bookshelf', 3.0, -2.7, 0, 0.9], ['childDrawing', 1.2, -2.96, 3.4, 0.6], ['frame', 1.1, -2.96, 3.8, 0.6]];
    deco.forEach(([n, h, z, y, r]) => {
      for (let t = 0; t < 30; t++) { const x = rand(3, L + 0.5); if (free(x, r)) { used.push([x - r, x + r]); st.add(n === 'frame' ? Sprites.get('frame', 0) : Sprites.get(n), h, x, z, { y, pop: y === 0 }); break; } }
    });

    // ---- 隠れ場所（奥行きも少しずつずらす） ----
    hidePl.forEach(({ x, k }, i) => {
      const [sp, h, label] = HIDE[k];
      const m = st.add(Sprites.get(sp), h, x, -0.4 - (i % 2) * 0.12);
      st.hides.push({ x, hz: -1.35, label, mesh: m });
    });

    // ---- 床のおもちゃ ----
    const toyKinds = shuffle(['duck', 'car', 'blocks']);
    toyX.forEach((x, i) => {
      const m = st.add(Sprites.get('floorToy', toyKinds[i % 3]), 0.72, x, PATH_Z + 0.35, { cast: true });
      st.toys.push({ x, half: 0.38, mesh: m, kind: toyKinds[i % 3] });
    });

    // ---- きしむ床板 ----
    // きしむ場所は床のひび割れで表示（ほんのり光らせて目立たせる）
    plankX.forEach(x => {
      const m = decal(st, Sprites.get('floorCrack'), x, PATH_Z + 0.2, 2.1, 2.6, { y: 0.02 });
      const ph = Math.random() * 6;
      st.updaters.push((dt, t) => { m.material.opacity = 0.8 + 0.2 * Math.sin(t * 2.5 + ph); });
      st.creaks.push({ x, w: 0.55 });
    });

    // ---- ベッドと子ども ----
    decal(st, Sprites.get('rug'), Math.min(L - 2, 9), 0.6, 6, 2.6);
    const nl = st.add(Sprites.get('nightLight'), 0.9, bedX - 1.6, -2.95, { basic: true, y: 3.7, additive: true, opacity: 0.6 });
    point(st, 0xffd27a, 0.9, 7, bedX - 1.6, 3.4, -2.0);
    st.updaters.push((dt, t) => { nl.material.opacity = 0.55 + Math.sin(t * 1.3) * 0.08; });
    st.add(Sprites.get('bed'), 2.35, bedX, -1.5, { receive: true });
    // 子ども：男の子か女の子をランダムに
    const sex = Math.random() < 0.5 ? 'girl' : 'boy';
    st.childSex = sex;
    const headTex = {}; ['sleep', 'talk', 'peek', 'awake'].forEach(k => headTex[k] = W.paperTex(Sprites.get('childHead', k, sex)));
    headTex.back = W.paperTex(Sprites.get('childBack', sex));
    const head = st.add(headTex.sleep, 0.95, bedX - 1.05, -1.45, { y: 0.46, popDelay: 0.25 });

    // ---- ペット（犬・猫いろいろ） ----
    // 犬か猫かは1匹ずつランダム。名前もランダム（同じ部屋で名前がかぶらないように）
    const usedNames = [];
    const petIntro = [];
    petX.forEach((px, n) => {
      const isDog = Math.random() < 0.5;
      const table = isDog ? Sprites.DOGS : Sprites.CATS;
      const breed = pick(Object.keys(table)), info = table[breed];
      const kind = isDog ? 'dog' : 'cat';
      // 100分の1で、ピカソの本名と同じ名前のペット（#picasso で確定）
      const picasso = n === 0 && (Math.random() < 0.01 || /picasso/.test(location.hash));
      const pool = Sprites.PET_NAMES[kind].filter(nm => !usedNames.includes(nm)), petName = picasso ? Sprites.PICASSO : pick(pool);
      usedNames.push(petName);
      const size = isDog ? (info.size || 1) : 1;
      const tex = { sleep: W.paperTex(Sprites.get(kind, 'sleep', breed)), awake: W.paperTex(Sprites.get(kind, 'awake', breed)) };
      const m = st.add(tex.sleep, isDog ? 1.05 * size : 0.85, px, -0.1 - n * 0.05, { popDelay: 0.15 });
      makeSleeper(st, {
        kind, breed, breedName: info.name, name: petName, picasso, verb: Math.random() < 0.5 ? '見つかった' : 'ばれた', x: px, range: 3.4, hear: 4.5, mesh: m, tex,
        head: new THREE.Vector3(px + 0.55 * (isDog ? size : 1), isDog ? 0.35 + 1.2 * size : 1.4, -0.05),
        talks: isDog ? ['ｸｩｰﾝ…（ドッグフード…）', 'わふ…（おさんぽ…）', 'くぅ〜ん…（ほね…）', 'ﾌｽｰ…（ボール…）'] : ['にゃむ…（サバ缶…）', 'ごろごろ…（カリカリ…）', 'ふみふみ…（またたび…）', 'ﾑﾆｬ…（ねこじゃらし…）'], first: rand(3, 6) + n * 2
      });
      petIntro.push(picasso ? `${info.name}の「${petName}」（！？）` : `${info.name}の「${petName}」`);
    });
    if (petIntro.length) st.tip = `${petIntro.join('と')}も寝ているよ。起こさないように…`;

    st.root.add(new THREE.HemisphereLight(0x6478c0, 0x1a1420, 0.42));
    moonLight(st, 0xb8c8ff, 0.45, [2, 13, 12], RW / 2, RW / 2 + 3);
    const child = makeSleeper(st, {
      kind: 'child', name: 'こども', x: bedX - 1.05, range: Infinity, hear: 12, mesh: head, tex: headTex, head: new THREE.Vector3(bedX - 1.05, 1.75, -1.4), canPeek: true,
      talks: ['サンタさん…', 'ママ…', 'パパ…', 'サンタさんに…あいたい…', 'むにゃ…ケーキ…', 'プレゼント…なにかなぁ…', 'えへへ…ゆき…', 'トナカイさん…'], first: rand(3, 4.5)
    });
    st.child = child;
    st.interacts.push({ type: 'place', x: L - 0.05, range: 0.9, label: 'プレゼントを置く' });
    st.interacts.push({ type: 'exitDoor', x: 1.3, range: 1.1, door, label: 'ドアを開ける' });
    st.presentPos = new THREE.Vector3(L + 0.2, 0, -0.75);
    st.tip = `今夜は「${st.sizeLabel}」。もぞもぞ…が出たら物かげに『隠れる』！`;
    st.goal = 'ベッドの横にプレゼントを置こう';
    return st;
  };

  W.build = function (id) {
    const st = builders[id]();
    scene.background = st.bg || new THREE.Color(st.bgColor || 0x05060c);
    scene.fog = st.fog || null;
    return st;
  };

  // なめらかに追いかけるカメラ
  W.followCam = function (st, x, dt, opts = {}) {
    const narrow = camera.aspect < 1.1;
    const tx = narrow ? Math.max(st.minX + 0.8, Math.min(st.maxX - 0.8, x)) : Math.max(st.camMin, Math.min(st.camMax, x));
    const k = opts.snap ? 1 : 1 - Math.exp(-dt * 3.2);
    const zoom = opts.zoom || 0;
    if (!W._cam || opts.snap) W._cam = { x: tx, y: 3.6, z: W.camDist };
    const c = W._cam;
    const ov = opts.ov;
    if (ov) {   // 決めた位置・向き・画角へなめらかに動かす（ドアにズームアップするとき）
      const kk = 1 - Math.exp(-dt * (ov.rate || 1.6));
      c.x += (ov.x - c.x) * kk; c.y += (ov.y - c.y) * kk; c.z += (ov.z - c.z) * kk;
      camera.fov += (ov.fov - camera.fov) * kk; camera.updateProjectionMatrix(); W._fovOv = true;
      camera.position.set(c.x, c.y, c.z);
      camera.lookAt(c.x, c.y, ov.lz);
      return;
    }
    if (W._fovOv) { W._fovOv = false; W.resize(); }
    c.x += (tx - c.x) * k;
    c.z += (W.camDist - zoom - c.z) * (1 - Math.exp(-dt * 2.5));
    c.y += (3.6 - zoom * 0.08 - c.y) * (1 - Math.exp(-dt * 2.5));
    camera.position.set(c.x, c.y, c.z);
    if (opts.shake) { camera.position.x += (Math.random() - 0.5) * opts.shake; camera.position.y += (Math.random() - 0.5) * opts.shake; }
    camera.lookAt(camera.position.x, W.lookY || 2.4, -1);
  };

  window.World = W;
})();
