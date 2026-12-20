/* =========================================================
   ゲーム本体 v2
   こども部屋の前 → ランダム生成のこども部屋 → そっと出る
   ========================================================= */
(function () {
  const $ = (id) => document.getElementById(id);
  const PATH_Z = World.PATH_Z;
  const SPEED = 3.0, SNEAK_SPEED = 1.25, HOLD_DUR = 2.6, TAP_LIMIT = 0.35, PLACE_DUR = 1.1;
  const THIGH = 0.65, SHIN = 0.83;
  const SOLE = [[-0.17, -0.83], [0.47, -0.83], [0.47, -0.66]];   // すねの関節から見た、ブーツの底のかかと・つま先
  const STAGES = ['hallway', 'bedroom'];
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeIO = (k) => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

  const G = { mode: 'boot', stage: null, idx: 0, runT: 0, stats: null, placed: false, phase: '', entryBang: false, whispered: false, shake: 0, zoom: 0, camX: null, look: 0, tasks: [], action: null, t: 0, sneeze: null, bellHinted: false };
  const inp = { l: false, r: false, kl: false, kr: false, sneak: false, ksneak: false };
  const hold = { holding: false, ht: 0, act: null };
  let santa = null, present = null, presentTex = null;

  /* ---------- 初期化 ---------- */
  World.init($('gl'));
  // 絵の中の文字用フォントを読み込んで、読み込めたら文字入りの絵を作り直す
  if (document.fonts && document.fonts.load) {
    Promise.all(['900 34px "Zen Maru Gothic"'].map(f => document.fonts.load(f, 'こどもおもちゃサンタさんへ'))).then(() => Sprites.forget(Sprites.TEXT_SPRITES)).catch(() => { });
  }
  santa = makeSanta();
  loadStage(0, { quiet: true });
  showScreen('captcha');
  G.mode = 'captcha';

  /* =========================================================
     サンタ（関節つき紙人形）
     ========================================================= */
  function makeSanta() {
    const K = Sprites.SANTA_K, PV = Sprites.SANTA_PIVOT, parts = [];
    const mk = (name, back) => {
      const c = Sprites.get('santaPart', name);
      const m = World.paper(c, c.height / (K * Sprites.RES), { pivot: PV[name].map(v => v * Sprites.RES) });
      // サンタだけは夜の暗さの影響を受けず、元の絵の色のまま見せる
      const lit = m.material;
      m.material = new THREE.MeshBasicMaterial({ map: lit.map, alphaTest: 0.08, alphaToCoverage: true, side: THREE.DoubleSide, toneMapped: false }); m.material.onBeforeCompile = World.sharpen;
      lit.dispose();
      m.userData.base = back ? 0.8 : 1; m.userData.part = name; m.material.color.setScalar(m.userData.base);
      m.castShadow = false;   // サンタの影は足元の丸い影で表現（影の描き直しを減らして軽く）
      m.userData.tex = { normal: m.material.map };
      parts.push(m); return m;
    };
    const root = new THREE.Group(), flip = new THREE.Group(), body = new THREE.Group();
    root.add(flip); flip.add(body);
    const legs = [0, 1].map(i => {
      // パーツごとに奥行きをはっきり分ける（関節のちらつき防止）
      const hip = new THREE.Group(); hip.position.set(i ? 0.03 : -0.05, 0, i ? -0.04 : -0.1);
      hip.add(mk('thigh', !i));
      const knee = new THREE.Group(); knee.position.set(0, -THIGH, 0.014); hip.add(knee); knee.add(mk('shin', !i));
      body.add(hip); return { hip, knee };
    });
    const torso = new THREE.Group(); body.add(torso);
    torso.add(mk('torso'));
    const sack = mk('sack'); sack.position.set(-0.06, 0.93, -0.14); torso.add(sack);
    const neck = new THREE.Group(); neck.position.set(0.04, 1.06, 0.02); torso.add(neck); neck.add(mk('head'));
    const arms = [0, 1].map(i => {
      const sh = new THREE.Group(); sh.position.set(i ? -0.01 : -0.07, 0.95, i ? 0.05 : -0.07);
      sh.add(mk('upperArm', !i));
      const el = new THREE.Group(); el.position.set(0, -0.53, 0.014); sh.add(el); el.add(mk('foreArm', !i));
      torso.add(sh); return { sh, el };
    });
    const blob = World.blob(1.6); root.add(blob);
    // 金のサンタのキラキラ
    const sparkTex = World.tex(Sprites.get('glow', '255,220,120'));
    const sparks = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), new THREE.MeshBasicMaterial({ map: sparkTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      m.visible = false; m.userData = { t: Math.random() * 1.5, life: 1.5 }; root.add(m); sparks.push(m);
    }
    World.scene.add(root);
    const pose = { hip: 1.48, lean: 0, tF: 0, kF: 0, tB: 0, kB: 0, aF: 0, eF: 0.2, aB: 0, eB: 0.2, head: 0, sack: 0 };
    return {
      root, flip, body, torso, neck, legs, arms, sack, blob, parts, pose, sparks,
      x: 0, z: PATH_Z, v: 0, facing: 1, flipT: 1, ph: 0, lastStepSign: 0,
      sneakK: 0, hidden: false, hideK: 0, hideSpot: null, placeK: 0, placing: 0, stepK: 0, stepping: null,
      busy: false, auto: null, bellT: 0, inMoon: false, moonK: 0, sneezeK: 0, look: 0
    };
  }

  // 見た目の切り替え（normal / reindeer）
  function setSantaVariant(v) {
    santa.variant = v;
    santa.parts.forEach(m => {
      const T = m.userData.tex;
      if (!T[v]) T[v] = World.paperTex(Sprites.get('santaPart', m.userData.part, v === 'normal' ? undefined : v));
      m.material.map = T[v]; if (m.customDepthMaterial) m.customDepthMaterial.map = T[v];
    });
  }

  function setFacing(d, instant) {
    if (santa.facing === d && !instant) return;
    santa.facing = d;
    if (instant) { santa.flipT = 1; santa.flip.scale.x = d; santa.flip.rotation.y = 0; }
    else { santa.flipT = 0; santa.flipFrom = santa.flip.scale.x; }
  }

  function updateSanta(dt) {
    const s = santa, st = G.stage;
    const frozen = G.sneeze && G.sneeze.active;
    const canMove = G.mode === 'play' && !s.busy && s.placing <= 0 && G.phase !== 'closing' && !hold.holding && !s.auto && !frozen;
    let dir = 0;
    if (canMove) dir = ((inp.r || inp.kr) ? 1 : 0) - ((inp.l || inp.kl) ? 1 : 0);
    const sneaking = (inp.sneak || inp.ksneak) && G.mode === 'play';
    s.sneakK = damp(s.sneakK, sneaking || s.stepping ? 1 : 0, 10, dt);
    if (dir && s.hidden) { s.hidden = false; }
    let tv = 0;
    if (s.auto) {
      const a = s.auto, sp = a.speed || 2.2;
      if (a.x != null) {
        const d = a.x - s.x;
        if (Math.abs(d) > 0.03 && Math.sign(d) !== s.facing) setFacing(Math.sign(d));
        if (Math.abs(d) <= sp * dt) { s.x = a.x; s.auto = null; s.v = 0; a.done(); } else { s.x += Math.sign(d) * sp * dt; tv = Math.sign(d) * sp; s.v = tv; }
      } else {
        const d = a.z - s.z;
        if (Math.abs(d) <= sp * dt) { s.z = a.z; s.auto = null; s.v = 0; a.done(); } else { s.z += Math.sign(d) * sp * dt; s.v = sp * 0.8; }
      }
    } else {
      tv = dir * (sneaking ? SNEAK_SPEED : SPEED);
      s.v = damp(s.v, tv, dir ? 9 : 14, dt);
      if (Math.abs(s.v) < 0.02 && !dir) s.v = 0;
      const nx = clamp(s.x + s.v * dt, st.minX, st.maxX);
      if (nx === s.x && s.v !== 0) s.v = 0;
      s.x = nx;
      if (dir && dir !== s.facing) setFacing(dir);
    }
    const speed = Math.abs(s.v);
    s.moving = speed > 0.12 && !s.auto;

    // 隠れる
    s.hideK = damp(s.hideK, s.hidden ? 1 : 0, 8, dt);
    if (s.hidden) { s.x = damp(s.x, s.hideSpot.x, 7, dt); s.z = damp(s.z, s.hideSpot.hz, 7, dt); }
    else if (!s.auto && G.mode === 'play' && G.phase !== 'closing') s.z = damp(s.z, PATH_Z, 9, dt);

    // 月明かり
    s.inMoon = !s.hidden && st.moons.some(m => Math.abs(s.x - m.x) < m.half);
    s.moonK = damp(s.moonK, s.inMoon ? 1 : 0, 6, dt);

    // 歩行サイクル
    const stride = 1.0 + (1 - s.sneakK) * 0.6;
    s.ph += speed * dt * Math.PI * 2 / (stride * 2);
    const walkN = clamp(speed / 2.4, 0, 1), walkS = clamp(speed / 1.1, 0, 1);
    const amp = (1 - s.sneakK) * 0.5 * walkN + s.sneakK * 0.36 * walkS;
    const stepSign = Math.sign(Math.sin(s.ph));
    if (speed > 0.15 && stepSign !== s.lastStepSign) { SFX.step(s.sneakK > 0.5); }
    s.lastStepSign = stepSign;
    s.placeK = damp(s.placeK, s.placing > 0 || placeHolding() ? 1 : 0, 8, dt);
    if (s.placing > 0) s.placing -= dt;
    s.sneezeK = damp(s.sneezeK, frozen ? 1 : 0, 10, dt);

    // くしゃみ：ヘ…ヘ…で上を向いて、ハックション！で前に頭を振る
    const sz = G.sneeze, sneezeUp = sz && sz.active && !sz.result ? Math.min(1, sz.t / sz.dur) : 0;
    if (s.sneezeT > 0) s.sneezeT -= dt;
    const sneezeHit = s.sneezeT > 0 ? Math.sin((1 - s.sneezeT / s.sneezeD) * Math.PI) * s.sneezeAmp : 0;
    const swing = (p) => Math.sin(p) * amp;
    const kneeSw = (p) => -Math.max(0, Math.sin(p + Math.PI * 0.55)) * amp * 1.7 - 0.06;
    const hk = s.hideK, sk = s.sneakK, pk = s.placeK, stp = s.stepK;
    const T = {
      tF: swing(s.ph) + hk * 1.2 + pk * 0.55 + stp * 0.9,
      kF: kneeSw(s.ph) - sk * 0.32 - hk * 2.0 - pk * 0.95 - stp * 1.3,
      tB: swing(s.ph + Math.PI) + hk * 0.85 + pk * 0.15,
      kB: kneeSw(s.ph + Math.PI) - sk * 0.32 - hk * 1.9 - pk * 0.5,
      lean: -(sk * 0.2 + hk * 0.32 + pk * 0.3 + walkN * 0.05) + s.sneezeK * 0.14 - sneezeHit * 0.5,
      aF: -Math.sin(s.ph) * 0.38 * walkN * (1 - sk) + sk * 0.8 + hk * 0.95 + pk * 0.9 - s.sneezeK * 0.2,
      eF: 0.22 + sk * 1.35 + hk * 0.9 + pk * 0.2 + s.sneezeK * 1.8,
      aB: -Math.sin(s.ph + Math.PI) * 0.38 * walkN * (1 - sk) + sk * 0.55 + hk * 0.7 + pk * 0.4,
      eB: 0.22 + sk * 1.2 + hk * 1.0,
      head: s.sneezeK * (0.22 + 0.2 * sneezeUp) - hk * 0.1 + Math.sin(G.t * 1.3) * 0.02 - sneezeHit * 0.85,
    };
    const P = s.pose, R = sneezeHit > 0.05 ? 30 : 16;
    for (const k in T) P[k] = damp(P[k], T[k], R, dt);
    // 足が床にめりこまないように：ブーツの底（かかと・つま先）のいちばん低い点が床（y=0）に来る腰の高さ
    const footLow = (t, k) => {
      const ky = -THIGH * Math.cos(t), a = t + k, c = Math.cos(a), sn = Math.sin(a);
      let m = Infinity;
      for (const [px, py] of SOLE) { const y = ky + px * sn + py * c; if (y < m) m = y; }
      return m;
    };
    const hipT = -Math.min(footLow(P.tF, P.kF), footLow(P.tB, P.kB)) + 0.005;
    // 上がるときはすぐ（めりこませない）、下がるときはなめらかに
    P.hip = hipT > P.hip ? hipT : damp(P.hip, hipT, 22, dt);
    s.body.position.y = P.hip;
    s.torso.rotation.z = P.lean;
    s.torso.scale.y = 1 + Math.sin(G.t * 2.2) * 0.008 * (1 - walkN);
    s.legs[1].hip.rotation.z = P.tF; s.legs[1].knee.rotation.z = P.kF;
    s.legs[0].hip.rotation.z = P.tB; s.legs[0].knee.rotation.z = P.kB;
    s.arms[1].sh.rotation.z = P.aF; s.arms[1].el.rotation.z = P.eF;
    s.arms[0].sh.rotation.z = P.aB; s.arms[0].el.rotation.z = P.eB;
    s.neck.rotation.z = P.head;
    s.sack.rotation.z = Math.sin(s.ph * 2) * 0.05 * walkN - P.lean * 0.4;

    // ペラッと裏返る（紙のように一度真横を向く）
    if (s.flipT < 1) {
      s.flipT = Math.min(1, s.flipT + dt / 0.3);
      const k = easeIO(s.flipT);
      s.flip.rotation.y = Math.sin(Math.PI * k) * Math.PI * 0.46;
      s.flip.scale.x = k < 0.5 ? s.flipFrom : s.facing;
      s.flip.position.y = Math.sin(Math.PI * k) * 0.12;
    } else { s.flip.rotation.y = 0; s.flip.scale.x = s.facing; s.flip.position.y = 0; }

    // 色（隠れたら暗く、月明かりで明るく）
    const shade = 1 - hk * 0.45 + s.moonK * 0.08;
    s.parts.forEach(m => m.material.color.setScalar(Math.min(1.25, m.userData.base * shade)));
    s.blob.material.opacity = 0.75 * (1 - hk * 0.5);
    s.root.position.set(s.x, 0, s.z);
    const gold = s.variant === 'gold';
    s.sparks.forEach(m => {
      m.visible = gold; if (!gold) return;
      const u = m.userData; u.t += dt;
      if (u.t > u.life) { u.t = 0; u.life = rand(0.8, 1.6); m.position.set(rand(-0.8, 0.8), rand(0.3, 3.3), rand(0.05, 0.25)); }
      const k = u.t / u.life; m.material.opacity = Math.sin(k * Math.PI) * 0.9 * (1 - s.hideK * 0.7); m.position.y += dt * 0.25; m.scale.setScalar(0.6 + Math.sin(k * Math.PI) * 0.7);
    });
    s.look = damp(s.look, s.moving ? s.facing * 1.2 : 0, 1.5, dt);
  }

  /* ---------- 画面 ---------- */
  function showScreen(id) { ['captcha', 'title', 'howto', 'hud', 'result'].forEach(s => { $(s).hidden = s !== id; }); fitScreens(); }
  // 画面の中身がはみ出すときは、スクロールさせずに縮めて1画面に収める
  function fitScreens() {
    if (World.typing && World.typing()) return;   // キーボードが出ているあいだは、カードの大きさを変えない
    const portrait = window.innerWidth < window.innerHeight;
    document.querySelectorAll('.screen:not([hidden]) .card, .screen:not([hidden]) .cap-box, .screen:not([hidden]) .title-wrap').forEach(el => {
      el.style.scale = ''; el.style.translate = '';
      if (portrait && el.classList.contains('title-wrap')) return;   // 縦画面のタイトルは画面いっぱいに配置しているので縮めない
      const pad = el.classList.contains('res-card') ? 44 : 28;
      const k = Math.min(1, (window.innerHeight - pad) / el.offsetHeight, (window.innerWidth - 20) / el.offsetWidth);
      if (k < 1) {
        el.style.scale = k.toFixed(3);
        // 縮めたあと、画面のまん中に来るように位置を合わせる
        const r = el.getBoundingClientRect(), top = el.classList.contains('res-card') ? 8 : 0;
        el.style.translate = `0 ${(window.innerHeight / 2 - (r.top + r.height / 2) + top).toFixed(1)}px`;
      }
    });
  }
  window.addEventListener('resize', fitScreens);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitScreens);
  function fade(on) { $('fade').classList.toggle('on', !!on); return wait(0.5, true); }
  let toastTimer = null;
  function toast(msg, sec = 3.2) {
    const el = $('toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), sec * 1000);
  }
  function floatText(pos, text, cls) {
    const p = World.project(pos); const el = document.createElement('div');
    el.className = 'float ' + (cls || ''); el.textContent = text; el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
    document.body.appendChild(el); setTimeout(() => el.remove(), 1300);
  }
  const headPos = () => new THREE.Vector3(santa.x, 3.6, santa.z);

  /* ---------- 演出用の待ち ---------- */
  function wait(s, real) {
    if (real) return new Promise(r => setTimeout(r, s * 1000));
    return new Promise(r => G.tasks.push({ t: s, update(dt) { this.t -= dt; return this.t <= 0; }, done: r }));
  }
  function tween(dur, fn) { return new Promise(r => G.tasks.push({ t: 0, update(dt) { this.t += dt; fn(Math.min(1, this.t / dur)); return this.t >= dur; }, done: r })); }
  function walkTo(x, speed) { return new Promise(r => { santa.auto = { x, z: null, speed, done: r }; }); }
  function walkZ(z) { return new Promise(r => { santa.auto = { x: null, z, done: r }; }); }

  /* ---------- ステージ ---------- */
  function loadStage(idx, opts = {}) {
    if (G.stage) { G.stage.sleepers.forEach(s => s.el && s.el.remove()); G.stage.dispose(); }
    if (present) { World.scene.remove(present); present = null; }
    G.idx = idx; G.stage = World.build(STAGES[idx]);
    G.camOv = null; santa.root.visible = true;
    const st = G.stage;
    Object.assign(santa, { x: st.startX, z: PATH_Z, v: 0, auto: null, hidden: false, hideK: 0, busy: false, placing: 0, stepping: null, stepK: 0, bellT: 0 });
    setFacing(1, true);
    st.sleepers.forEach(initSleeper);
    st.toys.forEach(t => { t.on = false; });
    st.creaks.forEach(c => { c.on = false; });
    G.phase = ''; G.whispered = false; G.whisperWait = 0; G.camX = null; G.zoom = 0;
    G.sneeze = st.id === 'bedroom' ? { active: false, next: rand(8, 13) } : null;
    $('sneeze').hidden = true;
    hold.holding = false; hold.act = null;
    World.followCam(st, santa.x, 0, { snap: true });
    // 使う絵とシェーダーを先に準備して、遊んでいる最中のカクつきを防ぐ
    if (st.id === 'bedroom' && !presentTex) presentTex = World.paperTex(Sprites.get('present'));
    try { World.renderer.compile(World.scene, World.camera); } catch (e) { }
    if (!opts.quiet) {
      $('hudStageNo').textContent = G.endless ? `${G.houses + 1}件目` : (idx + 1) + '/2';
      $('hudStage').textContent = st.name;
      $('hudGoal').textContent = st.goal;
      if (st.tip) setTimeout(() => toast(st.tip, 4.2), 600);
      SFX.ambient('room');
    }
  }

  async function nextStage() {
    G.mode = 'cut';
    await fade(true);
    loadStage(G.idx + 1);
    if (G.idx === 1 && G.entryBang) {
      const c = G.stage.child;
      toWarn(c, 1.3); c.timer = 3.2;
      setTimeout(() => toast('さっきの「ドンッ」で…もぞもぞしてる！ 動かないで！', 3.5), 650);
    }
    await fade(false);
    G.mode = 'play';
  }

  /* ---------- 開始・終了 ---------- */
  async function startGame(endless) {
    const fromTitle = endless !== undefined;
    if (endless === undefined) endless = G.endless;   // 「もう一度」は同じモードで
    SFX.init();
    G.mode = 'cut';
    await fade(true);
    G.endless = !!endless; G.houses = 0;
    G.stats = { close: 0, creaks: 0, hides: 0, squeaks: 0, bells: 0, sneezes: 0, stifled: 0 };
    G.runT = 0; G.placed = false; G.entryBang = false; G.bellHinted = false;
    // 1/100 金のサンタ（スーパーレア） / 1/50 トナカイの着ぐるみ（レア）
    const r = Math.random(), h = location.hash;
    // 1/100 金 → 1/50 トナカイ → 1/50 雪だるま（#gold #rare #snow で確認用に固定）
    G.rare = /gold/.test(h) ? 'gold' : /rare/.test(h) ? 'reindeer' : /snow/.test(h) ? 'snowman' : /tree/.test(h) ? 'tree'
      : r < 1 / 100 ? 'gold' : r < 1 / 100 + 1 / 50 ? 'reindeer' : r < 1 / 100 + 2 / 50 ? 'snowman' : r < 1 / 100 + 3 / 50 ? 'tree' : null;
    setSantaVariant(G.rare || 'normal');
    $('bdayCount').hidden = true;
    loadStage(0);
    showScreen('hud');
    await fade(false);
    if (G.endless && fromTitle) { showInfIntro(); return; }   // ∞サンタはタイトルから始めたとき、まず遊び方の説明
    beginPlay();
  }
  function beginPlay() {
    if (G.rare) { showRare(RARES[G.rare]); return; }   // 閉じたらゲーム開始
    G.mode = 'play';
  }
  function showInfIntro() {
    G.mode = 'intro';
    const best = Number(lsGet(LS_BEST)) || 0;
    $('infIntroBest').textContent = best > 0 ? `自己ベスト：${best}件` : '';
    $('infIntro').hidden = false; fitScreens();
    SFX.sparkle();
    setTimeout(() => $('infIntroClose').focus(), 50);
  }
  function closeInfIntro() {
    if (G.mode !== 'intro') return;
    SFX.click();
    $('infIntro').hidden = true;
    beginPlay();
  }
  $('infIntroClose').addEventListener('click', closeInfIntro);
  window.addEventListener('keydown', e => { if (G.mode === 'intro' && ['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); closeInfIntro(); } });

  async function goTitle() {
    G.mode = 'cut';
    await fade(true);
    loadStage(0, { quiet: true });
    resetCaptcha();
    showScreen('captcha');
    G.mode = 'captcha';
    await fade(false);
  }

  const sexOf = () => (G.stage && G.stage.childSex) || 'boy';
  function causeOf(cause, who) {
    if (cause === 'oni') return { title: 'ドアのむこうに、なにかいた…！！', sub: 'ドアをドンドンしすぎて、子ども部屋の「なにか」を起こしてしまった…。サンタさんでも、こわいものはこわい。', src: G.scareSrc, photo: true };
    if (who && who.picasso) {
      const dog = who.kind === 'dog';
      return { title: `${who.name}に${who.verb || '見つかった'}！`, sub: (dog ? '「ワンワンワン！」' : '「ニャーッ！」') + 'の声で、子どもが目をさましちゃった…（ピカソの本名と同じ名前のペットでした）', img: () => Sprites.get(who.kind, 'awake', who.breed), rainbow: true };
    }
    if (who && (who.kind === 'cat' || who.kind === 'dog')) {
      const dog = who.kind === 'dog';
      return { title: `${who.breedName ? who.breedName + 'の' : ''}「${who.name}」に見つかった！`, sub: dog ? '「ワンワンワン！」の声で、子どもが目をさましちゃった…' : '「ニャーッ！」の声で、子どもが目をさましちゃった…', img: () => Sprites.get(who.kind, 'awake', who.breed) };
    }
    if (cause === 'bang') return { title: 'ドンッ！ 子どもが目を覚ました…', sub: 'ドアは長押しで、ゆ〜っくり。ポチッとすぐ離すと大きな音がするよ。', img: () => Sprites.get('childHead', 'awake', sexOf(), true) };
    return { title: 'サンタさんを見られちゃった！', sub: '「・・！ サンタさんだ！！」今夜はもう眠れそうにない…', img: () => Sprites.get('childHead', 'awake', sexOf(), true) };
  }

  function caught(sl, cause) {
    if (G.mode === 'caught' || G.mode === 'result' || G.mode === 'won') return;
    G.mode = 'caught';
    hold.holding = false; SFX.holdCreak(false, 0);
    endSneeze(true);
    if (sl.kind === 'child') { sl.facing = 'toward'; }
    sl.state = 'caught'; sl.setTex('awake'); setBubble(sl, 'caught');
    if (sl.kind === 'cat' || sl.kind === 'dog') {
      (sl.kind === 'dog' ? SFX.bark : SFX.meow)();
      const c = G.stage.child; setTimeout(() => { c.facing = 'toward'; c.state = 'caught'; c.setTex('awake'); setBubble(c, 'caught'); }, 700);
    }
    SFX.sting(); G.shake = 0.25; G.zoom = 3; G.camX = (santa.x + sl.x) / 2;
    setTimeout(() => showResult(false, cause || sl.kind, sl), 2100);
  }

  async function win() {
    G.mode = 'won';
    SFX.clear();
    await wait(0.6, true);
    if (G.endless) { G.houses++; return nextHouse(); }
    showResult(true);
  }

  /* =========================================================
     ∞サンタ：バレるまで、つぎのおうちへ配りつづける
     ========================================================= */
  const LS_UNLOCK = 'santa_inf_unlocked', LS_BEST = 'santa_inf_best';
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
  const infUnlocked = () => lsGet(LS_UNLOCK) === '1' || /inf/.test(location.hash);
  const setInfUnlocked = () => lsSet(LS_UNLOCK, '1');

  async function nextHouse() {
    G.mode = 'cut';
    await fade(true);
    G.placed = false; G.entryBang = false;
    loadStage(0);
    await fade(false);
    toast(`${G.houses + 1}件目のおうちへ！（${G.houses}件 配達ずみ）`, 3);
    G.mode = 'play';
  }

  function showEndlessResult(cause, who) {
    SFX.ambient('none'); SFX.holdCreak(false, 0); SFX.fail();
    const n = G.houses, best = Number(lsGet(LS_BEST)) || 0, record = n > best;
    if (record) lsSet(LS_BEST, String(n));
    const c = causeOf(cause, who), s = G.stats;
    setRainbow(c.rainbow);
    const badge = $('resBadge'); badge.textContent = '∞サンタ'; badge.classList.remove('fail');
    $('resImg').src = n > 0 ? presentPortrait() : (c.src || c.img().toDataURL());
    $('resImg').classList.toggle('photo', n === 0 && !!c.photo);
    $('resTitle').textContent = n > 0 ? `${n}件のおうちにプレゼントを届けた！` : 'まだ1件も届けられなかった…';
    $('resSub').innerHTML = `${n + 1}件目で…${c.title.replace(/！$/, '')}。<br>${record && n > 0 ? '<b>自己ベスト更新！</b>' : `自己ベスト：${Math.max(best, n)}件`}`;
    const mis = s.creaks + s.squeaks + s.bells + s.sneezes;
    $('resStats').innerHTML = `<div>届けた<b>${n}件</b></div><div>タイム<b>${fmtTime(G.runT)}</b></div><div>ミス<b>${mis}回</b></div><div>隠れた<b>${s.hides}回</b></div>`;
    showScreen('result');
  }

  // 1/100 のピカソに見つかったときは、結果を虹色でキラキラに
  function setRainbow(on) {
    const card = document.querySelector('.res-card');
    card.classList.toggle('rainbow', !!on);
    $('resOdds').hidden = !on;
    if (on) SFX.sparkle();
  }

  // 上からおりてくるお知らせ
  function topNotice(title, sub) {
    const el = $('topNotice');
    el.innerHTML = `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    SFX.sparkle();
    clearTimeout(topNotice._t); topNotice._t = setTimeout(() => el.classList.remove('show'), 4500);
  }

  function updateInfButton() {
    const b = $('btnInf'), ok = infUnlocked();
    b.classList.toggle('locked', !ok);
    b.textContent = ok ? '∞ サンタ' : '？？？';
    b.setAttribute('aria-label', ok ? '∞サンタ（バレるまで配りつづけるモード）' : 'まだ遊べないモード');
  }

  function showResult(ok, cause, who) {
    G.mode = 'result';
    if (G.endless) return showEndlessResult(cause, who);
    SFX.ambient('none'); SFX.holdCreak(false, 0);
    const s = G.stats || { close: 0, creaks: 0, hides: 0, squeaks: 0, bells: 0, sneezes: 0 };
    // ランクは「自分のミス」だけで決める（子どもやネコが勝手に「・・・？」となったのは数えない）
    const hic = s.creaks + s.squeaks + s.bells + s.sneezes + (G.entryBang ? 2 : 0);
    const badge = $('resBadge');
    if (ok) {
      setRainbow(false);
      const score = hic;
      let rank;
      if (score === 0) rank = ['S', '伝説のサンタ', '足音ひとつ聞こえなかった。あしたの朝が楽しみだね。'];
      else if (score <= 2) rank = ['A', 'しのびあしの達人', '見事なしのびあし！ 朝、きっと大よろこびだよ。'];
      else rank = ['B', 'ヒヤヒヤサンタ', 'ドキドキしたけど、ミッション成功！'];
      badge.textContent = 'MISSION CLEAR'; badge.classList.remove('fail');
      $('resImg').src = presentPortrait(); $('resImg').classList.remove('photo');
      $('resTitle').textContent = '起こさずにプレゼントを置けた！';
      $('resSub').innerHTML = `ランク<b>${rank[0]}</b>「${rank[1]}」<br>${rank[2]}`;
      if (G.rare) { badge.textContent = (G.rare === 'gold' ? '★SUPER RARE★ ' : '★RARE★ ') + 'MISSION CLEAR'; $('resSub').innerHTML += `<br><span class="res-title-badge ${RARES[G.rare].cls}">称号『${RARES[G.rare].name}』</span>`; }
    } else {
      const c = causeOf(cause, who);
      setRainbow(c.rainbow);
      badge.textContent = 'GAME OVER'; badge.classList.add('fail');
      $('resImg').src = c.src || c.img().toDataURL();
      $('resImg').classList.toggle('photo', !!c.photo);
      $('resTitle').textContent = c.title;
      $('resSub').textContent = c.sub;
      SFX.fail();
    }
    const room = G.stage && G.stage.sizeLabel ? `<div>部屋<b>${G.stage.sizeLabel.replace(/の?部屋/, '')}</b></div>` : '';
    $('resStats').innerHTML = `<div>タイム<b>${fmtTime(G.runT)}</b></div><div>ミス<b>${hic}回</b></div><div>隠れた<b>${s.hides}回</b></div>${room}`;
    showScreen('result');
    // ふつうのPLAYで初めてクリア → ∞サンタ解放
    if (ok && !infUnlocked()) { setInfUnlocked(); updateInfButton(); setTimeout(() => topNotice('新しいゲームモードが遊べるようになりました！', 'タイトルの「∞サンタ」から遊べます'), 700); }
  }

  const _portrait = {};
  function presentPortrait() {
    const v = santa.variant || 'normal';
    if (_portrait[v]) return _portrait[v];
    const K = Sprites.SANTA_K, c = Sprites.cnv(300, 300), g = c.getContext('2d');
    // 紙人形を立ち姿で1枚に
    const P = Sprites.SANTA_PIVOT, sc = 0.36, ox = 120, oy = 292;
    const draw = (n, ux, uy) => { const im = Sprites.get('santaPart', n, v === 'normal' ? undefined : v); g.drawImage(im, ox + ux * K * sc - P[n][0] * sc, oy - uy * K * sc - P[n][1] * sc, im.width * sc / Sprites.RES, im.height * sc / Sprites.RES); };
    draw('sack', -0.1, 2.41); draw('thigh', -0.05, 1.48); draw('shin', -0.05, 0.83); draw('torso', 0, 1.48); draw('thigh', 0.03, 1.48); draw('shin', 0.03, 0.83);
    draw('head', 0.04, 2.54); draw('upperArm', -0.01, 2.43); draw('foreArm', -0.01, 1.9);
    g.drawImage(Sprites.get('present'), 170, 180, 115, 115);
    return (_portrait[v] = c.toDataURL());
  }
  function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + String(s).padStart(2, '0'); }

  /* =========================================================
     寝ている子・ネコ
     ========================================================= */
  function initSleeper(sl) {
    sl.state = 'sleep'; sl.timer = sl.first || rand(4, 7); sl.grace = 0; sl.snoreT = rand(1, 3);
    if (sl.kind === 'child') {
      sl.facing = 'toward';
      const raw = sl.setTex;
      sl.setTex = (k) => raw(sl.facing === 'wall' && (k === 'sleep' || k === 'talk' || k === 'peek') ? 'back' : k);
    }
    const el = document.createElement('div'); el.className = 'sb'; el.innerHTML = '<span class="txt"></span>';
    $('bubbles').appendChild(el); sl.el = el; sl.bubble = '';
    setBubble(sl, 'zzz');
  }
  function setBubble(sl, kind, text) {
    const txt = sl.el.firstChild;
    sl.el.className = 'sb ' + kind;
    const html = kind === 'zzz' ? '<i>z</i><i>z</i><i>z</i>' : kind === 'warn' || kind === 'look' ? '・・・？' : kind === 'relief' ? '(気のせいか)' : kind === 'caught' ? '・・！' : kind === 'stir' ? 'もぞもぞ…' : (text || '');
    const key = kind + html;
    if (sl.bubble === key) return;
    sl.bubble = key;
    const n = txt.cloneNode(false); n.innerHTML = html; sl.el.replaceChild(n, txt); sl.w = 0;
  }
  const inRange = (sl) => Math.abs(santa.x - sl.x) < sl.range;
  const noisy = () => santa.moving || hold.holding || (!!santa.auto && !santa.stepping);
  const quietAll = () => G.stage.sleepers.every(s => s.state === 'sleep' || s.state === 'talk' || s.state === 'relief' || s.state === 'roll');

  // ∞サンタでは、件数が進むほど少しずつ起きやすくなる
  const pace = () => G.endless ? Math.min(1.5, 1 + G.houses * 0.05) : 1;
  function toSleep(sl) { sl.state = 'sleep'; sl.timer = (sl.kind === 'child' ? rand(2.6, 5.0) : rand(3.5, 6.5)) / pace(); sl.setTex('sleep'); setBubble(sl, 'zzz'); }
  function toTalk(sl) {
    sl.state = 'talk'; sl.timer = 2.6;
    setBubble(sl, 'talk', sl.talks[(Math.random() * sl.talks.length) | 0]);
    if (sl.kind === 'child') { sl.setTex('talk'); SFX.talk(); } else SFX.snore(sl.kind);
  }
  function toWarn(sl, grace = 0.45) { sl.state = 'warn'; sl.timer = 2.3; sl.grace = grace; sl.setTex('peek'); setBubble(sl, 'warn'); SFX.alert(); }
  function toStir(sl, t = 1.8) { sl.state = 'stir'; sl.timer = t; setBubble(sl, 'stir'); SFX.stir(); }
  function toLook(sl) { sl.state = 'look'; sl.timer = 2.0; sl.grace = 0.15; sl.setTex('peek'); setBubble(sl, 'look'); SFX.alert(); }
  function toRelief(sl) { sl.state = 'relief'; sl.timer = 1.4; sl.setTex('sleep'); setBubble(sl, 'relief'); SFX.relief(); if (G.stats) G.stats.close++; }
  function toRoll(sl) {
    sl.state = 'roll'; sl.timer = 1.6; sl.rollT = 0; sl.rollSwapped = false;
    setBubble(sl, 'talk', sl.facing === 'toward' ? 'ごろん…（かべの方へ）' : 'ごろん…（こっちを向いた）');
    SFX.roll();
  }
  function disturb(srcX, power, label) {
    G.stage.sleepers.forEach(sl => {
      if (sl.state === 'caught') return;
      if (Math.abs(sl.x - srcX) > sl.hear * power) return;
      if (sl.state === 'sleep' || sl.state === 'talk' || sl.state === 'roll') toWarn(sl, 0.6);
    });
  }

  function lookAllowed() {
    const st = G.stage;
    return G.phase !== 'closing' && santa.x < st.maxX - 1.2 && santa.placing <= 0 && !santa.busy;
  }

  function nextEvent(sl) {
    const r = Math.random();
    if (sl.kind === 'child') {
      if (sl.facing === 'wall') {
        if (r < 0.35) return toWarn(sl);
        if (r < 0.62) return toTalk(sl);
        return toRoll(sl);
      }
      if (r < 0.32) return lookAllowed() ? toStir(sl) : toWarn(sl);
      if (r < 0.58) return toWarn(sl);
      if (r < 0.82) return toTalk(sl);
      return toRoll(sl);
    }
    if (r < 0.6 && inRange(sl)) return toWarn(sl);
    return toTalk(sl);
  }

  function seen(sl) {
    if (santa.hidden) return santa.moving;
    if (santa.moving || hold.holding) return true;
    if (santa.inMoon) return true;
    return Math.abs(santa.x - sl.x) < 2.9;
  }

  function updateSleeper(sl, dt) {
    const active = G.mode === 'play';
    sl.timer -= dt;
    switch (sl.state) {
      case 'sleep':
        if (active && sl.timer <= 0) nextEvent(sl);
        sl.snoreT -= dt;
        if (sl.snoreT <= 0) { sl.snoreT = rand(2.5, 4.5); if (active && Math.abs(santa.x - sl.x) < 8) SFX.snore(sl.kind); }
        break;
      case 'talk': if (sl.timer <= 0) toSleep(sl); break;
      case 'roll':
        sl.rollT += dt;
        if (!sl.rollSwapped && sl.rollT > 0.45) { sl.rollSwapped = true; sl.facing = sl.facing === 'toward' ? 'wall' : 'toward'; sl.setTex('sleep'); }
        if (sl.timer <= 0) toSleep(sl);
        break;
      case 'warn':
        if (!active) break;
        sl.grace -= dt;
        if (sl.grace <= 0 && inRange(sl) && noisy()) { caught(sl, sl.kind); return; }
        if (sl.timer <= 0) toRelief(sl);
        break;
      case 'stir': if (active && sl.timer <= 0) toLook(sl); break;
      case 'look':
        if (!active) break;
        sl.grace -= dt;
        if (sl.grace <= 0 && seen(sl)) { caught(sl, 'child'); return; }
        if (sl.timer <= 0) toRelief(sl);
        break;
      case 'relief': if (sl.timer <= 0) toSleep(sl); break;
    }
    const m = sl.mesh; if (!m || !sl.base) return;
    const t = G.t, b = sl.base;
    let y = b.y, rz = b.rz, x = b.x, sy = 1, sx = 1;
    if (sl.state === 'sleep') sy = 1 + Math.sin(t * 2.2) * 0.025;
    else if (sl.state === 'talk') rz = Math.sin(t * 6) * 0.08;
    else if (sl.state === 'stir') { rz = Math.sin(t * 15) * 0.14; x += Math.sin(t * 23) * 0.04; }
    else if (sl.state === 'warn' || sl.state === 'look') { y += 0.08; rz = Math.sin(t * 2) * 0.05; }
    else if (sl.state === 'caught') { y += 0.25; sy = 1.06; }
    else if (sl.state === 'roll') { const k = clamp(sl.rollT / 0.9, 0, 1); sx = Math.abs(Math.cos(k * Math.PI)); y += Math.sin(k * Math.PI) * 0.12; }
    m.position.y = damp(m.position.y, y, 10, dt);
    m.position.x = x; m.rotation.z = damp(m.rotation.z, rz, 12, dt); m.scale.y = sy; m.scale.x = Math.max(0.05, sx);
  }

  const _hp = new THREE.Vector3();
  // left/top ではなく transform で動かす（毎フレームのレイアウト計算を避ける）
  function moveEl(el, x, y) {
    const t = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-100%)`;
    if (el._t !== t) { el._t = t; el.style.transform = t; }
  }
  let bubblesShown = null;
  function placeBubbles() {
    const show = G.mode === 'play' || G.mode === 'cut' || G.mode === 'caught' || G.mode === 'won';
    if (show !== bubblesShown) { bubblesShown = show; $('bubbles').style.display = show ? '' : 'none'; }
    if (!show) return;
    // 吹き出しが重ならないように：子どもの吹き出しを先に置き、ペットの吹き出しはぶつかったら上へずらす
    const placed = [];
    const order = G.stage.sleepers.slice().sort((a, b) => (a.kind === 'child' ? -1 : 0) - (b.kind === 'child' ? -1 : 0));
    order.forEach(sl => {
      _hp.copy(sl.head); if (sl.mesh) _hp.y += sl.mesh.position.y - sl.base.y;
      const p = World.project(_hp);
      if (!sl.w) { sl.w = sl.el.firstChild.offsetWidth || 60; sl.h = sl.el.firstChild.offsetHeight || 30; }
      const half = sl.w / 2 + 8, x = clamp(p.x, half, window.innerWidth - half);
      let y = Math.max(70, p.y);
      for (let pass = 0; pass < 4; pass++) {
        let moved = false;
        for (const o of placed) {
          const hit = Math.abs(x - o.x) < (sl.w + o.w) / 2 + 6 && y > o.y - o.h - 10 && y - sl.h - 10 < o.y;
          if (hit) { y = o.y - o.h - 14; moved = true; }
        }
        if (!moved) break;
      }
      sl.by = sl.by == null ? y : sl.by + (y - sl.by) * 0.3;   // ずれるときは、なめらかに
      placed.push({ x, y, w: sl.w, h: sl.h });
      moveEl(sl.el, x, sl.by);
    });
  }

  /* =========================================================
     隠れる・おもちゃ・床・鈴・くしゃみ
     ========================================================= */
  function nearestHide() { return G.stage.hides.find(h => Math.abs(santa.x - h.x) < 1.3); }
  function toggleHide() {
    if (G.mode !== 'play' || santa.busy || santa.placing > 0 || G.phase === 'closing' || hold.holding || santa.auto || (G.sneeze && G.sneeze.active)) return;
    if (santa.hidden) { santa.hidden = false; return; }
    const h = nearestHide(); if (!h) return;
    santa.hidden = true; santa.hideSpot = h; santa.v = 0; G.stats.hides++; SFX.whoosh();
  }

  function nearToy() {
    for (const t of G.stage.toys) {
      const d = t.x - santa.x;
      if (Math.abs(d) < t.half + 0.05) continue;
      if (Math.abs(d) < 1.15) return t;
    }
    return null;
  }

  function updateFloor(dt) {
    if (G.mode !== 'play') return;
    const st = G.stage, s = santa;
    st.toys.forEach(t => {
      const on = Math.abs(s.x - t.x) < t.half;
      if (on && !t.on && s.moving && !s.stepping) {
        t.on = true; G.stats.squeaks++; SFX.squeak(t.kind); G.shake = 0.08;
        floatText(new THREE.Vector3(t.x, 1.4, t.mesh.position.z), t.kind === 'duck' ? 'ピュッ！' : t.kind === 'car' ? 'ブルルン！' : 'ガラガラッ！', 'creak');
        t.mesh.rotation.z = (Math.random() - 0.5) * 0.6;
        disturb(s.x, 1);
      }
      if (!on) t.on = false;
    });
    st.creaks.forEach(c => {
      const on = Math.abs(s.x - c.x) < c.w;
      if (on && !c.on && s.moving) {
        c.on = true;
        if (s.sneakK > 0.6) { SFX.creak(true); floatText(new THREE.Vector3(s.x, 1.0, PATH_Z), 'ミシ…', ''); }
        else { G.stats.creaks++; SFX.creak(); G.shake = 0.08; floatText(new THREE.Vector3(s.x, 1.0, PATH_Z), 'ギシッ…', 'creak'); disturb(s.x, 1); }
      }
      if (!on) c.on = false;
    });
    // 袋の鈴：ふつうの速さで歩き続けると鳴る
    if (s.moving && s.sneakK < 0.5 && !s.auto) s.bellT += dt; else s.bellT = Math.max(0, s.bellT - dt * 2);
    if (s.bellT > 1.6) {
      s.bellT = 0; SFX.jingleBell(); G.stats.bells++;
      floatText(new THREE.Vector3(s.x - s.facing * 0.5, 2.2, s.z), 'シャラン♪', 'creak');
      disturb(s.x, 0.9);
      if (!G.bellHinted) { G.bellHinted = true; toast('袋の鈴が鳴った！「しのび足」で歩こう', 3.2); }
    }
  }

  function updateSneeze(dt) {
    const sz = G.sneeze; if (!sz) return;
    if (!sz.active) {
      const ok = G.mode === 'play' && G.phase !== 'closing' && !santa.auto && !santa.stepping && santa.placing <= 0 && !hold.holding;
      if (ok) sz.next -= dt;
      if (sz.next <= 0 && ok) startSneeze();
      return;
    }
    if (sz.result) return;
    sz.t += dt;
    const k = Math.min(1, sz.t / sz.dur);
    $('sneezeMark').style.left = (k * 100) + '%';
    if (Math.random() < dt * 3) SFX.sneezeWind();
    if (k >= 1) resolveSneeze(false);
  }
  function startSneeze() {
    const sz = G.sneeze;
    sz.active = true; sz.t = 0; sz.dur = rand(1.5, 1.9); sz.result = null;
    sz.z0 = rand(0.42, 0.76); sz.zw = 0.15;
    santa.v = 0;
    const el = $('sneeze'); el.className = 'sneeze'; el.hidden = false;
    el.querySelector('.sneeze-t').innerHTML = 'ヘ…ヘ…<small>くしゃみが出そう！ 緑に入ったら押す</small>';
    $('sneezeZone').style.left = (sz.z0 * 100) + '%'; $('sneezeZone').style.width = (sz.zw * 100) + '%';
    $('sneezeMark').style.left = '0%';
    SFX.sneezeWind();
  }
  function stifle() {
    const sz = G.sneeze; if (!sz || !sz.active || sz.result) return;
    const k = Math.min(1, sz.t / sz.dur);
    resolveSneeze(k >= sz.z0 && k <= sz.z0 + sz.zw);
  }
  function resolveSneeze(ok) {
    const sz = G.sneeze; sz.result = ok ? 'ok' : 'ng';
    const el = $('sneeze'); el.classList.add(ok ? 'ok' : 'ng');
    if (ok) {
      G.stats.stifled++; SFX.stifle(); santa.sneezeT = santa.sneezeD = 0.45; santa.sneezeAmp = 0.3;
      el.querySelector('.sneeze-t').innerHTML = '…ふぅ。<small>セーフ！</small>';
    } else {
      G.stats.sneezes++; G.shake = 0.35; santa.sneezeT = santa.sneezeD = 0.8; santa.sneezeAmp = 1;
      SFX.sneeze();
      el.querySelector('.sneeze-t').innerHTML = 'ハックション！！<small>やばい…！</small>';
      floatText(headPos(), 'ハックション！', 'creak');
      const c = G.stage.child;
      setTimeout(() => {
        if (G.mode !== 'play') return;
        G.stage.sleepers.forEach(sl => {
          if (sl.state === 'caught') return;
          if (sl.kind === 'child' && sl.facing === 'toward' && lookAllowed()) toStir(sl, 0.9);
          else if (Math.abs(sl.x - santa.x) < sl.hear * 2) toWarn(sl, 0.5);
        });
      }, 350);
    }
    setTimeout(() => endSneeze(), ok ? 700 : 900);
  }
  function endSneeze(immediate) {
    const sz = G.sneeze; if (!sz) return;
    sz.active = false; sz.result = null; sz.next = rand(14, 24);
    $('sneeze').hidden = true;
  }

  /* =========================================================
     アクション（ボタン）
     ========================================================= */
  function currentAction() {
    if (G.mode !== 'play') return null;
    if (G.sneeze && G.sneeze.active) return null;
    if (G.phase === 'closing') return { id: 'close', kind: 'hold', label: 'ドアを\nしめる', door: G.exitDoor };
    if (santa.busy || santa.placing > 0 || santa.auto) return null;
    for (const it of G.stage.interacts) {
      if (Math.abs(santa.x - it.x) > it.range) continue;
      if (it.type === 'holdDoor') return { id: 'hd', kind: 'hold', label: 'ドアを\nそっと開ける', it, door: it.door };
      if (it.type === 'place' && !G.placed) return { id: 'place', kind: 'hold', label: 'プレゼントを\n置く', it };
      if (it.type === 'exitDoor' && G.placed) return { id: 'exit', kind: 'hold', label: 'ドアを\n開ける', it, door: it.door };
    }
    const toy = nearToy();
    if (toy && !santa.hidden) return { id: 'step', kind: 'tap', label: 'おもちゃを\nまたぐ', toy };
    return null;
  }

  function actPress() {
    if (G.sneeze && G.sneeze.active) { stifle(); return; }
    const a = G.action; if (!a || G.mode !== 'play') return;
    if (santa.hidden) santa.hidden = false;
    if (a.kind === 'tap') { doTap(a); return; }
    hold.holding = true; hold.ht = 0; hold.act = a;
    $('btnAct').classList.add('pressing');
  }
  function actRelease() {
    $('btnAct').classList.remove('pressing');
    if (!hold.holding) return;
    hold.holding = false; SFX.holdCreak(false, 0);
    if (hold.act && hold.act.id === 'place') { cancelPlace(); hold.act = null; return; }   // 置く途中で離したら引っこめる
    if (hold.ht < TAP_LIMIT && quietAll() && G.mode === 'play') bang(hold.act);
    hold.act = null;
  }

  function bang(a) {
    SFX.bang();
    floatText(new THREE.Vector3(a.door ? a.door.x : santa.x, 4.2, -2.6), 'ドンッ！！', 'creak');
    if (G.stage.id === 'bedroom') { caught(G.stage.child, 'bang'); return; }
    G.entryBang = true;
    // ないしょ：子ども部屋のドアを続けて10回ドンドンすると…
    const now = performance.now() / 1000;
    if (G.bangStage !== G.stage || now - (G.lastBang || 0) > 4) G.bangN = 0;
    G.bangStage = G.stage; G.lastBang = now; G.bangN = (G.bangN || 0) + 1;
    if (G.bangN >= 6) { preloadScares(); SFX.prepScare(); try { document.fonts && (document.fonts.load('80px Eater'), document.fonts.load('20px "Special Elite"')); } catch (e) {} makeGrunge(); }
    if (G.bangN >= 10) { oniAppear(a); return; }
    const msg = G.bangN >= 8 ? 'ドアのむこうから、ひくい うなり声が…' : G.bangN >= 5 ? '…ドアのむこうで、なにかが動いた…？' : 'ドンッ…！ 部屋の中で、もぞもぞ音がした…';
    toast(msg, 3);
  }

  // ないしょ：ドアが勝手に開ききって、ドアに寄っていく → 暗転 → こわい写真（3枚からランダム）
  // 横画面用と縦画面用の2枚。出すときの画面の向きで選ぶ
  const SCARES = ['img/scare.jpg', 'img/scare_tate.jpg'];
  const scareImgs = SCARES.map(src => { const im = new Image(); im.decoding = 'async'; return { src, im }; });
  const preloadScares = () => scareImgs.forEach(s => { if (!s.im.src) s.im.src = s.src; });
  // 文字をかすれさせるための「ムラ」の模様（すきま・ひっかき傷）をその場で作る
  let grungeDone = false;
  function makeGrunge() {
    if (grungeDone) return; grungeDone = true;
    const N = 420, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
    g.globalCompositeOperation = 'destination-out';
    let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 2600; i++) { g.globalAlpha = 0.25 + R() * 0.75; g.beginPath(); g.arc(R() * N, R() * N, R() * 1.8 + 0.3, 0, Math.PI * 2); g.fill(); }   // 細かい粒
    for (let i = 0; i < 55; i++) { g.globalAlpha = 0.35 + R() * 0.5; g.beginPath(); g.ellipse(R() * N, R() * N, R() * 9 + 2, R() * 4 + 1, R() * Math.PI, 0, Math.PI * 2); g.fill(); }   // かすれ
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) { g.globalAlpha = 0.5 + R() * 0.5; g.lineWidth = R() * 1.6 + 0.5; const x = R() * N, y = R() * N, a = (R() - 0.5) * 0.8 + (R() < 0.5 ? 0 : Math.PI / 2), L = R() * 60 + 15; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }   // ひっかき傷
    document.documentElement.style.setProperty('--grunge', `url(${c.toDataURL()})`);
  }
  async function oniAppear(a) {
    if (G.mode !== 'play') return;
    G.mode = 'caught';
    preloadScares(); SFX.prepScare(); makeGrunge();
    G.scareSrc = SCARES[0];   // 結果画面の小さい写真は横長の方
    const pick1 = { src: window.innerWidth < window.innerHeight ? SCARES[1] : SCARES[0] };
    // 写真は先に読みこんで、表示できる状態にしておく（出た瞬間に絵が切りかわらないように）
    const sImg = $('scareImg');
    sImg.src = pick1.src;
    const ready = (sImg.decode ? sImg.decode() : Promise.resolve()).catch(() => {});
    hold.holding = false; SFX.holdCreak(false, 0); endSneeze(true);
    SFX.ambient('none'); SFX.duck(0, 0.3);
    document.body.classList.add('scaring');
    const door = a.door;
    // ① ドアがバンッと開ききる（画面はゆらさない）
    await wait(0.35, true);
    SFX.bang();
    await tween(0.22, k => door.setOpen(1 - Math.pow(1 - k, 3)));
    // ② ドアを画面のまん中にして、サンタを越えてズームアップ（ドアだけが映る）
    const dh = World.DOOR_H, dz = door.z;
    G.camOv = { x: door.x, y: dh * 0.5, z: dz + 9, lz: dz, fov: 36, rate: 2.2 };
    SFX.drone();
    await wait(0.9, true);
    G.camOv = { x: door.x, y: dh * 0.5, z: dz + 3.3, lz: dz, fov: 72, rate: 2.2 };
    // カメラがサンタを通りこしたら、サンタは見えなくする → ドアだけが映った状態を少し見せてから暗転
    let passed = false;
    for (let t = 0; t < 4 && !passed; t += 0.05) { await wait(0.05, true); if (World.camera.position.z < santa.z + 0.35) passed = true; }
    santa.root.visible = false;
    await wait(1.1, true);
    // ③ いきなり真っ暗・無音で4秒
    const sc = $('scare'); sc.classList.remove('show', 'go'); sc.classList.add('black');
    SFX.hush(true);
    await wait(4, true);
    // ④ こわい写真（動きなし）を5秒
    // 暗転中に画面の向きが変わっていたら、向きに合う方へ入れかえてから出す
    const want = window.innerWidth < window.innerHeight ? SCARES[1] : SCARES[0];
    if (!sImg.src.endsWith(want)) { sImg.src = want; await (sImg.decode ? sImg.decode() : Promise.resolve()).catch(() => {}); }
    else await ready;
    SFX.hush(false); SFX.scream(); sc.classList.add('show');   // 音と写真を同じ瞬間に
    // 写真は叫び声が鳴っているあいだだけ。音が終わったら消して、残りの時間（合計5秒まで）は真っ黒
    const sd = Math.min(5, SFX.scareDur());
    await wait(sd, true);
    sc.classList.remove('show');
    await wait(5 - sd, true);
    // ⑤ 写真を消して GAME OVER
    sc.classList.remove('show'); sc.classList.add('go');
    await wait(3, true);
    showResult(false, 'oni');
    SFX.duck(1, 2.5);
    sc.classList.remove('black', 'go');
    document.body.classList.remove('scaring');
  }



  // プレゼントは長押しで「そ〜っと」置く。押している間、手の先でプレゼントが少しずつ現れる
  const placeHolding = () => hold.holding && hold.act && hold.act.id === 'place';
  function ensurePresent() {
    if (present) return present;
    const p = World.paper(presentTex || World.paperTex(Sprites.get('present')), 0.85);
    p.position.copy(G.stage.presentPos); p.scale.setScalar(0.01); World.scene.add(p); present = p;
    return p;
  }
  function cancelPlace() {
    if (!present || G.placed) return;
    const p = present; present = null;
    tween(0.2, k => p.scale.setScalar(Math.max(0.01, p.scale.x * (1 - k)))).then(() => World.scene.remove(p));
  }
  function updatePlaceHold(dt) {
    setFacing(1);
    const k = Math.min(1, hold.ht / PLACE_DUR);
    if (hold.ht > 0.15) ensurePresent().scale.setScalar(Math.max(0.01, (k - 0.12) / 0.88 * 0.7));
    if (k >= 1) placeDone();
  }
  async function placeDone() {
    hold.holding = false; hold.act = null;
    $('btnAct').classList.remove('pressing');
    santa.placing = 0.7;
    const p = ensurePresent(), s0 = p.scale.x;
    G.placed = true;
    SFX.sparkle();
    await tween(0.4, k => { const s = 1 + Math.sin(k * Math.PI) * 0.25; p.scale.setScalar(Math.max(0.01, (s0 + (1 - s0) * k) * s)); });
    {
      floatText(new THREE.Vector3(p.position.x, 1.4, p.position.z), '★', 'star');
      $('hudGoal').textContent = 'そ〜っとドアまで戻ろう（ドアで長押し）';
      toast('プレゼントを置いた！ そ〜っとドアまで戻ろう', 3.5);
    }
  }
  async function doTap(a) {
    if (a.id === 'step') {
      const t = a.toy, side = Math.sign(t.x - santa.x) || santa.facing;
      santa.stepping = t;
      const target = clamp(t.x + side * (t.half + 0.5), G.stage.minX, G.stage.maxX);
      const lift = tween(1.1, k => { santa.stepK = Math.sin(k * Math.PI); });
      await Promise.all([walkTo(target, 1.05), lift]);
      santa.stepK = 0; santa.stepping = null;
    }
  }

  async function holdDone(a) {
    hold.holding = false; hold.act = null; SFX.holdCreak(false, 0);
    $('btnAct').classList.remove('pressing');
    if (a.id === 'hd') {
      G.mode = 'cut';
      await walkTo(a.door.x, 1.6);
      await walkZ(-3.9);
      await nextStage();
    } else if (a.id === 'exit') {
      G.mode = 'cut'; G.exitDoor = a.door;
      await walkTo(a.door.x, 1.4);
      await walkZ(-3.6);
      setFacing(1);
      G.phase = 'closing'; G.mode = 'play';
      $('hudGoal').textContent = 'ドアをゆっくり閉めよう（長押し）';
      toast('さいごに…ドアをゆ〜っくり閉めよう', 3);
    } else if (a.id === 'close') {
      // 扉が閉まりきった瞬間に「Merry Christmas…」（字幕と声を同時に）
      G.mode = 'won';
      SFX.softClick();
      const dur = whisper();
      await wait(dur + 0.8, true);
      win();
    }
  }

  function updateHold(dt) {
    if (!hold.holding) return;
    const a = hold.act;
    if (!G.action || G.action.id !== a.id || G.mode !== 'play') { hold.holding = false; SFX.holdCreak(false, 0); if (a.id === 'place') cancelPlace(); return; }
    hold.ht += dt;
    if (a.id === 'place') { updatePlaceHold(dt); return; }
    const dir = a.id === 'close' ? -1 : 1;
    // 閉めきる直前、少しすき間がある所でいったん止まって「Merry Christmas…」→ それから閉まる
    if (a.id === 'close' && a.door.p + dir * dt / HOLD_DUR <= WHISPER_AT) { a.door.setOpen(WHISPER_AT); finishClose(a.door); return; }
    a.door.setOpen(a.door.p + dir * dt / HOLD_DUR);
    SFX.holdCreak(true, a.door.p);
    if ((dir > 0 && a.door.p >= 1) || (dir < 0 && a.door.p <= 0)) holdDone(a);
  }

  const WHISPER_AT = 0.16;
  async function finishClose(door) {
    hold.holding = false; hold.act = null; SFX.holdCreak(false, 0);
    $('btnAct').classList.remove('pressing');
    G.mode = 'won'; G.closeDoor = door;   // 閉まっていく間もゲージを動かす
    await wait(0.35, true);                 // すき間を残して一瞬止まる
    const dur = whisper();                   // ささやき（字幕と声）
    await wait(dur, true);
    await tween(0.8, k => door.setOpen(WHISPER_AT * (1 - easeIO(k))));   // そっと閉める
    SFX.softClick();
    await wait(0.9, true);
    G.closeDoor = null;
    win();
  }

  function whisper() {
    G.whispered = true;
    SFX.whisper();
    const dur = Math.max(1.8, SFX.whisperDur() + 0.5);
    const el = $('whisper'); el.hidden = false; el._t = '';
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = `whisper ${dur}s ease forwards`;
    setTimeout(() => { el.hidden = true; }, dur * 1000);
    return dur;
  }

  /* ---------- レア通知（上から出てくるバナー） ---------- */
  const RARES = {
    reindeer: { label: 'レア！', odds: '50分の1の確率', name: 'トナカイになりきりサンタ', icon: '🦌', cls: 'rare' },
    snowman: { label: 'レア！', odds: '50分の1の確率', name: 'ゆきだるまになりきりサンタ', icon: '⛄', cls: 'rare' },
    tree: { label: 'レア！', odds: '50分の1の確率', name: 'ツリーになりきりサンタ', icon: '🎄', cls: 'rare' },
    gold: { label: 'スーパーレア！', odds: '100分の1の確率', name: '黄金のサンタ', icon: '👑', cls: 'super' }
  };
  // レアのお知らせ（画面の真ん中に表示。×で閉じるとゲーム開始）
  function showRare(R) {
    G.mode = 'rare';
    $('rareModal').className = 'screen rare-modal ' + R.cls;
    $('rareIcon').textContent = R.icon;
    $('rareLabel').textContent = R.label;
    $('rareOdds').textContent = R.odds;
    $('rareName').textContent = `称号『${R.name}』を獲得しました`;
    $('rareModal').hidden = false; fitScreens();
    SFX.sparkle(); if (R.cls === 'super') setTimeout(() => SFX.sparkle(), 250);
    setTimeout(() => $('rareClose').focus(), 50);
  }
  function closeRare() {
    if (G.mode !== 'rare') return;
    SFX.click();
    $('rareModal').hidden = true;
    G.mode = 'play';
    if (G.stage.tip) toast(G.stage.tip, 4.2);
  }
  $('rareClose').addEventListener('click', closeRare);
  window.addEventListener('keydown', e => { if (G.mode === 'rare' && ['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); closeRare(); } });
  const _wp = new THREE.Vector3();
  function placeWhisper() {
    const el = $('whisper'); if (el.hidden || !G.exitDoor) return;
    _wp.set(G.exitDoor.x + 0.4, 4.4, -3); const p = World.project(_wp);
    moveEl(el, p.x, p.y);
  }

  /* ---------- HUD ---------- */
  let lastActKey = '';
  const hudCache = {};
  function updateHUD() {
    if (G.mode !== 'play' && G.mode !== 'cut' && !(G.mode === 'won' && G.closeDoor)) return;
    const tt = fmtTime(G.runT); if (tt !== hudCache.time) { hudCache.time = tt; $('hudTime').textContent = tt; }
    const a = G.action || (G.closeDoor ? { id: 'close', kind: 'hold', label: 'ドアを\nしめる', door: G.closeDoor } : null), btn = $('btnAct');
    const key = a ? a.id + a.label : '';
    if (key !== lastActKey) {
      lastActKey = key; btn.hidden = !a;
      if (a) { $('actLabel').innerHTML = a.label.replace('\n', '<br>'); $('actSub').textContent = a.kind === 'hold' ? '長押し' : ''; }
      btn.classList.toggle('gift', !!a && a.id === 'place');   // プレゼントを置くボタンはプレゼント柄
    }
    const ring = btn.querySelector('circle');
    let off = '289';
    if (a && a.kind === 'hold') { const p = a.id === 'place' ? (placeHolding() ? Math.min(1, hold.ht / PLACE_DUR) : 0) : a.id === 'close' ? 1 - a.door.p : a.door.p; off = (289 * (1 - p)).toFixed(1); }
    if (off !== hudCache.ring) { hudCache.ring = off; ring.style.strokeDashoffset = off; btn.style.setProperty('--p', (1 - off / 289).toFixed(3)); }   // 縦画面の横長ボタンはゲージで表示
    const hb = $('btnHide'), inRoom = G.stage.id === 'bedroom' && G.phase !== 'closing';
    const hk = inRoom && G.stage.hides.length ? (santa.hidden ? 'out' : nearestHide() ? 'in' : 'off') : 'none';
    if (hk !== hudCache.hide) {
      hudCache.hide = hk; hb.hidden = hk === 'none';
      hb.disabled = hk === 'off'; hb.classList.toggle('active', hk === 'out'); hb.textContent = hk === 'out' ? '出る' : '隠れる';
    }
    const sk = (G.phase === 'closing' ? 'h' : '') + (inp.sneak || inp.ksneak ? 'on' : 'off');
    if (sk !== hudCache.sneak) { hudCache.sneak = sk; const sb = $('btnSneak'); sb.hidden = G.phase === 'closing'; sb.classList.toggle('on', sk.endsWith('on') && !sk.startsWith('h')); }
  }

  /* ---------- 画質の自動調整 ---------- */
  const perf = { ema: 16, t: 0, warm: 0 };
  function autoQuality(rawDt) {
    perf.ema = perf.ema * 0.95 + rawDt * 1000 * 0.05;
    perf.warm += rawDt; perf.t += rawDt;
    if (perf.warm < 2 || perf.t < 1) return;
    perf.t = 0;
    // 50fps を切ったら、解像度 → 影 → さらに解像度 の順で軽くする
    if (perf.ema > 20 && World.dpr > 1) World.setQuality(Math.max(1, World.dpr - 0.25));
    else if (perf.ema > 20 && World.renderer.shadowMap.enabled) World.setQuality(World.dpr, false);

  }

  /* ---------- メインループ ---------- */
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const raw = (now - last) / 1000; last = now;
    const dt = Math.min(0.05, raw); G.t += dt;
    autoQuality(Math.min(0.2, raw));
    const st = G.stage;
    if (G.mode === 'play') G.runT += dt;
    for (let i = G.tasks.length - 1; i >= 0; i--) { const t = G.tasks[i]; if (t.update(dt)) { G.tasks.splice(i, 1); t.done(); } }
    if (G.whisperWait > 0) G.whisperWait -= dt;
    G.action = currentAction();
    updateHold(dt);
    updateSanta(dt);
    updateFloor(dt);
    updateSneeze(dt);
    st.sleepers.forEach(sl => updateSleeper(sl, dt));
    st.update(dt);
    let camX = santa.x + santa.look;
    if (G.mode === 'captcha' || G.mode === 'title') camX = 3.6 + Math.sin(G.t * 0.15) * 2;
    if (G.camX != null) camX = G.camX;
    G.shake *= Math.pow(0.02, dt);
    World.followCam(st, camX, dt, { zoom: G.zoom, shake: G.shake > 0.01 ? G.shake : 0, ov: G.camOv });
    // ゲームをしていない画面（結果・タイトル等）では背景の3Dを描きすぎない
    const menu = G.mode === 'result' ? 2 : (G.mode === 'captcha' || G.mode === 'title' || G.mode === 'rare') ? 1 : 0;
    if (menu === 2) { if (!G.bgFrozen) { World.render(); G.bgFrozen = true; } }
    else { G.bgFrozen = false; if (menu === 0 || (G.frame = (G.frame || 0) + 1) % 2 === 0) World.render(); }
    placeBubbles(); placeWhisper(); updateHUD();
  }
  requestAnimationFrame(loop);

  /* ---------- 入力 ---------- */
  function bindHold(el, down, up) {
    el.addEventListener('pointerdown', e => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (_) { } down(); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => el.addEventListener(ev, up));
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  bindHold($('btnLeft'), () => { inp.l = true; $('btnLeft').classList.add('on'); }, () => { inp.l = false; $('btnLeft').classList.remove('on'); });
  bindHold($('btnRight'), () => { inp.r = true; $('btnRight').classList.add('on'); }, () => { inp.r = false; $('btnRight').classList.remove('on'); });
  bindHold($('btnSneak'), () => { inp.sneak = true; }, () => { inp.sneak = false; });
  bindHold($('btnAct'), actPress, actRelease);
  $('btnHide').addEventListener('pointerdown', e => { e.preventDefault(); toggleHide(); });
  $('btnStifle').addEventListener('pointerdown', e => { e.preventDefault(); stifle(); });

  const KEY_L = ['ArrowLeft', 'a', 'A'], KEY_R = ['ArrowRight', 'd', 'D'], KEY_ACT = [' ', 'Enter', 'e', 'E', 'ArrowUp', 'w', 'W'], KEY_HIDE = ['ArrowDown', 's', 'S'], KEY_SNEAK = ['Shift'];
  const ALL = [...KEY_L, ...KEY_R, ...KEY_ACT, ...KEY_HIDE, ...KEY_SNEAK];
  window.addEventListener('keydown', e => {
    if (G.mode !== 'play' && G.mode !== 'cut') return;
    if (ALL.includes(e.key)) e.preventDefault();
    if (KEY_L.includes(e.key)) inp.kl = true;
    if (KEY_R.includes(e.key)) inp.kr = true;
    if (KEY_SNEAK.includes(e.key)) inp.ksneak = true;
    if (e.repeat) return;
    if (KEY_ACT.includes(e.key)) actPress();
    if (KEY_HIDE.includes(e.key)) toggleHide();
  });
  window.addEventListener('keyup', e => {
    if (KEY_L.includes(e.key)) inp.kl = false;
    if (KEY_R.includes(e.key)) inp.kr = false;
    if (KEY_SNEAK.includes(e.key)) inp.ksneak = false;
    if (KEY_ACT.includes(e.key)) actRelease();
  });
  window.addEventListener('blur', () => { inp.kl = inp.kr = inp.l = inp.r = inp.sneak = inp.ksneak = false; actRelease(); });

  $('btnMute').addEventListener('click', () => { const m = SFX.toggleMute(); $('btnMute').classList.toggle('off', m); });

  /* ---------- 人間確認 ---------- */
  function resetCaptcha() { const c = $('capCheck'); c.className = 'cap-check'; c.setAttribute('aria-checked', 'false'); c.disabled = false; }
  $('capCheck').addEventListener('click', () => {
    const c = $('capCheck'); if (c.disabled) return;
    SFX.init(); SFX.click();
    c.disabled = true; c.classList.add('loading');
    setTimeout(() => {
      c.classList.remove('loading'); c.classList.add('done'); c.setAttribute('aria-checked', 'true'); SFX.sparkle();
      setTimeout(async () => { await fade(true); showScreen('title'); G.mode = 'title'; await fade(false); }, 750);
    }, 950);
  });

  /* ---------- タイトル・遊び方・リザルト ---------- */
  $('btnPlay').addEventListener('click', () => { SFX.click(); startGame(false); });
  $('btnInf').addEventListener('click', () => {
    const b = $('btnInf');
    if (!infUnlocked()) {
      SFX.click(); b.textContent = 'ふつうのPLAYでクリアすると…？'; b.classList.remove('nope'); void b.offsetWidth; b.classList.add('nope');
      clearTimeout(b._t); b._t = setTimeout(updateInfButton, 1800); return;
    }
    SFX.click(); startGame(true);
  });
  updateInfButton();
  $('btnHow').addEventListener('click', () => { SFX.click(); showScreen('howto'); });
  $('btnHowBack').addEventListener('click', () => { SFX.click(); showScreen('title'); });
  $('btnRetry').addEventListener('click', () => { SFX.click(); startGame(); });
  $('btnToTitle').addEventListener('click', () => { SFX.click(); goTitle(); });

  /* ---------- 誕生日おめでとう ---------- */
  // 名前（なくてもOK）。一度書いたら次回も入っているようにする
  const NAME_KEY = 'santa_bday_name';
  const cleanName = (v) => String(v || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);
  try { $('bdayName').value = localStorage.getItem(NAME_KEY) || ''; } catch (e) { }
  $('bdayName').addEventListener('change', () => { try { localStorage.setItem(NAME_KEY, cleanName($('bdayName').value)); } catch (e) { } });
  $('bdayName').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnBday').click(); });
  // スマホ・タブレットでは、結果カードの中で直接入力しない（キーボードで画面がずれたり、拡大されたりするため）。
  // 名前の欄を押すと、画面の上に専用の入力欄を出す
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  if (coarse && $('nameSheet') && $('nameInput') && $('nameOk')) {   // HTMLが古いとき（入力欄がない）は、今までどおりカードで直接入力
    const bn = $('bdayName'), sheet = $('nameSheet'), ni = $('nameInput');
    bn.readOnly = true; bn.setAttribute('inputmode', 'none');
    const openSheet = e => {
      if (e) e.preventDefault();
      ni.value = bn.value; sheet.hidden = false;
      ni.focus();   // タップした流れの中で入力欄にフォーカス（iPhoneでキーボードを出すため）
    };
    const closeSheet = () => {
      if (sheet.hidden) return;
      bn.value = cleanName(ni.value);
      try { localStorage.setItem(NAME_KEY, bn.value); } catch (e) { }
      sheet.hidden = true; ni.blur();
    };
    bn.addEventListener('click', openSheet);
    bn.addEventListener('focus', () => bn.blur());
    $('nameOk').addEventListener('click', closeSheet);
    ni.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); closeSheet(); } });
    sheet.addEventListener('pointerdown', e => { if (e.target === sheet) closeSheet(); });
  }

  $('btnBday').addEventListener('click', async (e) => {
    SFX.init(); SFX.pop();
    const name = cleanName($('bdayName').value);
    try { localStorage.setItem(NAME_KEY, name); } catch (err) { }
    spawnSoap(e.currentTarget, name);
    const r = await BdayCounter.press(name);
    $('bdayCount').hidden = false;
    $('bdayPeople').textContent = r.people != null ? `${r.people.toLocaleString()}人がおめでとうを押しました！` : 'おめでとうを押しました！';
    $('bdayTotal').textContent = r.total != null ? `これまでに ${r.total.toLocaleString()}回のおめでとう` : '';
    $('bdayNote').textContent = r.offline ? '（集計サーバーにつながりませんでした）' : r.local ? '（このブラウザ内での集計です）' : '';
    fitScreens();
  });

  function spawnSoap(btn, name) {
    const r = btn.getBoundingClientRect();
    const el = document.createElement('div'); el.className = 'soap';
    const sp = document.createElement('span');
    if (name) { sp.append(`${name}さん、`, document.createElement('br'), 'ありがとう！'); }
    else { sp.append('作成者：', document.createElement('br'), '「ありがとう！」'); }
    el.appendChild(sp);
    const x0 = r.left + r.width / 2 + (Math.random() - 0.5) * r.width * 0.6, y0 = r.top + r.height / 2;
    el.style.left = x0 + 'px'; el.style.top = y0 + 'px';
    document.body.appendChild(el);
    const H = y0 + 180, sway = 30 + Math.random() * 45, dir = Math.random() < 0.5 ? -1 : 1, size = 0.8 + Math.random() * 0.35;
    const kf = [];
    for (let i = 0; i <= 12; i++) {
      const k = i / 12;
      kf.push({ transform: `translate(-50%,-50%) translate(${Math.sin(k * Math.PI * 2.6) * sway * dir}px, ${-k * H}px) scale(${(0.25 + Math.min(1, k * 5) * 0.75) * size * (1 + Math.sin(k * 20) * 0.03)})`, opacity: k > 0.9 ? (1 - k) * 10 : 1 });
    }
    const anim = el.animate(kf, { duration: 3800 + Math.random() * 1400, easing: 'cubic-bezier(.35,.1,.45,1)', fill: 'forwards' });
    anim.onfinish = () => el.remove();
  }

  /* ---------- スマホ・タブレット：拡大・コピーなどのブラウザ機能を止める ---------- */
  const isField = (t) => t && t.closest && t.closest('input, textarea');
  // ダブルタップ拡大（iPhone は user-scalable=no を無視するので、すばやい2回目のタップを止める）
  let lastTouchEnd = 0;
  document.addEventListener('touchend', e => {
    const now = Date.now();
    if (now - lastTouchEnd < 350 && !isField(e.target)) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
  document.addEventListener('dblclick', e => { if (!isField(e.target)) e.preventDefault(); }, { passive: false });
  // 2本指の拡大（ピンチ）
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault(); }, { passive: false });
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
  // Ctrl+ホイール（トラックパッドのピンチ）での拡大
  window.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  // 長押しメニュー・文字の選択・コピー・画像のドラッグ
  document.addEventListener('contextmenu', e => { if (!isField(e.target)) e.preventDefault(); });
  document.addEventListener('selectstart', e => { if (!isField(e.target)) e.preventDefault(); });
  ['copy', 'cut'].forEach(ev => document.addEventListener(ev, e => { if (!isField(e.target)) e.preventDefault(); }));
  document.addEventListener('dragstart', e => e.preventDefault());
  // 入力が終わって（キーボードが閉じて）から、画面の大きさを合わせ直す
  document.addEventListener('focusout', e => {
    if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    setTimeout(() => {
      if (World.typing()) return;
      window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.body.scrollTop = 0;   // iPhone で画面が上にずれたまま残らないように
      World.resize(); fitScreens();
    }, 350);
  });
  // 画面の向きが変わったら、ゲーム画面とカードの大きさを合わせ直す
  const refit = () => { World.resize(); fitScreens(); };
  window.addEventListener('orientationchange', () => setTimeout(refit, 250));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', refit);

  /* ---------- ホーム画面に追加 ---------- */
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let installEv = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; });
  window.addEventListener('appinstalled', () => { $('btnA2hs').hidden = true; });
  if (standalone()) $('btnA2hs').hidden = true;   // もうホーム画面から開いているときは出さない
  const SHARE_ICON = '<svg class="a2hs-share" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 11v9h14v-9"/></svg>';
  $('btnA2hs').addEventListener('click', async () => {
    SFX.click && SFX.click();
    if (installEv) {   // Android の Chrome など：そのまま追加の確認が出せる
      installEv.prompt();
      try { const r = await installEv.userChoice; if (r && r.outcome === 'accepted') $('btnA2hs').hidden = true; } catch (e) {}
      installEv = null; return;
    }
    const steps = isIOS
      ? ['<b>Safari</b> でこのページを開く（LINE・Teams の中で開いたときは、右下などのメニューから「Safariで開く」）', `画面の下（iPadは上）の <b>共有ボタン</b> ${SHARE_ICON} をタップ`, '下へスクロールして <b>「ホーム画面に追加」</b> をタップ', '右上の <b>「追加」</b> をタップ']
      : /Android/.test(navigator.userAgent)
        ? ['ブラウザの右上の <b>︙（メニュー）</b> をタップ', '<b>「ホーム画面に追加」</b>（または「アプリをインストール」）をタップ', '<b>「追加」</b> をタップ']
        : ['アドレスバーの右はしの <b>インストールのマーク</b>（または ︙ メニュー）をクリック', '<b>「アプリをインストール」</b> を選ぶ', 'スマホで遊ぶときは、スマホのブラウザでこのページを開いて追加してください'];
    $('a2hsSteps').innerHTML = steps.map(s => `<li>${s}</li>`).join('');
    $('a2hs').hidden = false; fitScreens();
  });
  const closeA2hs = () => { $('a2hs').hidden = true; };
  $('a2hsClose').addEventListener('click', () => { SFX.click && SFX.click(); closeA2hs(); });
  window.addEventListener('keydown', e => { if (!$('a2hs').hidden && e.key === 'Escape') closeA2hs(); });

  // テスト用フック（URL に #debug を付けたときだけ）
  if (/debug/.test(location.hash)) window.__santa = { makeGrunge, G, santa: () => santa, inp, stifle, result: showResult };
})();
