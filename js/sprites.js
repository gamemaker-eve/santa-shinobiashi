/* =========================================================
   Sprites — ペーパーマリオ風の「紙」キャラ＆小道具を Canvas で描く
   すべて右向きで描き、three.js 側で裏返して左向きにする
   ========================================================= */
(function () {
  const S = {};
  const TAU = Math.PI * 2;

  function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function ell(g, x, y, rx, ry, r = 0) { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), r, 0, TAU); }
  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function lin(g, x1, y1, x2, y2, stops) { const gr = g.createLinearGradient(x1, y1, x2, y2); stops.forEach((s, i) => gr.addColorStop(s[0], s[1])); return gr; }
  function rad(g, x, y, r0, r1, stops) { const gr = g.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(s => gr.addColorStop(s[0], s[1])); return gr; }
  // 疑似乱数（毎回同じ絵になるように）
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  let _noise = null;
  function noiseCanvas() {
    if (_noise) return _noise;
    const c = cnv(128, 128), g = c.getContext('2d'), d = g.createImageData(128, 128), r = rng(7);
    for (let i = 0; i < d.data.length; i += 4) { const v = 110 + r() * 145; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0); return (_noise = c);
  }
  function grain(g, w, h, a = 0.07) {
    g.save(); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = a;
    g.fillStyle = g.createPattern(noiseCanvas(), 'repeat'); g.fillRect(0, 0, w, h); g.restore();
  }

  // 紙っぽい白フチ＋紙目
  // soft=true：影のふち取りなし・紙目うすめ（サンタ用。ふちが黒くボツボツ見えないように）
  // 紙の白いふち：絵の形からの「距離」を1ピクセルずつ測って、なめらかな丸いふちを作る
  // （絵を少しずつずらして重ねる方法だと、お腹の丸みや斜めがカクカクの多角形になるため）
  function edt1d(f, n, d, v, z) {
    let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      let sx = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (sx <= z[k]) { k--; sx = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = sx; z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const t = q - v[k]; d[q] = t * t + f[v[k]]; }
  }
  function distField(alpha, w, h) {
    const INF = 1e20, g = new Float64Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = alpha[i * 4 + 3] >= 128 ? 0 : INF;
    const n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; edt1d(f, h, d, v, z); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; edt1d(f, w, d, v, z); for (let x = 0; x < w; x++) g[y * w + x] = d[x]; }
    return g;
  }
  function paper(src, b = 6, col = '#fbf6ea', soft = false, grainA) {
    const w = src.width, h = src.height;
    const sd = src.getContext('2d').getImageData(0, 0, w, h).data;
    const dist = distField(sd, w, h);
    const out = cnv(w, h), o = out.getContext('2d');
    const img = o.createImageData(w, h), od = img.data;
    const cr = parseInt(col.slice(1, 3), 16), cg = parseInt(col.slice(3, 5), 16), cb = parseInt(col.slice(5, 7), 16);
    for (let i = 0; i < w * h; i++) {
      const a = b + 0.5 - Math.sqrt(dist[i]);
      if (a <= 0) continue;
      od[i * 4] = cr; od[i * 4 + 1] = cg; od[i * 4 + 2] = cb; od[i * 4 + 3] = a >= 1 ? 255 : (a * 255) | 0;
    }
    o.putImageData(img, 0, 0);
    o.drawImage(src, 0, 0);
    grain(o, w, h, grainA != null ? grainA : soft ? 0.03 : 0.08);
    return out;
  }
  // 絵はすべて2倍の解像度で描く（拡大・高解像度画面でもくっきり）
  const RES = 2;
  S.RES = RES;
  function make(w, h, fn, b, soft) {
    const c = cnv(w * RES, h * RES), g = c.getContext('2d');
    g.scale(RES, RES); g.lineJoin = 'round'; g.lineCap = 'round'; fn(g, w, h);
    return b === 0 ? c : paper(c, (b === undefined ? 6 : b) * RES, undefined, true, soft ? 0.03 : 0.045);
  }

  // 絵の中の文字：太く大きく、白いふちで読みやすく
  const FONT = '"Zen Maru Gothic", "Hiragino Maru Gothic ProN", "Yu Gothic UI", "Meiryo", sans-serif';
  function label(g, text, x, y, size, fill, outline = '#ffffff', ow = 0.22) {
    g.save(); g.font = `900 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = size * ow; g.strokeStyle = outline; g.strokeText(text, x, y);
    g.fillStyle = fill; g.fillText(text, x, y); g.restore();
  }
  S.TEXT_SPRITES = ['door', 'toyBox', 'childDrawing', 'present', 'doghouse'];

  const memo = new Map();
  // フォントが読み込まれたら、文字入りの絵だけ作り直す
  S.forget = function (names) { for (const k of [...memo.keys()]) if (names.includes(k.split('|')[0])) memo.delete(k); };
  S.get = function (name, ...args) {
    const k = name + '|' + args.join(',');
    if (!memo.has(k)) memo.set(k, S[name](...args));
    return memo.get(k);
  };
  S.cnv = cnv; S.paper = paper;

  /* ---------------- サンタ（7頭身の紙人形・関節パーツ） ---------------- */
  // 200px = 1ユニット。各パーツは関節（pivot）を中心に回転する
  S.SANTA_K = 200;
  S.SANTA_PIVOT = {
    torso: [118, 234], head: [104, 216], thigh: [50, 20], shin: [50, 18],
    upperArm: [45, 22], foreArm: [42, 18], sack: [176, 36]
  };
  const SC = { red: '#b3222c', redL: '#d3404a', redD: '#74131a', fur: '#f7f2e8', furS: '#d6ccbb', skin: '#eec1a0', skinD: '#d79d7d', boot: '#1d1515', glove: '#211b19' };
  // レア：トナカイの着ぐるみ
  // スーパーレア：金のサンタ（全身金ピカ）
  const GC = { red: '#c9971c', redL: '#f5d465', redD: '#7d5a08', fur: '#fff3c4', furS: '#e2c06a', skin: '#f2cf6e', skinD: '#c99a2e', boot: '#6e4f08', glove: '#9c7414', gold: true };
  // レア：クリスマスツリーの着ぐるみ
  const TC = { red: '#2d7a45', redL: '#45a061', redD: '#174a2a', fur: '#f2c54d', furS: '#c99a2e', skin: '#eec1a0', skinD: '#d79d7d', boot: '#5a3a1e', glove: '#2d7a45', tree: true };
  // レア：雪だるまの着ぐるみ
  const WC = { red: '#e8eef8', redL: '#ffffff', redD: '#aebfdc', fur: '#c8323c', furS: '#8f1d26', skin: '#eec1a0', skinD: '#d79d7d', boot: '#2a2a30', glove: '#6b4226', snow: true };
  const RC = { red: '#8a5a34', redL: '#b07a4a', redD: '#5a3a1e', fur: '#f1dcb8', furS: '#d2b58a', skin: '#eec1a0', skinD: '#d79d7d', boot: '#3a2416', glove: '#3a2416' };

  S.santaPart = function (name, v) {
    const deer = v === 'reindeer';
    const C = deer ? RC : v === 'gold' ? GC : v === 'snowman' ? WC : v === 'tree' ? TC : SC;
    if (C.tree && name === 'head') return treeHead();
    if (deer && name === 'head') return reindeerHead();
    if (C.snow && name === 'head') return snowmanHead();
    const sizes = { torso: [260, 300], head: [240, 300], thigh: [100, 180], shin: [160, 200], upperArm: [90, 160], foreArm: [120, 170], sack: [250, 290] };
    const [w, h] = sizes[name];
    return make(w, h, (g) => {
      if (name === 'torso' && C.tree) {
        // サンタの元の体型そのままに、ツリーの枝が外へピョコピョコ出る
        const body = () => {
          g.beginPath(); g.moveTo(80, 28);
          g.bezierCurveTo(54, 40, 46, 120, 52, 180); g.lineTo(38, 288); g.lineTo(206, 288);
          g.bezierCurveTo(208, 250, 224, 214, 218, 166); g.bezierCurveTo(214, 112, 198, 60, 168, 30);
          g.quadraticCurveTo(124, 14, 80, 28); g.closePath();
        };
        const spike = (x, y, dir, len) => {
          g.beginPath(); g.moveTo(x - dir * 4, y - 15); g.lineTo(x + dir * len, y + 9); g.lineTo(x - dir * 4, y + 15); g.closePath(); g.fill();
        };
        g.fillStyle = '#1f5a33';
        [[64, 62, 22], [54, 108, 28], [51, 156, 30], [47, 206, 30], [42, 254, 26]].forEach(([x, y, l]) => spike(x, y, -1, l));
        [[184, 58, 22], [203, 104, 28], [213, 152, 30], [215, 202, 30], [208, 250, 26]].forEach(([x, y, l]) => spike(x, y, 1, l));
        for (let x = 46; x <= 198; x += 19) { g.beginPath(); g.moveTo(x, 282); g.lineTo(x + 9.5, 295); g.lineTo(x + 19, 282); g.closePath(); g.fill(); }
        g.fillStyle = lin(g, 40, 0, 222, 0, [[0, '#174a2a'], [0.42, '#2d7a45'], [0.85, '#45a061'], [1, '#2d7a45']]); body(); g.fill();
        g.save(); body(); g.clip();
        // 枝の重なり（段々の影）
        g.fillStyle = 'rgba(10,40,20,.32)';
        [96, 168, 240].forEach(y => { g.beginPath(); g.moveTo(20, y); for (let x = 20; x <= 240; x += 22) { g.lineTo(x + 11, y + 18); g.lineTo(x + 22, y); } g.lineTo(240, y - 8); g.lineTo(20, y - 8); g.closePath(); g.fill(); });
        g.strokeStyle = '#f2c54d'; g.lineWidth = 6;
        [[40, 70, 210, 104], [40, 150, 220, 186], [36, 222, 222, 258]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo((a + c) / 2, d + 22, c, d); g.stroke(); });
        const cols = ['#e43c45', '#3b74d6', '#f2c54d', '#e86fb0', '#ffffff'];
        [[104, 58], [160, 80], [78, 126], [184, 132], [128, 160], [70, 204], [196, 214], [110, 238], [160, 262], [74, 268]].forEach(([x, y], k) => { g.fillStyle = cols[k % 5]; ell(g, x, y, 10, 10); g.fill(); g.fillStyle = 'rgba(255,255,255,.7)'; ell(g, x - 3, y - 3, 3, 3); g.fill(); });
        g.restore();
        // 枝先のオーナメント
        [[30, 160, '#e43c45'], [236, 158, '#3b74d6'], [26, 262, '#f2c54d'], [230, 256, '#e86fb0']].forEach(([x, y, c]) => { g.fillStyle = c; ell(g, x, y, 7, 7); g.fill(); });
      } else if (name === 'torso') {
        const body = () => {
          g.beginPath(); g.moveTo(80, 28);
          g.bezierCurveTo(54, 40, 46, 120, 52, 180); g.lineTo(38, 288); g.lineTo(206, 288);
          g.bezierCurveTo(208, 250, 224, 214, 218, 166); g.bezierCurveTo(214, 112, 198, 60, 168, 30);
          g.quadraticCurveTo(124, 14, 80, 28); g.closePath();
        };
        g.fillStyle = lin(g, 40, 0, 222, 0, [[0, C.redD], [0.42, C.red], [0.85, C.redL], [1, C.red]]); body(); g.fill();
        g.save(); body(); g.clip();
        g.strokeStyle = 'rgba(40,0,0,.22)'; g.lineWidth = 5;
        [[92, 200, 78, 284], [150, 196, 162, 284], [118, 204, 120, 286]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo((a + c) / 2 + 6, (b + d) / 2, c, d); g.stroke(); });
        g.fillStyle = 'rgba(255,255,255,.1)'; ell(g, 176, 120, 22, 60, -0.1); g.fill();
        if (C.tree) {
          // 枝のギザギザ・オーナメント・金のモール
          g.fillStyle = 'rgba(10,40,20,.35)';
          for (let y = 70; y < 280; y += 52) for (let x = 40; x < 230; x += 34) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 17, y + 22); g.lineTo(x + 34, y); g.closePath(); g.fill(); }
          g.strokeStyle = '#f2c54d'; g.lineWidth = 6;
          [[40, 90, 220, 130], [40, 170, 224, 214], [36, 240, 220, 272]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo((a + c) / 2, d + 26, c, d); g.stroke(); });
          const cols = ['#e43c45', '#3b74d6', '#f2c54d', '#e86fb0', '#ffffff'];
          [[90, 70], [168, 92], [120, 140], [70, 196], [180, 176], [140, 236], [96, 262], [200, 250]].forEach(([x, y], i) => { g.fillStyle = cols[i % 5]; ell(g, x, y, 10, 10); g.fill(); g.fillStyle = 'rgba(255,255,255,.7)'; ell(g, x - 3, y - 3, 3, 3); g.fill(); });
        } else if (C.snow) {
          g.fillStyle = 'rgba(120,150,200,.18)'; ell(g, 100, 200, 60, 70); g.fill();
          g.restore(); g.save();
          g.fillStyle = '#26262b'; [[188, 92], [200, 150], [204, 212]].forEach(([x, y]) => { ell(g, x, y, 9, 9); g.fill(); });
          g.fillStyle = 'rgba(255,255,255,.35)'; [[185, 89], [197, 147], [201, 209]].forEach(([x, y]) => { ell(g, x, y, 3, 3); g.fill(); });
          // マフラー
          g.fillStyle = '#c8323c'; ell(g, 124, 32, 56, 15, -0.05); g.fill();
          g.save(); g.translate(86, 40); g.rotate(0.25); rr(g, -14, 0, 28, 96, 8); g.fill();
          g.fillStyle = '#2f7f4b'; g.fillRect(-14, 24, 28, 10); g.fillRect(-14, 52, 28, 10); g.fillStyle = '#c8323c';
          g.strokeStyle = '#8f1d26'; g.lineWidth = 3; for (let i = -10; i <= 10; i += 6) { g.beginPath(); g.moveTo(i, 96); g.lineTo(i, 108); g.stroke(); } g.restore();
          g.strokeStyle = '#2f7f4b'; g.lineWidth = 5; g.beginPath(); g.ellipse(124, 32, 54, 12, -0.05, 0.2, 2.9); g.stroke();
        } else if (!deer) { g.fillStyle = '#1a1412'; g.fillRect(20, 160, 220, 26); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(20, 162, 220, 4); }
        else { g.fillStyle = 'rgba(60,30,10,.25)'; for (let i = 0; i < 14; i++) { ell(g, 70 + (i * 37) % 120, 60 + (i * 53) % 190, 6, 3, 0.4); g.fill(); } }
        if (!C.snow && !C.tree) {
          g.fillStyle = C.fur; g.beginPath(); g.moveTo(170, 32); g.bezierCurveTo(194, 62, 210, 112, 214, 166); g.lineTo(208, 290); g.lineTo(184, 290); g.bezierCurveTo(190, 200, 188, 112, 156, 40); g.closePath(); g.fill();
          g.fillStyle = C.fur; g.fillRect(20, 262, 220, 30);
          g.fillStyle = C.furS; g.fillRect(20, 282, 220, 8);
        }
        g.restore();
        if (!deer && !C.snow && !C.tree) { g.strokeStyle = '#e2b54a'; g.lineWidth = 4.5; rr(g, 186, 156, 24, 34, 4); g.stroke(); g.fillStyle = C.fur; ell(g, 122, 30, 52, 15, -0.05); g.fill(); }
        else {
          // しっぽ・首輪の鈴
          g.fillStyle = C.fur; ell(g, 44, 214, 16, 12, -0.5); g.fill();
          g.fillStyle = '#b8222c'; ell(g, 124, 30, 54, 12, -0.05); g.fill();
          g.fillStyle = '#e8bf45'; ell(g, 172, 44, 13, 13); g.fill(); g.fillStyle = '#9c7616'; g.fillRect(162, 44, 20, 3); ell(g, 172, 51, 3, 3); g.fill();
          g.fillStyle = 'rgba(255,255,255,.6)'; ell(g, 167, 39, 3.5, 3.5); g.fill();
        }
      } else if (name === 'head') {
        g.translate(0, 50);
        // 帽子（先が後ろへ垂れる）
        g.fillStyle = lin(g, 20, 20, 170, 80, [[0, C.redD], [1, C.redL]]);
        g.beginPath(); g.moveTo(66, 78); g.lineTo(166, 72);
        g.bezierCurveTo(158, 32, 118, 10, 86, 18); g.bezierCurveTo(52, 26, 30, 56, 26, 106);
        g.bezierCurveTo(42, 88, 56, 80, 66, 78); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 4; g.beginPath(); g.moveTo(92, 30); g.quadraticCurveTo(70, 50, 60, 80); g.stroke();
        g.fillStyle = C.fur; ell(g, 26, 110, 15, 15); g.fill(); g.fillStyle = C.furS; ell(g, 22, 116, 7, 6); g.fill();
        // 後ろ髪
        g.fillStyle = C.fur; ell(g, 80, 118, 16, 30); g.fill();
        // 顔
        g.fillStyle = lin(g, 70, 0, 160, 0, [[0, C.skinD], [0.4, C.skin], [1, C.skin]]); ell(g, 114, 114, 40, 48); g.fill();
        g.fillStyle = C.skinD; ell(g, 90, 118, 9, 13); g.fill();
        g.strokeStyle = 'rgba(120,60,40,.5)'; g.lineWidth = 2; g.beginPath(); g.arc(91, 118, 5, -1.2, 1.2); g.stroke();
        // 眉・目・しわ
        g.fillStyle = C.fur; ell(g, 140, 96, 13, 5, -0.18); g.fill();
        g.fillStyle = '#2a1a17'; ell(g, 140, 106, 3.4, 4); g.fill();
        g.strokeStyle = 'rgba(120,60,40,.45)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(147, 104); g.lineTo(154, 101); g.moveTo(148, 109); g.lineTo(155, 110); g.stroke();
        // 鼻
        g.fillStyle = '#e09a82'; g.beginPath(); g.moveTo(150, 104); g.quadraticCurveTo(166, 112, 164, 122); g.quadraticCurveTo(156, 126, 150, 122); g.closePath(); g.fill();
        g.fillStyle = 'rgba(230,110,100,.35)'; ell(g, 134, 122, 10, 7); g.fill();
        // ひげ
        g.fillStyle = C.fur; g.beginPath(); g.moveTo(94, 118);
        g.bezierCurveTo(84, 156, 98, 206, 128, 238); g.bezierCurveTo(138, 218, 154, 194, 158, 172);
        g.bezierCurveTo(164, 152, 162, 136, 156, 130); g.bezierCurveTo(140, 140, 112, 138, 94, 118); g.closePath(); g.fill();
        g.strokeStyle = C.furS; g.lineWidth = 2.2;
        [[112, 160, 118, 200], [128, 158, 132, 210], [144, 156, 146, 190], [104, 150, 108, 180]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(a - 6, (b + d) / 2, c, d); g.stroke(); });
        g.fillStyle = C.fur; ell(g, 150, 132, 17, 7, -0.15); g.fill(); ell(g, 134, 134, 12, 6, 0.2); g.fill();
        // つば
        g.save(); g.translate(116, 70); g.rotate(-0.05); g.fillStyle = C.fur; rr(g, -56, -13, 112, 26, 13); g.fill();
        g.fillStyle = C.furS; rr(g, -56, 6, 112, 6, 3); g.fill(); g.restore();
      } else if (name === 'thigh') {
        g.fillStyle = lin(g, 18, 0, 82, 0, [[0, C.redD], [0.5, C.red], [1, C.redL]]); rr(g, 18, 6, 64, 166, 28); g.fill();
        g.strokeStyle = 'rgba(40,0,0,.25)'; g.lineWidth = 3; g.beginPath(); g.moveTo(40, 120); g.quadraticCurveTo(52, 140, 66, 132); g.stroke();
      } else if (name === 'shin') {
        g.fillStyle = lin(g, 20, 0, 80, 0, [[0, C.redD], [0.5, C.red], [1, C.redL]]); rr(g, 22, 4, 58, 108, 26); g.fill();
        g.fillStyle = C.boot; g.beginPath(); g.moveTo(22, 100); g.lineTo(80, 100); g.lineTo(84, 148);
        g.quadraticCurveTo(134, 148, 142, 170); g.lineTo(142, 182); g.lineTo(18, 182); g.lineTo(20, 140); g.closePath(); g.fill();
        g.fillStyle = '#0a0606'; g.fillRect(16, 176, 128, 8);
        if (deer) { g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; g.beginPath(); g.moveTo(96, 152); g.lineTo(100, 182); g.stroke(); }
        g.fillStyle = 'rgba(255,255,255,.18)'; ell(g, 118, 160, 14, 4, 0.2); g.fill();
        g.fillStyle = C.fur; rr(g, 14, 90, 76, 24, 11); g.fill(); g.fillStyle = C.furS; rr(g, 14, 106, 76, 7, 3); g.fill();
      } else if (name === 'upperArm') {
        g.fillStyle = lin(g, 16, 0, 74, 0, [[0, C.redD], [0.5, C.red], [1, C.redL]]); rr(g, 17, 6, 56, 146, 27); g.fill();
      } else if (name === 'foreArm') {
        g.fillStyle = lin(g, 16, 0, 70, 0, [[0, C.redD], [0.5, C.red], [1, C.redL]]); rr(g, 16, 4, 52, 104, 25); g.fill();
        g.fillStyle = C.glove; ell(g, 44, 136, 23, 26); g.fill(); if (!deer) { ell(g, 62, 126, 9, 14, 0.5); g.fill(); } else { g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 3; g.beginPath(); g.moveTo(44, 116); g.lineTo(44, 160); g.stroke(); }
        g.fillStyle = 'rgba(255,255,255,.12)'; ell(g, 50, 128, 8, 10); g.fill();
        g.fillStyle = C.fur; rr(g, 10, 94, 66, 24, 11); g.fill(); g.fillStyle = C.furS; rr(g, 10, 110, 66, 6, 3); g.fill();
      } else if (name === 'sack') {
        g.strokeStyle = '#7b552d'; g.lineWidth = 7; g.beginPath(); g.moveTo(176, 36); g.quadraticCurveTo(170, 50, 156, 66); g.stroke();
        g.fillStyle = C.gold ? rad(g, 90, 130, 10, 120, [[0, '#fff0a8'], [0.5, '#e0b13a'], [1, '#8a6410']]) : rad(g, 90, 140, 10, 120, [[0, '#d8b27a'], [1, '#8a6034']]);
        g.beginPath(); g.moveTo(150, 70); g.bezierCurveTo(210, 110, 200, 250, 120, 270); g.bezierCurveTo(40, 284, 10, 200, 30, 140);
        g.bezierCurveTo(46, 100, 100, 70, 150, 70); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(70,40,15,.35)'; g.lineWidth = 3;
        [[70, 120, 60, 230], [110, 110, 120, 250], [150, 120, 160, 220]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(a - 10, (b + d) / 2, c, d); g.stroke(); });
        g.fillStyle = '#7b552d'; ell(g, 152, 68, 18, 11, -0.4); g.fill();
        g.fillStyle = '#c69a62'; g.beginPath(); g.moveTo(148, 60); g.quadraticCurveTo(160, 30, 186, 44); g.quadraticCurveTo(166, 50, 160, 66); g.fill();
        // 袋の鈴
        g.fillStyle = '#e8bf45'; ell(g, 140, 86, 11, 11); g.fill(); g.fillStyle = '#9c7616'; g.fillRect(132, 86, 16, 3); ell(g, 140, 92, 2.5, 2.5); g.fill();
        g.fillStyle = 'rgba(255,255,255,.6)'; ell(g, 136, 82, 3, 3); g.fill();
        g.fillStyle = '#5f8e4a'; rr(g, 52, 160, 34, 30, 5); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.5)'; g.setLineDash([4, 4]); g.lineWidth = 2; rr(g, 55, 163, 28, 24, 4); g.stroke(); g.setLineDash([]);
      }
      if (C.gold) { // 金属っぽいツヤ
        g.save(); g.globalCompositeOperation = 'source-atop';
        g.fillStyle = lin(g, 0, 0, w, h, [[0, 'rgba(255,255,255,0)'], [0.42, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,255,230,.55)'], [0.58, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']]);
        g.fillRect(0, 0, w, h); g.restore();
      }
    }, 5, true);
  };

  function reindeerHead() {
    const C = RC;
    return make(240, 300, (g) => {
      g.translate(0, 50);
      // つの
      g.strokeStyle = '#a77b4a'; g.lineCap = 'round'; g.lineWidth = 11;
      const antler = (x, y, dir) => { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dir * 6, y - 30, x + dir * 24, y - 52); g.stroke();
        g.lineWidth = 8; g.beginPath(); g.moveTo(x + dir * 6, y - 22); g.quadraticCurveTo(x + dir * 22, y - 26, x + dir * 34, y - 22); g.stroke();
        g.beginPath(); g.moveTo(x + dir * 16, y - 40); g.quadraticCurveTo(x + dir * 6, y - 56, x + dir * 4, y - 66); g.stroke(); g.lineWidth = 11; };
      antler(92, 52, -1); antler(130, 46, 1);
      // 耳
      g.fillStyle = C.red; ell(g, 62, 78, 22, 10, 0.5); g.fill(); g.fillStyle = '#e8a6a0'; ell(g, 62, 78, 13, 5, 0.5); g.fill();
      // フード
      g.fillStyle = rad(g, 120, 90, 10, 80, [[0, C.redL], [1, C.redD]]); ell(g, 114, 108, 58, 64); g.fill();
      g.fillStyle = C.furS; ell(g, 131, 118, 42, 49); g.fill();
      g.fillStyle = C.fur; ell(g, 131, 118, 38, 45); g.fill();
      // 顔
      g.fillStyle = lin(g, 90, 0, 170, 0, [[0, C.skinD], [0.4, C.skin], [1, C.skin]]); ell(g, 132, 118, 33, 40); g.fill();
      g.fillStyle = C.fur; ell(g, 144, 98, 12, 5, -0.18); g.fill();
      g.fillStyle = '#2a1a17'; ell(g, 145, 108, 3.4, 4); g.fill();
      g.fillStyle = '#e09a82'; g.beginPath(); g.moveTo(154, 106); g.quadraticCurveTo(170, 114, 168, 124); g.quadraticCurveTo(160, 128, 154, 124); g.closePath(); g.fill();
      g.fillStyle = 'rgba(230,110,100,.35)'; ell(g, 138, 124, 9, 6); g.fill();
      // ひげ（フードの中から）
      g.fillStyle = SC.fur; g.beginPath(); g.moveTo(108, 124);
      g.bezierCurveTo(102, 160, 112, 206, 132, 236); g.bezierCurveTo(142, 216, 156, 194, 160, 172);
      g.bezierCurveTo(166, 152, 164, 138, 158, 132); g.bezierCurveTo(144, 142, 122, 140, 108, 124); g.closePath(); g.fill();
      g.strokeStyle = SC.furS; g.lineWidth = 2.2;
      [[124, 160, 128, 204], [140, 158, 142, 200], [116, 152, 118, 182]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(a - 6, (b + d) / 2, c, d); g.stroke(); });
      g.fillStyle = SC.fur; ell(g, 154, 134, 15, 6.5, -0.15); g.fill(); ell(g, 140, 136, 11, 5.5, 0.2); g.fill();
      // フードのふち
    }, 5, true);
  }

  function treeHead() {
    return make(240, 300, (g) => {
      g.translate(0, 50);
      // 三段のツリーのフード
      const tiers = [[116, 40, 52, 92], [116, 74, 64, 130], [116, 112, 74, 178]];
      tiers.slice().reverse().forEach(([x, top, hw, bot], i) => {
        g.fillStyle = i % 2 ? '#2d7a45' : '#226238';
        g.beginPath(); g.moveTo(x, top); g.lineTo(x + hw, bot); g.lineTo(x - hw, bot); g.closePath(); g.fill();
      });
      const cols = ['#e43c45', '#3b74d6', '#f2c54d', '#e86fb0'];
      [[84, 150], [168, 156], [98, 104], [146, 92], [72, 170]].forEach(([x, y], i) => { g.fillStyle = cols[i % 4]; ell(g, x, y, 7, 7); g.fill(); });
      // 星
      g.fillStyle = '#ffd54a'; star(g, 116, 30, 22, 10); g.fillStyle = '#fff3b0'; star(g, 116, 30, 9, 4);
      // 顔（金のふちは顔の後ろに）
      g.fillStyle = '#c99a2e'; ell(g, 132, 130, 39, 45); g.fill();
      g.fillStyle = '#f2c54d'; ell(g, 132, 130, 36, 42); g.fill();
      g.fillStyle = lin(g, 90, 0, 170, 0, [[0, SC.skinD], [0.4, SC.skin], [1, SC.skin]]); ell(g, 132, 130, 31, 37); g.fill();
      g.fillStyle = SC.fur; ell(g, 144, 112, 12, 5, -0.18); g.fill();
      g.fillStyle = '#2a1a17'; ell(g, 145, 121, 3.4, 4); g.fill();
      g.fillStyle = '#e09a82'; g.beginPath(); g.moveTo(154, 120); g.quadraticCurveTo(168, 128, 166, 137); g.quadraticCurveTo(158, 141, 152, 137); g.closePath(); g.fill();
      g.fillStyle = 'rgba(230,110,100,.35)'; ell(g, 138, 138, 9, 6); g.fill();
      g.fillStyle = SC.fur; g.beginPath(); g.moveTo(110, 138);
      g.bezierCurveTo(104, 170, 114, 214, 132, 244); g.bezierCurveTo(142, 224, 156, 202, 160, 182);
      g.bezierCurveTo(165, 162, 163, 150, 157, 145); g.bezierCurveTo(144, 154, 124, 152, 110, 138); g.closePath(); g.fill();
      g.strokeStyle = SC.furS; g.lineWidth = 2.2;
      [[124, 172, 128, 214], [140, 170, 142, 208], [116, 164, 118, 192]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(a - 6, (b + d) / 2, c, d); g.stroke(); });
      g.fillStyle = SC.fur; ell(g, 152, 146, 14, 6, -0.15); g.fill(); ell(g, 138, 148, 10, 5, 0.2); g.fill();
    }, 5, true);
  }

  function snowmanHead() {
    return make(240, 300, (g) => {
      g.translate(0, 50);
      // 雪玉のフード
      g.fillStyle = rad(g, 128, 96, 10, 80, [[0, '#ffffff'], [1, '#b9c8e0']]); ell(g, 116, 110, 60, 64); g.fill();
      g.fillStyle = '#c9d6ea'; ell(g, 132, 118, 39, 46); g.fill();
      // 顔
      g.fillStyle = lin(g, 90, 0, 170, 0, [[0, SC.skinD], [0.4, SC.skin], [1, SC.skin]]); ell(g, 132, 118, 33, 40); g.fill();
      g.fillStyle = SC.fur; ell(g, 144, 98, 12, 5, -0.18); g.fill();
      g.fillStyle = '#2a1a17'; ell(g, 145, 108, 3.4, 4); g.fill();
      // にんじんの鼻
      g.fillStyle = '#f08a24'; g.beginPath(); g.moveTo(154, 110); g.lineTo(194, 120); g.lineTo(154, 126); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(150,70,10,.5)'; g.lineWidth = 2; [166, 176].forEach(x => { g.beginPath(); g.moveTo(x, 113); g.lineTo(x - 2, 123); g.stroke(); });
      g.fillStyle = 'rgba(230,110,100,.35)'; ell(g, 138, 126, 9, 6); g.fill();
      // ひげ
      g.fillStyle = SC.fur; g.beginPath(); g.moveTo(108, 126);
      g.bezierCurveTo(102, 160, 112, 206, 132, 236); g.bezierCurveTo(142, 216, 156, 194, 160, 172);
      g.bezierCurveTo(166, 152, 164, 140, 158, 134); g.bezierCurveTo(144, 144, 122, 142, 108, 126); g.closePath(); g.fill();
      g.strokeStyle = SC.furS; g.lineWidth = 2.2;
      [[124, 160, 128, 204], [140, 158, 142, 200], [116, 152, 118, 182]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(a - 6, (b + d) / 2, c, d); g.stroke(); });
      g.fillStyle = SC.fur; ell(g, 152, 136, 14, 6, -0.15); g.fill(); ell(g, 138, 138, 10, 5, 0.2); g.fill();
      // シルクハット
      g.save(); g.translate(112, 52); g.rotate(-0.12);
      g.fillStyle = '#1f1f24'; rr(g, -58, 10, 116, 14, 6); g.fill(); rr(g, -38, -52, 76, 66, 6); g.fill();
      g.fillStyle = '#c8323c'; g.fillRect(-38, -4, 76, 12);
      g.fillStyle = '#2f7f4b'; ell(g, 26, 0, 9, 6, 0.4); g.fill(); g.fillStyle = '#d8323c'; ell(g, 30, -6, 5, 5); g.fill();
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(-30, -46, 10, 50);
      g.restore();
    }, 5, true);
  }

  // 子どもの後ろ頭（寝返り中）
  // 女の子：長い髪とおさげ・ピンクのナイトキャップ / 男の子：短い髪・青のナイトキャップ
  const capGrad = (g, sex) => sex === 'girl' ? lin(g, 40, 10, 160, 70, [[0, '#e0679c'], [1, '#f59cc0']]) : lin(g, 40, 10, 160, 70, [[0, '#3f6fc4'], [1, '#5e8fe0']]);
  // 女の子の髪：頭の横からおさげが下がるだけ（あごの下は髪で囲まない）
  const longHair = (g, sex, hair) => {
    if (sex !== 'girl') return;
    g.fillStyle = hair;
    ell(g, 52, 112, 14, 34, 0.12); g.fill(); ell(g, 156, 114, 14, 34, -0.12); g.fill();
    ell(g, 48, 146, 11, 14, 0.1); g.fill(); ell(g, 160, 148, 11, 14, -0.1); g.fill();
    g.fillStyle = '#ff7aa8'; ell(g, 50, 132, 10, 6, 0.3); g.fill(); ell(g, 158, 134, 10, 6, -0.3); g.fill();
  };
  // 首とパジャマのえり（男の子：青 / 女の子：ピンク）
  const neck = (g, sex, skin) => {
    const pj = sex === 'girl' ? ['#f59cc0', '#e0679c'] : ['#7fa8ea', '#3f6fc4'];
    g.fillStyle = lin(g, 0, 150, 0, 184, [[0, pj[0]], [1, pj[1]]]); ell(g, 104, 176, 56, 14); g.fill();
    g.fillStyle = skin; rr(g, 92, 132, 24, 34, 9); g.fill();
    g.fillStyle = 'rgba(160,100,80,.18)'; rr(g, 92, 132, 24, 10, 5); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(84, 164); g.lineTo(104, 176); g.lineTo(124, 164); g.lineTo(118, 160); g.lineTo(104, 168); g.lineTo(90, 160); g.closePath(); g.fill();
  };
  S.childBack = function (sex = 'boy') {
    return make(200, 170, (g) => {
      longHair(g, sex, '#6e4026');
      g.fillStyle = '#6e4026'; ell(g, 104, 96, 54, 50); g.fill();
      g.strokeStyle = 'rgba(40,20,10,.35)'; g.lineWidth = 3;
      [[80, 70, 70, 130], [104, 60, 100, 140], [128, 70, 134, 130]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(a - 8, (b + d) / 2, c, d); g.stroke(); });
      g.fillStyle = '#e8b896'; ell(g, 150, 108, 8, 12); g.fill();
      g.fillStyle = capGrad(g, sex);
      g.beginPath(); g.moveTo(46, 74); g.bezierCurveTo(60, 20, 130, 14, 158, 66); g.bezierCurveTo(150, 40, 175, 30, 186, 54);
      g.bezierCurveTo(170, 44, 150, 54, 158, 70); g.closePath(); g.fill();
      g.fillStyle = '#fff8ee'; g.save(); g.translate(102, 72); g.rotate(-0.04); rr(g, -60, -9, 120, 18, 9); g.fill(); g.restore();
      g.fillStyle = '#fff8ee'; ell(g, 186, 56, 11, 11); g.fill();
    });
  };

  // 床のおもちゃ
  S.floorToy = function (kind) {
    return make(160, 130, (g) => {
      if (kind === 'duck') {
        g.fillStyle = '#ffd23f'; ell(g, 76, 92, 46, 30); g.fill(); ell(g, 104, 50, 26, 26); g.fill();
        g.fillStyle = '#f08a24'; g.beginPath(); g.moveTo(124, 50); g.quadraticCurveTo(150, 54, 128, 62); g.closePath(); g.fill();
        g.fillStyle = '#2b1a12'; ell(g, 110, 44, 4, 4.5); g.fill();
        g.fillStyle = 'rgba(255,255,255,.5)'; ell(g, 62, 80, 14, 7, -0.3); g.fill();
        g.fillStyle = '#e8b420'; ell(g, 60, 92, 20, 12, -0.3); g.fill();
      } else if (kind === 'car') {
        g.fillStyle = '#3b74d6'; rr(g, 14, 64, 132, 36, 12); g.fill();
        g.beginPath(); g.moveTo(44, 66); g.lineTo(58, 36); g.lineTo(110, 36); g.lineTo(124, 66); g.fill();
        g.fillStyle = '#cfe6ff'; g.beginPath(); g.moveTo(62, 62); g.lineTo(70, 42); g.lineTo(84, 42); g.lineTo(84, 62); g.fill(); g.beginPath(); g.moveTo(90, 62); g.lineTo(90, 42); g.lineTo(104, 42); g.lineTo(114, 62); g.fill();
        g.fillStyle = '#222'; ell(g, 44, 102, 16, 16); g.fill(); ell(g, 116, 102, 16, 16); g.fill();
        g.fillStyle = '#bbb'; ell(g, 44, 102, 6, 6); g.fill(); ell(g, 116, 102, 6, 6); g.fill();
        g.fillStyle = '#ffe27a'; ell(g, 142, 76, 5, 5); g.fill();
      } else {
        const b = (x, y, c, t) => { g.fillStyle = c; rr(g, x, y, 44, 44, 5); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center'; g.fillText(t, x + 22, y + 33); };
        b(22, 72, '#e43c45', 'A'); b(70, 72, '#3a8a57', 'B'); b(46, 26, '#f2a33c', 'C');
      }
    });
  };

  S.basket = function () {
    return make(240, 200, (g) => {
      g.fillStyle = '#f3f1ea'; ell(g, 80, 50, 40, 26); g.fill(); g.fillStyle = '#9ec3e8'; ell(g, 140, 46, 44, 24, 0.2); g.fill(); g.fillStyle = '#f2b8c6'; ell(g, 112, 36, 30, 18); g.fill();
      g.fillStyle = lin(g, 0, 50, 0, 196, [[0, '#d8b06c'], [1, '#a77b3c']]);
      g.beginPath(); g.moveTo(22, 56); g.lineTo(218, 56); g.lineTo(200, 192); g.lineTo(40, 192); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(90,55,20,.45)'; g.lineWidth = 3;
      for (let y = 72; y < 190; y += 16) { g.beginPath(); g.moveTo(26, y); g.lineTo(214, y); g.stroke(); }
      for (let x = 40; x < 210; x += 20) { g.beginPath(); g.moveTo(x, 58); g.lineTo(x + (120 - x) * 0.1, 190); g.stroke(); }
      g.fillStyle = '#8a6030'; rr(g, 14, 48, 212, 16, 8); g.fill();
    });
  };

  S.moonPool = function () {
    return make(256, 320, (g) => {
      // 窓の形に落ちる月明かり（奥がせまく手前が広い）
      g.filter = `blur(${6 * RES}px)`;
      const panes = [[0, 0], [1, 0], [0, 1], [1, 1]];
      panes.forEach(([i, j]) => {
        const t0 = 20 + j * 150, t1 = t0 + 138;
        const w0 = 70 + j * 18, w1 = w0 + 18, cx = 128;
        const xL0 = cx - w0 + i * (w0 + 6), xL1 = cx - w1 + i * (w1 + 6);
        g.fillStyle = lin(g, 0, t0, 0, t1, [[0, 'rgba(190,212,255,.55)'], [1, 'rgba(210,225,255,.85)']]);
        g.beginPath(); g.moveTo(xL0, t0); g.lineTo(xL0 + w0 - 6, t0); g.lineTo(xL1 + w1 - 6, t1); g.lineTo(xL1, t1); g.closePath(); g.fill();
      });
      g.filter = 'none';
    }, 0);
  };

  S.bellIcon = null;
  /* ---------------- こども ---------------- */
  // v: sleep / talk / peek / awake
  // withNeck：結果画面用に首とえりを付ける（ベッドで寝ている絵には付けない）
  S.childHead = function (v = 'sleep', sex = 'boy', withNeck) {
    return make(200, withNeck ? 190 : 170, (g) => {
      const skin = '#fbd7bd', hair = '#6e4026';
      if (withNeck) neck(g, sex, skin);
      longHair(g, sex, hair);
      // 後ろ髪は耳のあたりまで（あごのまわりを茶色で囲まない）
      g.fillStyle = hair; ell(g, 102, 86, 54, 44); g.fill();
      g.fillStyle = skin; ell(g, 104, 100, 45, 41); g.fill();
      // 前髪
      g.fillStyle = hair; g.beginPath(); g.moveTo(52, 92); g.bezierCurveTo(60, 50, 140, 40, 152, 86);
      g.bezierCurveTo(138, 72, 124, 82, 112, 70); g.bezierCurveTo(100, 84, 82, 74, 72, 84); g.bezierCurveTo(66, 90, 58, 96, 52, 92); g.fill();
      // ナイトキャップ
      g.fillStyle = capGrad(g, sex);
      g.beginPath(); g.moveTo(46, 74); g.bezierCurveTo(60, 20, 130, 14, 158, 66); g.bezierCurveTo(150, 40, 175, 30, 186, 54);
      g.bezierCurveTo(170, 44, 150, 54, 158, 70); g.closePath(); g.fill();
      g.fillStyle = '#ffe27a'; star(g, 96, 42, 7, 3.5);
      g.fillStyle = '#fff8ee'; g.save(); g.translate(102, 72); g.rotate(-0.04); rr(g, -60, -9, 120, 18, 9); g.fill(); g.restore();
      g.fillStyle = '#fff8ee'; ell(g, 186, 56, 11, 11); g.fill();
      // ほっぺ
      g.fillStyle = 'rgba(255,120,120,.42)'; ell(g, 76, 116, 11, 7); g.fill(); ell(g, 134, 116, 11, 7); g.fill();
      g.strokeStyle = '#4a2b1e'; g.fillStyle = '#4a2b1e'; g.lineWidth = 3.5;
      if (v === 'awake') {
        g.fillStyle = '#fff'; ell(g, 86, 100, 11, 12); g.fill(); ell(g, 124, 100, 11, 12); g.fill();
        g.fillStyle = '#2b1a12'; ell(g, 88, 101, 6, 7.5); g.fill(); ell(g, 126, 101, 6, 7.5); g.fill();
        g.fillStyle = '#fff'; ell(g, 90, 98, 2, 2); g.fill(); ell(g, 128, 98, 2, 2); g.fill();
        g.fillStyle = '#b85a4a'; ell(g, 106, 126, 6, 7.5); g.fill();
      } else if (v === 'peek') {
        g.beginPath(); g.arc(86, 98, 9, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
        g.fillStyle = '#fff'; ell(g, 124, 101, 10, 5); g.fill(); g.fillStyle = '#2b1a12'; ell(g, 124, 102, 4.5, 4); g.fill();
        g.strokeStyle = '#4a2b1e'; g.beginPath(); g.moveTo(113, 96); g.lineTo(135, 97); g.stroke();
        g.beginPath(); g.moveTo(98, 126); g.quadraticCurveTo(106, 122, 114, 127); g.stroke();
      } else {
        g.beginPath(); g.arc(86, 98, 9, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
        g.beginPath(); g.arc(124, 98, 9, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
        if (v === 'talk') { g.fillStyle = '#b85a4a'; ell(g, 106, 126, 7, 5); g.fill(); }
        else { g.beginPath(); g.arc(106, 122, 5, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); }
      }
    });
  };

  function star(g, x, y, r1, r2, n = 5) {
    g.beginPath(); for (let i = 0; i < n * 2; i++) { const r = i % 2 ? r2 : r1, a = -Math.PI / 2 + i * Math.PI / n; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.fill();
  }
  S.star = star;

  S.bed = function () {
    return make(560, 320, (g) => {
      const wood = '#a8693a', woodD = '#7a4724';
      // 脚
      g.fillStyle = woodD; g.fillRect(40, 270, 22, 40); g.fillRect(500, 270, 22, 40);
      // ヘッドボード
      g.fillStyle = lin(g, 20, 0, 90, 0, [[0, woodD], [1, wood]]); rr(g, 18, 70, 70, 240, 14); g.fill();
      g.fillStyle = 'rgba(255,255,255,.12)'; rr(g, 30, 90, 46, 150, 10); g.fill();
      g.fillStyle = '#ffd86b'; star(g, 53, 115, 16, 7);
      // マットレス
      g.fillStyle = '#f5efe4'; rr(g, 70, 210, 460, 66, 18); g.fill();
      g.fillStyle = '#e2d7c4'; g.fillRect(80, 258, 440, 8);
      // まくら
      g.fillStyle = rad(g, 140, 196, 10, 80, [[0, '#ffffff'], [1, '#dfe6f2']]); ell(g, 140, 200, 70, 30, -0.06); g.fill();
      // ふとん
      g.fillStyle = lin(g, 0, 150, 0, 290, [[0, '#4f7fcf'], [1, '#30579e']]);
      g.beginPath(); g.moveTo(178, 214); g.bezierCurveTo(200, 160, 320, 150, 380, 176); g.bezierCurveTo(430, 190, 480, 170, 530, 196);
      g.lineTo(540, 292); g.lineTo(170, 292); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.moveTo(178, 214); g.bezierCurveTo(196, 176, 214, 170, 230, 172); g.lineTo(226, 292); g.lineTo(170, 292); g.closePath(); g.fill();
      const r = rng(3); g.fillStyle = '#ffe07a';
      for (let i = 0; i < 16; i++) star(g, 250 + r() * 270, 200 + r() * 80, 7, 3);
      // フットボード
      g.fillStyle = lin(g, 500, 0, 550, 0, [[0, wood], [1, woodD]]); rr(g, 506, 150, 44, 160, 10); g.fill();
    });
  };

  // ---- 犬の種類 ----
  // ear: prick 立ち耳 / big 大きな立ち耳 / bat コウモリ耳 / flop たれ耳 / long 長いたれ耳
  // tail: curl 巻き尾 / plume ふさふさ / thin 細い / feather 飾り毛 / stub 短い / pom ぽんぽん
  // coat: smooth / fluffy ふわふわ / curly くるくる
  const DOGS = {
    shiba:     { name: '柴犬',            size: 1.0,  fur: '#d98c42', belly: '#fff1dc', ear: 'prick', tail: 'curl',    snout: 1.0, muzzle: '#fff1dc' },
    kuroshiba: { name: '黒柴',            size: 1.0,  fur: '#2f2724', belly: '#f6e6cf', ear: 'prick', tail: 'curl',    snout: 1.0, muzzle: '#f6e6cf', brows: '#e9b878', dark: true },
    dachs:     { name: 'ダックスフンド',  size: 0.95, fur: '#7a4524', belly: '#8d5530', ear: 'long',  tail: 'thin',    snout: 1.35, len: 1.25, legs: 'short', earCol: '#5a3018' },
    poodle:    { name: 'トイプードル',    size: 0.85, fur: '#c48a5c', ear: 'flop', tail: 'pom', snout: 0.9, coat: 'curly', earCol: '#b07848' },
    pome:      { name: 'ポメラニアン',    size: 0.8,  fur: '#f1d6ae', belly: '#fff6e6', ear: 'prick', tail: 'plume',   snout: 0.6, coat: 'fluffy', small: true },
    chihuahua: { name: 'チワワ',          size: 0.72, fur: '#e9c595', belly: '#fff4e2', ear: 'big',   tail: 'thin',    snout: 0.55, bigEye: true, legs: 'thin' },
    corgi:     { name: 'コーギー',        size: 1.0,  fur: '#de8a3e', belly: '#fffaf0', ear: 'big',   tail: 'stub',    snout: 1.05, len: 1.2, legs: 'short', muzzle: '#fffaf0', blaze: true, socks: true },
    pug:       { name: 'パグ',            size: 0.9,  fur: '#e3c89c', belly: '#edd8b2', ear: 'fold',  tail: 'curl',    snout: 0.45, muzzle: '#3b302c', earCol: '#3b302c', wrinkle: true },
    frenchie:  { name: 'フレンチブルドッグ', size: 0.9, fur: '#3a3330', belly: '#f7f1e8', ear: 'bat', tail: 'stub',    snout: 0.45, muzzle: '#2a2422', chest: '#f7f1e8', dark: true, stocky: true },
    beagle:    { name: 'ビーグル',        size: 1.0,  fur: '#c98a43', belly: '#fffaf0', ear: 'long',  tail: 'thin',    snout: 1.1, muzzle: '#fffaf0', saddle: '#33261f', tip: '#fffaf0', socks: true, earCol: '#9a6330' },
    golden:    { name: 'ゴールデンレトリバー', size: 1.25, fur: '#dfa75c', belly: '#efc88e', ear: 'flop', tail: 'feather', snout: 1.25, earCol: '#c98f45', feathered: true },
    husky:     { name: 'シベリアンハスキー', size: 1.2, fur: '#6f7686', belly: '#fbfbfb', ear: 'prick', tail: 'plume',   snout: 1.15, muzzle: '#fbfbfb', huskyMask: true, eye: '#79b8ee', socks: true }
  };
  const PET_NAMES = {
    dog: ['ポチ', 'ハチ', 'コロ', 'マロン', 'モモ', 'ソラ', 'ムギ', 'レオ', 'チョコ', 'こてつ', 'あずき', 'きなこ', 'だいふく', 'ゴン', 'ルル', 'クッキー', 'ハル', 'まめ', 'よっしー'],
    cat: ['タマ', 'ミケ', 'ニャンタ', 'ルナ', 'モカ', 'こむぎ', 'ふく', 'しらたま', 'ミルク', 'おもち', 'ちゃちゃ', 'ノア', 'すず', 'トラ吉', 'よっしー']
  };
  S.DOGS = DOGS; S.PET_NAMES = PET_NAMES;
  S.PICASSO = 'パブロ・ディエゴ・ホセ・フランシスコ・デ・パウラ・フアン・ネポムセーノ・シプリアーノ・デ・ラ・サンティシマ・トリニダード・ルイス・イ・ピカソ';
  function hex2rgb(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }
  function mixC(a, b, t) { const A = hex2rgb(a), B = hex2rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
  // ふわふわ・くるくるの毛並みは、決まった間隔の「波形のふち」で描く（ランダムな丸を並べない）
  function furBlob(g, cx, cy, rx, ry, coat, rot = 0) {
    g.beginPath();
    if (!coat || coat === 'smooth') { g.ellipse(cx, cy, rx, ry, rot, 0, TAU); return; }
    const n = coat === 'curly' ? Math.round((rx + ry) / 6) : Math.round((rx + ry) / 9), amp = coat === 'curly' ? 3.2 : 5;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let k = 0; k <= 160; k++) {
      const t = k / 160 * TAU, b = Math.pow(Math.abs(Math.sin(n * t / 2)), 0.55) * amp;
      const x = Math.cos(t) * (rx - amp * 0.5 + b), y = Math.sin(t) * (ry - amp * 0.5 + b);
      const px = cx + x * cr - y * sr, py = cy + x * sr + y * cr;
      k ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.closePath();
  }
  function curlTexture(g, x0, y0, x1, y1, col) {
    g.strokeStyle = col; g.lineWidth = 1.6;
    for (let y = y0, r = 0; y < y1; y += 9, r++) for (let x = x0 + (r % 2) * 5; x < x1; x += 10) { g.beginPath(); g.arc(x, y, 3.4, 0.4, 4.4); g.stroke(); }
  }
  S.dog = function (v = 'sleep', breed = 'shiba') {
    const B = DOGS[breed] || DOGS.shiba;
    return make(260, 180, (g) => {
      const fur = B.fur, furD = mixC(fur, '#1a1008', B.dark ? 0.25 : 0.2), furL = mixC(fur, '#ffffff', B.dark ? 0.12 : 0.22);
      const belly = B.belly || furL, earC = B.earCol || furD, coat = B.coat || 'smooth';
      const len = B.len || 1, awake = v === 'awake';
      const short = B.legs === 'short';
      const shade = (y0, y1) => lin(g, 0, y0, 0, y1, [[0, furL], [0.45, fur], [1, furD]]);
      const fillBlob = (cx, cy, rx, ry, col, rot) => { furBlob(g, cx, cy, rx, ry, coat, rot); g.fillStyle = col; g.fill(); };
      const texture = (cx, cy, rx, ry) => { if (coat !== 'curly') return; g.save(); furBlob(g, cx, cy, rx, ry, coat); g.clip(); curlTexture(g, cx - rx, cy - ry, cx + rx, cy + ry, 'rgba(80,40,10,.18)'); g.restore(); };

      // ---------- 体のパーツ位置 ----------
      let body, head, legsY, tailBase;
      if (awake) {
        const by = short ? 122 : 106, bry = B.stocky ? 30 : short ? 24 : 26;
        body = { x: 110, y: by, rx: 58 * len, ry: bry };
        head = { x: 110 + 58 * len + 12, y: by - 44, r: B.small ? 30 : B.stocky ? 31 : 28 };
        legsY = 170; tailBase = { x: 110 - 52 * len, y: by - 12 };
      } else {
        body = { x: 112, y: 134, rx: 74 * len, ry: short ? 28 : B.stocky ? 34 : 32 };
        head = { x: 112 + 74 * len - 4, y: 132, r: B.small ? 30 : B.stocky ? 30 : 27 };
        legsY = 170; tailBase = { x: 112 - 70 * len, y: 128 };
      }
      // はみ出さないように少しつめる
      const over = head.x + head.r + 30 * (B.snout || 1) - 252;
      if (over > 0) { body.x -= over; head.x -= over; tailBase.x -= over; }
      const back = body.x - body.rx;

      // ---------- しっぽ（体の後ろ） ----------
      const tail = () => {
        const tx = tailBase.x + 6, ty = tailBase.y;
        g.lineCap = 'round';
        if (B.tail === 'curl') {
          g.strokeStyle = fur; g.lineWidth = 13; g.beginPath(); g.arc(tx + 10, ty - 14, 13, 0.7, 5.6); g.stroke();
          g.strokeStyle = belly; g.lineWidth = 5; g.beginPath(); g.arc(tx + 10, ty - 14, 13, 3.6, 5.4); g.stroke();
        } else if (B.tail === 'plume') {
          g.fillStyle = fur; furBlob(g, tx + 16, ty - 18, 26, 16, B.coat === 'fluffy' ? 'fluffy' : 'fluffy', awake ? -0.5 : -0.25); g.fill();
          if (B.huskyMask) { g.fillStyle = belly; furBlob(g, tx + 10, ty - 10, 16, 8, 'fluffy', -0.4); g.fill(); }
        } else if (B.tail === 'feather') {
          g.strokeStyle = belly; g.lineWidth = 16; g.beginPath(); g.moveTo(tx + 8, ty + 2);
          awake ? g.quadraticCurveTo(tx - 22, ty + 4, tx - 26, ty + 34) : g.quadraticCurveTo(tx - 26, ty + 22, tx - 4, ty + 38); g.stroke();
          g.strokeStyle = fur; g.lineWidth = 9; g.beginPath(); g.moveTo(tx + 8, ty);
          awake ? g.quadraticCurveTo(tx - 20, ty, tx - 24, ty + 30) : g.quadraticCurveTo(tx - 24, ty + 18, tx - 2, ty + 34); g.stroke();
        } else if (B.tail === 'thin') {
          g.strokeStyle = fur; g.lineWidth = 7; g.beginPath(); g.moveTo(tx + 8, ty + 2);
          awake ? g.quadraticCurveTo(tx - 16, ty - 4, tx - 14, ty - 30) : g.quadraticCurveTo(tx - 24, ty + 24, tx + 2, ty + 38); g.stroke();
          if (B.tip) { g.strokeStyle = B.tip; g.lineWidth = 7; g.beginPath(); awake ? (g.moveTo(tx - 15, ty - 22), g.lineTo(tx - 14, ty - 30)) : (g.moveTo(tx - 6, ty + 34), g.lineTo(tx + 2, ty + 38)); g.stroke(); }
        } else if (B.tail === 'pom') {
          g.strokeStyle = fur; g.lineWidth = 6; g.beginPath(); g.moveTo(tx + 8, ty); g.lineTo(tx - 4, ty - 16); g.stroke();
          g.fillStyle = fur; furBlob(g, tx - 6, ty - 22, 12, 11, 'curly'); g.fill(); texture(tx - 6, ty - 22, 12, 11);
        } else { g.fillStyle = fur; ell(g, tx + 2, ty - 2, 9, 7); g.fill(); }
      };
      if (B.tail !== 'plume' && B.tail !== 'curl') tail();

      // ---------- 足 ----------
      const leg = (x, top, w, col, far) => {
        g.fillStyle = far ? furD : col; rr(g, x - w / 2, top, w, legsY - top, w / 2); g.fill();
        g.fillStyle = B.socks ? belly : far ? furD : col; rr(g, x - w / 2 - 1, legsY - 10, w + 6, 10, 5); g.fill();
      };
      if (awake) {
        const w = B.legs === 'thin' ? 11 : B.stocky ? 18 : 15, top = body.y + 4;
        const xs = [back + 22, back + 40, body.x + body.rx - 30, body.x + body.rx - 12];
        leg(xs[1], top, w, fur, true); leg(xs[3], top, w, fur, true);
        leg(xs[0], top, w, fur); leg(xs[2], top, w, fur);
      }

      // ---------- 体 ----------
      fillBlob(body.x, body.y, body.rx, body.ry, shade(body.y - body.ry, body.y + body.ry));
      texture(body.x, body.y, body.rx, body.ry);
      g.save(); furBlob(g, body.x, body.y, body.rx, body.ry, coat); g.clip();
      // おなか・胸の明るい毛
      g.fillStyle = belly; ell(g, body.x + body.rx * 0.25, body.y + body.ry * 0.95, body.rx * 0.75, body.ry * 0.45); g.fill();
      if (B.chest) { g.fillStyle = B.chest; ell(g, body.x + body.rx * 0.8, body.y + 4, 22, body.ry); g.fill(); }
      if (B.saddle) { g.fillStyle = B.saddle; ell(g, body.x - body.rx * 0.1, body.y - body.ry * 0.75, body.rx * 0.65, body.ry * 0.55); g.fill(); }
      if (B.huskyMask) { g.fillStyle = belly; ell(g, body.x + body.rx * 0.3, body.y + body.ry * 0.9, body.rx * 0.8, body.ry * 0.55); g.fill(); }
      // 後ろ足のもも（線で少しだけ）
      g.strokeStyle = 'rgba(40,20,10,.22)'; g.lineWidth = 2.5; g.beginPath(); g.arc(back + 30, body.y + 4, body.ry * 0.7, -1.6, 0.9); g.stroke();
      g.restore();
      if (B.feathered) { g.fillStyle = furL; for (let k = 0; k < 6; k++) { const x = body.x - body.rx * 0.5 + k * body.rx * 0.22; g.beginPath(); g.moveTo(x - 9, body.y + body.ry * 0.8); g.quadraticCurveTo(x, body.y + body.ry + 10, x + 9, body.y + body.ry * 0.8); g.fill(); } }
      if (B.tail === 'plume' || B.tail === 'curl') tail();

      // 寝ている時の前足（あごの下にそろえる）
      if (!awake) {
        const px = head.x - 18, w = 44 + (B.snout || 1) * 8;
        g.fillStyle = furD; rr(g, px - 4, legsY - 16, w, 12, 6); g.fill();
        g.fillStyle = B.socks ? belly : fur; rr(g, px + 4, legsY - 13, w, 13, 6.5); g.fill();
      }

      // ---------- 頭 ----------
      const hx = head.x, hy = head.y, hr = head.r, sn = B.snout || 1;
      const earBack = () => {
        g.fillStyle = earC;
        if (B.ear === 'prick' || B.ear === 'big') {
          const k = B.ear === 'big' ? 1.45 : 1;
          g.beginPath(); g.moveTo(hx - hr * 0.75, hy - hr * 0.45); g.quadraticCurveTo(hx - hr * 0.95, hy - hr * (1.2 + 0.5 * k), hx - hr * 0.55, hy - hr * (1.25 + 0.55 * k)); g.quadraticCurveTo(hx - hr * 0.15, hy - hr * 1.2, hx - hr * 0.05, hy - hr * 0.75); g.closePath(); g.fill();
          g.fillStyle = B.dark ? '#c98a8a' : '#f0b2a8';
          g.beginPath(); g.moveTo(hx - hr * 0.62, hy - hr * 0.7); g.quadraticCurveTo(hx - hr * 0.78, hy - hr * (1.15 + 0.45 * k), hx - hr * 0.55, hy - hr * (1.17 + 0.5 * k)); g.quadraticCurveTo(hx - hr * 0.3, hy - hr * 1.1, hx - hr * 0.22, hy - hr * 0.8); g.closePath(); g.fill();
        } else if (B.ear === 'bat') {
          g.beginPath(); g.ellipse(hx - hr * 0.45, hy - hr * 1.15, hr * 0.34, hr * 0.62, -0.25, 0, TAU); g.fill();
          g.fillStyle = '#c98a8a'; g.beginPath(); g.ellipse(hx - hr * 0.42, hy - hr * 1.12, hr * 0.18, hr * 0.42, -0.25, 0, TAU); g.fill();
        }
      };
      const earFront = () => {
        g.fillStyle = earC;
        if (B.ear === 'flop' || B.ear === 'long') {
          const L = B.ear === 'long' ? 1.25 : 0.95;
          if (coat === 'curly') { furBlob(g, hx - hr * 0.55, hy + hr * 0.15, hr * 0.36, hr * 0.62 * L, 'curly', 0.15); g.fill(); texture(hx - hr * 0.55, hy + hr * 0.15, hr * 0.36, hr * 0.62 * L); return; }
          g.beginPath(); g.moveTo(hx - hr * 0.75, hy - hr * 0.55);
          g.quadraticCurveTo(hx - hr * 0.05, hy - hr * 0.85, hx - hr * 0.2, hy - hr * 0.2);
          g.quadraticCurveTo(hx - hr * 0.25, hy + hr * (0.5 + 0.6 * L), hx - hr * 0.6, hy + hr * (0.45 + 0.6 * L));
          g.quadraticCurveTo(hx - hr * 1.0, hy + hr * 0.4, hx - hr * 0.75, hy - hr * 0.55); g.fill();
        } else if (B.ear === 'fold') {
          g.beginPath(); g.moveTo(hx - hr * 0.8, hy - hr * 0.55); g.quadraticCurveTo(hx - hr * 0.4, hy - hr * 1.0, hx - hr * 0.15, hy - hr * 0.6); g.quadraticCurveTo(hx - hr * 0.4, hy - hr * 0.2, hx - hr * 0.6, hy - hr * 0.1); g.closePath(); g.fill();
        }
      };
      earBack();
      // 首輪のための首
      g.fillStyle = fur; ell(g, hx - hr * 0.55, hy + (awake ? hr * 0.6 : 0), hr * 0.55, hr * 0.6); g.fill();
      fillBlob(hx, hy, hr * 1.05, hr * 0.92, shade(hy - hr, hy + hr));
      texture(hx, hy, hr * 1.05, hr * 0.92);
      if (coat === 'curly') { g.fillStyle = fur; furBlob(g, hx - 2, hy - hr * 0.85, hr * 0.6, hr * 0.38, 'curly'); g.fill(); texture(hx - 2, hy - hr * 0.85, hr * 0.6, hr * 0.38); }
      g.save(); ell(g, hx, hy, hr * 1.05, hr * 0.92); g.clip();
      if (B.huskyMask) { g.fillStyle = belly; g.beginPath(); g.moveTo(hx - hr * 0.2, hy + hr); g.quadraticCurveTo(hx - hr * 0.1, hy - hr * 0.3, hx + hr * 0.35, hy - hr * 0.45); g.lineTo(hx + hr * 1.2, hy - hr * 0.2); g.lineTo(hx + hr * 1.2, hy + hr); g.fill(); }
      if (B.blaze) { g.fillStyle = belly; g.beginPath(); g.moveTo(hx + hr * 0.05, hy - hr); g.quadraticCurveTo(hx + hr * 0.35, hy - hr * 0.2, hx + hr * 0.4, hy + hr); g.lineTo(hx + hr * 1.2, hy + hr); g.lineTo(hx + hr * 0.4, hy - hr); g.fill(); }
      if (B.belly && !B.huskyMask && !B.blaze) { g.fillStyle = belly; ell(g, hx + hr * 0.15, hy + hr * 0.78, hr * 0.75, hr * 0.38); g.fill(); }
      g.restore();
      // 口もと
      const mx = hx + hr * (0.55 + 0.35 * sn), my = hy + hr * 0.22, mrx = hr * (0.3 + 0.32 * sn), mry = hr * (sn < 0.7 ? 0.42 : 0.36);
      g.fillStyle = B.muzzle || mixC(fur, '#ffffff', 0.12); ell(g, mx, my, mrx, mry); g.fill();
      if (!B.muzzle) { g.fillStyle = 'rgba(255,255,255,.18)'; ell(g, mx, my - 2, mrx * 0.8, mry * 0.6); g.fill(); }
      if (B.wrinkle) { g.strokeStyle = 'rgba(40,25,20,.55)'; g.lineWidth = 2; [[-0.35, -0.62], [-0.1, -0.7]].forEach(([dx, dy]) => { g.beginPath(); g.arc(hx + hr * (0.25 + dx), hy + hr * dy + 10, 8, 3.6, 5.6); g.stroke(); }); }
      g.fillStyle = '#231612'; ell(g, mx + mrx * 0.8, my - mry * 0.35, Math.max(5, hr * 0.2), Math.max(4, hr * 0.15)); g.fill();
      g.fillStyle = 'rgba(255,255,255,.55)'; ell(g, mx + mrx * 0.8 - 2, my - mry * 0.35 - 2, 2, 1.4); g.fill();
      g.strokeStyle = B.muzzle && B.dark ? 'rgba(255,255,255,.5)' : '#3a2620'; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(mx + mrx * 0.8, my - mry * 0.15); g.lineTo(mx + mrx * 0.75, my + mry * 0.4); g.stroke();
      if (awake) {   // ワン！の口
        g.fillStyle = '#7a2626'; g.beginPath(); g.ellipse(mx + mrx * 0.35, my + mry * 0.75, mrx * 0.42, mry * 0.38, 0, 0, Math.PI); g.fill();
        g.fillStyle = '#e8737a'; ell(g, mx + mrx * 0.35, my + mry * 0.95, mrx * 0.2, mry * 0.16); g.fill();
      } else {
        g.beginPath(); g.moveTo(mx + mrx * 0.75, my + mry * 0.4); g.quadraticCurveTo(mx + mrx * 0.3, my + mry * 0.75, mx - mrx * 0.1, my + mry * 0.35); g.stroke();
      }
      // 目
      const ex = hx + hr * 0.32, ey = hy - hr * 0.2;
      if (B.brows) { g.fillStyle = B.brows; ell(g, ex - 1, ey - hr * 0.32, hr * 0.14, hr * 0.1); g.fill(); }
      if (awake) {
        const er = hr * (B.bigEye ? 0.2 : 0.14);
        g.fillStyle = B.eye || '#24160f'; ell(g, ex, ey, er, er * 1.1); g.fill();
        if (B.eye) { g.fillStyle = '#1b1b1b'; ell(g, ex + 1, ey, er * 0.5, er * 0.6); g.fill(); }
        g.fillStyle = '#fff'; ell(g, ex + er * 0.35, ey - er * 0.4, er * 0.32, er * 0.32); g.fill();
      } else {
        g.strokeStyle = B.dark ? '#f1e6d8' : '#3a2620'; g.lineWidth = 2.6;
        g.beginPath(); g.arc(ex, ey - 2, hr * 0.16, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      }
      earFront();
      // 首輪
      g.strokeStyle = B.dark ? '#e04646' : '#d33'; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.arc(hx - hr * 0.1, hy + (awake ? hr * 0.25 : 0), hr * 0.92, awake ? 1.75 : 1.9, awake ? 2.55 : 2.75); g.stroke();
      g.fillStyle = '#f2c54d'; const ca = awake ? 2.2 : 2.35; ell(g, hx - hr * 0.1 + Math.cos(ca) * hr * 0.95, hy + (awake ? hr * 0.25 : 0) + Math.sin(ca) * hr * 0.95 + 5, 4.5, 4.5); g.fill();
    });
  };

  // ---- 猫の種類 ----
  const CATS = {
    mike:  { name: '三毛猫', base: '#f6f1e8', patches: ['#e8963c', '#3a2e2a'], eye: '#f2d14c' },
    kuro:  { name: '黒猫', base: '#2b2a30', eye: '#f2d14c', dark: true },
    shiro: { name: '白猫', base: '#fbfaf6', eye: '#7fb8ef' },
    tora:  { name: '茶トラ', base: '#e8973c', stripe: '#b8651c', eye: '#9bc94b' },
    saba:  { name: 'サバトラ', base: '#8d8f99', stripe: '#5f606a', eye: '#f2d14c' },
    siam:  { name: 'シャム猫', base: '#f1e3cc', points: '#5a3e2e', eye: '#6fa8e8' }
  };
  S.CATS = CATS;
  S.cat = function (v = 'sleep', breed = 'saba') {
    const B = CATS[breed] || CATS.saba;
    return make(220, 150, (g) => {
      const c1 = B.base, pt = B.points || c1, line = B.dark ? '#cfcfd8' : '#2b2b2b';
      g.fillStyle = c1; ell(g, 104, 104, 72, 36); g.fill();
      g.save(); ell(g, 104, 104, 72, 36); g.clip();
      if (B.stripe) { g.strokeStyle = B.stripe; g.lineWidth = 6; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(66 + i * 22, 84, 14, 0.2, 1.4); g.stroke(); } }
      if (B.patches) { const r = rng(5); B.patches.forEach((c, k) => { g.fillStyle = c; ell(g, 70 + k * 46 + r() * 10, 90 + r() * 16, 26, 18, r()); g.fill(); }); }
      if (B.points) { g.fillStyle = 'rgba(90,62,46,.25)'; ell(g, 60, 110, 30, 26); g.fill(); }
      g.restore();
      g.strokeStyle = B.points ? pt : (B.patches ? B.patches[1] : c1); g.lineWidth = 14; g.beginPath(); g.moveTo(40, 110); g.quadraticCurveTo(30, 140, 90, 136); g.stroke();
      const hx = v === 'awake' ? 168 : 164, hy = v === 'awake' ? 70 : 96;
      g.fillStyle = c1; ell(g, hx, hy, 32, 28); g.fill();
      g.fillStyle = B.points ? pt : (B.patches ? B.patches[0] : c1);
      g.beginPath(); g.moveTo(hx - 28, hy - 10); g.lineTo(hx - 22, hy - 40); g.lineTo(hx - 6, hy - 22); g.fill();
      g.fillStyle = B.points ? pt : (B.patches ? B.patches[1] : c1);
      g.beginPath(); g.moveTo(hx + 26, hy - 10); g.lineTo(hx + 22, hy - 40); g.lineTo(hx + 6, hy - 22); g.fill();
      if (B.points) { g.fillStyle = 'rgba(90,62,46,.55)'; ell(g, hx + 3, hy + 8, 20, 15); g.fill(); }
      if (B.stripe) { g.strokeStyle = B.stripe; g.lineWidth = 4; [-8, 0, 8].forEach(o => { g.beginPath(); g.moveTo(hx + o, hy - 26); g.lineTo(hx + o, hy - 16); g.stroke(); }); }
      g.fillStyle = '#f3b3b8'; g.beginPath(); g.moveTo(hx - 22, hy - 16); g.lineTo(hx - 19, hy - 32); g.lineTo(hx - 11, hy - 22); g.fill();
      if (!B.dark && !B.points) { g.fillStyle = '#fff'; ell(g, hx + 4, hy + 10, 14, 9); g.fill(); }
      if (v === 'awake') {
        g.fillStyle = B.eye; ell(g, hx - 10, hy - 2, 8, 9); g.fill(); ell(g, hx + 14, hy - 2, 8, 9); g.fill();
        g.fillStyle = '#1b1b1b'; ell(g, hx - 10, hy - 2, 2.5, 8); g.fill(); ell(g, hx + 14, hy - 2, 2.5, 8); g.fill();
      } else {
        g.strokeStyle = line; g.lineWidth = 3;
        g.beginPath(); g.arc(hx - 10, hy - 2, 6, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
        g.beginPath(); g.arc(hx + 14, hy - 2, 6, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      }
      g.fillStyle = '#e48b96'; ell(g, hx + 2, hy + 6, 4, 3); g.fill();
      g.strokeStyle = B.dark ? 'rgba(255,255,255,.6)' : 'rgba(255,255,255,.8)'; g.lineWidth = 1.5;
      [[-1, 0], [-1, 6], [1, 0], [1, 6]].forEach(([s, o]) => { g.beginPath(); g.moveTo(hx + 2 + s * 10, hy + 10 + o / 2); g.lineTo(hx + 2 + s * 34, hy + 6 + o); g.stroke(); });
      g.fillStyle = '#c94b4b'; rr(g, hx - 22, hy + 22, 44, 7, 3); g.fill();
      g.fillStyle = '#f2c54d'; ell(g, hx, hy + 31, 5, 5); g.fill();
    });
  };

  /* ---------------- 小道具 ---------------- */
  S.tree = function () {
    return make(320, 460, (g) => {
      g.fillStyle = '#6b3f22'; g.fillRect(146, 370, 28, 40);
      g.fillStyle = lin(g, 110, 0, 210, 0, [[0, '#9e2228'], [1, '#d63a3f']]);
      g.beginPath(); g.moveTo(108, 396); g.lineTo(212, 396); g.lineTo(200, 448); g.lineTo(120, 448); g.closePath(); g.fill();
      g.fillStyle = '#f2c54d'; g.fillRect(108, 396, 104, 8);
      const layers = [[60, 372, 260, 300], [80, 292, 240, 220], [100, 214, 220, 146], [124, 140, 196, 70]];
      layers.forEach(([l, b, r, t], i) => {
        g.fillStyle = lin(g, l, 0, r, 0, [[0, '#1c5a35'], [0.55, '#2d8048'], [1, '#1f6639']]);
        g.beginPath(); g.moveTo(160, t);
        const n = 6; for (let k = 0; k <= n; k++) { const x = r - (r - l) * k / n; g.lineTo(x, b + (k % 2 ? -10 : 4)); }
        g.closePath(); g.fill();
      });
      g.strokeStyle = '#f0d27a'; g.lineWidth = 4;
      [[90, 330, 230, 300], [110, 250, 214, 228], [128, 178, 196, 162]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo((a + c) / 2, d + 28, c, d); g.stroke(); });
      const r = rng(11), cols = ['#e43c45', '#3b74d6', '#f2c54d', '#e86fb0', '#e9eef7'];
      for (let i = 0; i < 18; i++) {
        const t = r(), y = 90 + t * 270, half = 20 + t * 85, x = 160 + (r() * 2 - 1) * half * 0.8;
        g.fillStyle = cols[i % cols.length]; ell(g, x, y, 8, 8); g.fill();
        g.fillStyle = 'rgba(255,255,255,.7)'; ell(g, x - 2.5, y - 2.5, 2.4, 2.4); g.fill();
      }
      g.fillStyle = '#ffd54a'; star(g, 160, 60, 30, 13);
      g.fillStyle = '#fff3b0'; star(g, 160, 60, 14, 6);
    });
  };

  S.giftPile = function () {
    return make(320, 130, (g) => {
      const box = (x, w, h, c, rb) => {
        g.fillStyle = c; rr(g, x, 120 - h, w, h, 4); g.fill();
        g.fillStyle = rb; g.fillRect(x + w / 2 - 5, 120 - h, 10, h); g.fillRect(x, 120 - h + h / 2 - 5, w, 10);
        g.beginPath(); g.ellipse(x + w / 2 - 10, 120 - h - 6, 11, 7, -0.4, 0, TAU); g.ellipse(x + w / 2 + 10, 120 - h - 6, 11, 7, 0.4, 0, TAU); g.fill();
      };
      box(20, 80, 60, '#3a8a57', '#f2c54d'); box(110, 64, 90, '#c8323c', '#fff'); box(190, 100, 50, '#3c66c2', '#f28fbd'); box(66, 40, 30, '#f2c54d', '#c8323c');
    });
  };

  S.present = function () {
    return make(160, 160, (g) => {
      g.fillStyle = lin(g, 20, 60, 140, 150, [[0, '#e43c45'], [1, '#a5202a']]); rr(g, 24, 62, 112, 86, 6); g.fill();
      g.fillStyle = '#b81f29'; rr(g, 18, 52, 124, 24, 6); g.fill();
      g.fillStyle = '#ffd54a'; g.fillRect(72, 52, 16, 96);
      g.beginPath(); g.ellipse(62, 40, 20, 12, -0.5, 0, TAU); g.ellipse(98, 40, 20, 12, 0.5, 0, TAU); g.fill();
      g.fillStyle = '#e9b52f'; ell(g, 80, 48, 9, 9); g.fill();
      g.fillStyle = '#fffaf0'; g.save(); g.translate(108, 108); g.rotate(0.15); rr(g, -16, -10, 32, 20, 3); g.fill();
      label(g, 'MERRY', 0, 1, 12, '#c8323c', '#fffaf0', 0.1); g.restore();
    });
  };

  S.fireplace = function () {
    return make(400, 330, (g) => {
      g.fillStyle = '#8c3f31'; g.fillRect(30, 60, 340, 262);
      g.strokeStyle = 'rgba(40,10,5,.35)'; g.lineWidth = 2;
      for (let y = 60; y < 322; y += 22) { g.beginPath(); g.moveTo(30, y); g.lineTo(370, y); g.stroke(); const o = (y / 22) % 2 ? 0 : 22; for (let x = 30 + o; x < 370; x += 44) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 22); g.stroke(); } }
      g.fillStyle = lin(g, 0, 40, 0, 74, [[0, '#7a4a2a'], [1, '#5a3218']]); rr(g, 10, 40, 380, 34, 6); g.fill();
      g.fillStyle = rad(g, 200, 300, 10, 140, [[0, '#3a1a10'], [1, '#120806']]);
      g.beginPath(); g.moveTo(90, 322); g.lineTo(90, 170); g.quadraticCurveTo(200, 110, 310, 170); g.lineTo(310, 322); g.closePath(); g.fill();
      g.fillStyle = '#5b3520'; ell(g, 170, 304, 50, 12, 0.08); g.fill(); ell(g, 232, 306, 50, 12, -0.08); g.fill();
      // くつした
      [[96, '#d8323c'], [300, '#2f7f4b']].forEach(([x, c]) => {
        g.fillStyle = '#fffaf0'; rr(g, x - 20, 74, 40, 14, 5); g.fill();
        g.fillStyle = c; g.beginPath(); g.moveTo(x - 17, 88); g.lineTo(x + 17, 88); g.lineTo(x + 17, 132); g.quadraticCurveTo(x + 17, 150, x + 36, 152); g.quadraticCurveTo(x + 44, 168, x + 22, 170); g.lineTo(x - 2, 168); g.quadraticCurveTo(x - 17, 164, x - 17, 140); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i < 3; i++) { ell(g, x - 4 + i * 7, 104 + i * 14, 3, 3); g.fill(); }
      });
      // 写真立て
      g.fillStyle = '#e8c779'; rr(g, 168, 6, 64, 36, 3); g.fill(); g.fillStyle = '#7fa6c9'; g.fillRect(174, 12, 52, 24);
      g.fillStyle = '#fff'; ell(g, 190, 26, 5, 5); g.fill(); ell(g, 208, 24, 6, 6); g.fill();
    });
  };

  S.fire = function (k = 0) {
    return make(160, 150, (g) => {
      const r = rng(20 + k);
      const flame = (x, w, h, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(x - w, 140); g.quadraticCurveTo(x - w * 1.1, 140 - h * 0.6, x + (r() - 0.5) * 16, 140 - h); g.quadraticCurveTo(x + w * 1.1, 140 - h * 0.6, x + w, 140); g.closePath(); g.fill(); };
      flame(50, 26, 80 + r() * 20, '#ff6a2a'); flame(110, 26, 80 + r() * 20, '#ff6a2a'); flame(80, 36, 110 + r() * 20, '#ff7d2d');
      flame(60, 16, 56 + r() * 16, '#ffb43a'); flame(100, 16, 56 + r() * 16, '#ffb43a'); flame(80, 20, 70 + r() * 16, '#ffd65c');
      flame(80, 10, 36, '#fff3b8');
    }, 0);
  };

  S.sofa = function () {
    return make(460, 240, (g) => {
      const c = '#7d2f3d', cd = '#5a1e2a', cl = '#9b4352';
      g.fillStyle = '#3e2a1c'; g.fillRect(50, 210, 16, 24); g.fillRect(394, 210, 16, 24);
      g.fillStyle = lin(g, 0, 20, 0, 140, [[0, cl], [1, c]]); rr(g, 40, 22, 380, 140, 30); g.fill();
      g.fillStyle = c; rr(g, 30, 130, 400, 86, 22); g.fill();
      g.fillStyle = cl; rr(g, 70, 116, 158, 44, 18); g.fill(); rr(g, 232, 116, 158, 44, 18); g.fill();
      g.fillStyle = cd; rr(g, 10, 86, 64, 136, 28); g.fill(); rr(g, 386, 86, 64, 136, 28); g.fill();
      g.fillStyle = 'rgba(255,255,255,.12)'; rr(g, 20, 94, 30, 40, 14); g.fill(); rr(g, 396, 94, 30, 40, 14); g.fill();
      // クッション
      g.fillStyle = '#e8c56a'; g.save(); g.translate(330, 96); g.rotate(0.2); rr(g, -34, -30, 68, 60, 16); g.fill();
      g.fillStyle = '#c94b4b'; star(g, 0, 0, 16, 7); g.restore();
      // ブランケット
      g.fillStyle = '#3f7d5a'; g.beginPath(); g.moveTo(60, 120); g.lineTo(130, 120); g.lineTo(150, 214); g.lineTo(70, 214); g.closePath(); g.fill();
      g.strokeStyle = '#e8d7b0'; g.lineWidth = 4; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(64 + i * 4, 140 + i * 26); g.lineTo(136 + i * 4, 140 + i * 26); g.stroke(); }
    });
  };

  S.window = function (moon = true) {
    return make(260, 300, (g) => {
      g.fillStyle = '#f4efe6'; rr(g, 10, 10, 240, 280, 8); g.fill();
      g.fillStyle = lin(g, 0, 26, 0, 270, [[0, '#0d1636'], [1, '#33457a']]); g.fillRect(28, 28, 204, 236);
      const r = rng(5); g.fillStyle = '#fff';
      for (let i = 0; i < 40; i++) { const s = r() * 2.2 + 0.6; ell(g, 30 + r() * 200, 30 + r() * 232, s, s); g.fill(); }
      if (moon) { g.fillStyle = rad(g, 176, 80, 4, 60, [[0, 'rgba(255,248,210,.6)'], [1, 'rgba(255,248,210,0)']]); g.fillRect(100, 20, 140, 130); g.fillStyle = '#fff6cf'; ell(g, 176, 80, 26, 26); g.fill(); g.fillStyle = '#e9dca5'; ell(g, 168, 74, 5, 5); g.fill(); ell(g, 184, 90, 4, 4); g.fill(); }
      g.fillStyle = '#e9f1ff'; g.beginPath(); g.moveTo(28, 264); g.quadraticCurveTo(90, 220, 150, 244); g.quadraticCurveTo(200, 226, 232, 240); g.lineTo(232, 264); g.fill();
      g.fillStyle = '#f4efe6'; g.fillRect(124, 28, 12, 236); g.fillRect(28, 140, 204, 12);
      g.fillStyle = '#ffffff'; rr(g, 0, 268, 260, 26, 6); g.fill();
      g.fillStyle = '#eef5ff'; ell(g, 60, 268, 30, 8); g.fill(); ell(g, 190, 268, 40, 9); g.fill();
    });
  };

  S.curtain = function (c1 = '#c44957', c2 = '#9b3040', w = 150, h = 380) {
    return make(w, h, (g) => {
      g.fillStyle = '#6b4a2a'; rr(g, 4, 6, w - 8, 14, 6); g.fill();
      for (let i = 0; i < 5; i++) {
        const x = 14 + i * (w - 28) / 5;
        g.fillStyle = i % 2 ? c2 : c1;
        g.beginPath(); g.moveTo(x, 18); g.lineTo(x + (w - 28) / 5 + 2, 18); g.quadraticCurveTo(x + (w - 28) / 5 + 8, h / 2, x + (w - 28) / 5 + 4 + (i - 2) * 2, h - 10); g.lineTo(x + (i - 2) * 2, h - 10); g.quadraticCurveTo(x - 4, h / 2, x, 18); g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(14, 18, w - 28, 10);
      g.fillStyle = '#e8c56a'; rr(g, 10, h * 0.55, w - 20, 10, 5); g.fill();
    });
  };

  S.frame = function (kind = 0) {
    return make(150, 130, (g) => {
      g.fillStyle = kind === 2 ? '#2e2e33' : '#c99a52'; rr(g, 8, 8, 134, 114, 6); g.fill();
      g.fillStyle = '#f3ead8'; g.fillRect(22, 22, 106, 86);
      if (kind === 0) { // 山の絵
        g.fillStyle = '#9cc3e6'; g.fillRect(22, 22, 106, 86);
        g.fillStyle = '#5c7f9d'; g.beginPath(); g.moveTo(22, 108); g.lineTo(62, 50); g.lineTo(96, 108); g.fill();
        g.fillStyle = '#7da0bd'; g.beginPath(); g.moveTo(60, 108); g.lineTo(100, 60); g.lineTo(128, 108); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.moveTo(62, 50); g.lineTo(54, 62); g.lineTo(70, 62); g.fill();
      } else if (kind === 1) { // 家族写真
        g.fillStyle = '#e8d6b8'; g.fillRect(22, 22, 106, 86);
        [[48, '#5b7bb5', 22], [76, '#d0607a', 20], [102, '#e8a23b', 14]].forEach(([x, c, s]) => {
          g.fillStyle = '#f7cfae'; ell(g, x, 108 - s * 3.2, s * 0.55, s * 0.55); g.fill();
          g.fillStyle = c; rr(g, x - s * 0.6, 108 - s * 2.5, s * 1.2, s * 2.5, 6); g.fill();
        });
      } else { // 時計
        g.fillStyle = '#fff8ea'; ell(g, 75, 65, 40, 40); g.fill();
        g.strokeStyle = '#2e2e33'; g.lineWidth = 4; g.beginPath(); g.moveTo(75, 65); g.lineTo(75, 36); g.stroke(); g.lineWidth = 5.5; g.beginPath(); g.moveTo(75, 65); g.lineTo(84, 49); g.stroke();  // 1時
        g.fillStyle = '#2e2e33'; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; ell(g, 75 + Math.cos(a) * 32, 65 + Math.sin(a) * 32, 2, 2); g.fill(); }
      }
    });
  };

  S.childDrawing = function () {
    return make(190, 170, (g) => {
      g.fillStyle = '#fffdf5'; g.save(); g.translate(95, 85); g.rotate(-0.05); g.fillRect(-82, -74, 164, 148); g.restore();
      g.fillStyle = '#ff7b7b'; ell(g, 95, 14, 8, 6); g.fill();
      g.strokeStyle = '#e8323c'; g.lineWidth = 5; g.fillStyle = '#e8323c';
      g.beginPath(); g.moveTo(80, 60); g.lineTo(95, 30); g.lineTo(112, 60); g.fill();
      g.strokeStyle = '#ffcc99'; g.fillStyle = '#ffcc99'; ell(g, 96, 72, 15, 13); g.fill();
      g.fillStyle = '#fff'; ell(g, 96, 86, 16, 10); g.fill();
      g.fillStyle = '#e8323c'; ell(g, 96, 118, 24, 22); g.fill();
      g.strokeStyle = '#333'; g.lineWidth = 2.5; g.beginPath(); g.arc(90, 70, 2, 0, TAU); g.arc(103, 70, 2, 0, TAU); g.stroke();
      label(g, 'サンタさんへ', 95, 152, 22, '#2f63c4', '#fffdf5', 0.2);
      g.fillStyle = '#f2c54d'; star(g, 36, 40, 12, 5); star(g, 156, 52, 10, 4);
    });
  };

  S.toyBox = function () {
    return make(260, 190, (g) => {
      // はみ出したおもちゃ
      g.fillStyle = '#e8c56a'; ell(g, 70, 40, 24, 24); g.fill();
      g.fillStyle = '#e43c45'; g.save(); g.translate(176, 34); g.rotate(0.3); g.fillRect(-10, -34, 20, 58); g.fillStyle = '#ffd54a'; ell(g, 0, -36, 12, 12); g.fill(); g.restore();
      g.fillStyle = '#3b74d6'; g.fillRect(112, 18, 36, 36); g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.fillText('A', 130, 46);
      g.fillStyle = lin(g, 0, 50, 0, 186, [[0, '#d88a4a'], [1, '#a85d2a']]); rr(g, 14, 54, 232, 128, 12); g.fill();
      g.fillStyle = '#7a3f1a'; rr(g, 6, 46, 248, 24, 10); g.fill();
      label(g, 'おもちゃ', 130, 128, 36, '#fff3dc', '#6b3714', 0.2);
      g.fillStyle = '#f2c54d'; star(g, 40, 150, 12, 5); star(g, 220, 150, 12, 5);
    });
  };

  S.teddy = function () {
    return make(260, 300, (g) => {
      const b = '#a8743f', bl = '#d6a56d';
      g.fillStyle = b; ell(g, 66, 260, 40, 32); g.fill(); ell(g, 194, 260, 40, 32); g.fill();
      g.fillStyle = bl; ell(g, 60, 270, 22, 18); g.fill(); ell(g, 200, 270, 22, 18); g.fill();
      g.fillStyle = b; ell(g, 130, 200, 84, 84); g.fill();
      g.fillStyle = bl; ell(g, 130, 214, 52, 56); g.fill();
      g.fillStyle = b; ell(g, 44, 180, 28, 42, -0.4); g.fill(); ell(g, 216, 180, 28, 42, 0.4); g.fill();
      g.fillStyle = b; ell(g, 72, 52, 30, 30); g.fill(); ell(g, 188, 52, 30, 30); g.fill();
      g.fillStyle = bl; ell(g, 72, 52, 16, 16); g.fill(); ell(g, 188, 52, 16, 16); g.fill();
      g.fillStyle = b; ell(g, 130, 96, 70, 62); g.fill();
      g.fillStyle = bl; ell(g, 130, 118, 32, 24); g.fill();
      g.fillStyle = '#2b1a12'; ell(g, 104, 88, 7, 8); g.fill(); ell(g, 156, 88, 7, 8); g.fill(); ell(g, 130, 108, 10, 7); g.fill();
      g.strokeStyle = '#2b1a12'; g.lineWidth = 3; g.beginPath(); g.moveTo(130, 114); g.lineTo(130, 124); g.arc(122, 124, 8, 0, Math.PI * 0.8); g.moveTo(130, 124); g.arc(138, 124, 8, Math.PI, Math.PI * 0.2, true); g.stroke();
      g.fillStyle = '#d8323c'; g.beginPath(); g.moveTo(130, 150); g.lineTo(96, 134); g.lineTo(96, 168); g.closePath(); g.moveTo(130, 150); g.lineTo(164, 134); g.lineTo(164, 168); g.closePath(); g.fill();
      g.fillStyle = '#a8202a'; ell(g, 130, 150, 9, 9); g.fill();
    });
  };

  S.bookshelf = function () {
    return make(220, 300, (g) => {
      g.fillStyle = '#8a5a34'; rr(g, 10, 10, 200, 284, 6); g.fill();
      g.fillStyle = '#5e3a1e'; for (let i = 0; i < 4; i++) g.fillRect(22, 22 + i * 68, 176, 56);
      const r = rng(9), cols = ['#d8323c', '#3b74d6', '#f2c54d', '#3a8a57', '#e86fb0', '#8f6bd1', '#f08a3c'];
      for (let s = 0; s < 4; s++) { let x = 24; while (x < 190) { const w = 10 + r() * 14, h = 34 + r() * 20; if (x + w > 196) break; g.fillStyle = cols[(r() * cols.length) | 0]; g.fillRect(x, 78 + s * 68 - h, w, h); x += w + 2; } }
      g.fillStyle = '#8a5a34'; for (let i = 0; i < 5; i++) g.fillRect(16, 76 + i * 68 - 68, 188, 8);
    });
  };

  S.lamp = function () {
    return make(130, 360, (g) => {
      g.fillStyle = '#3d2c22'; ell(g, 65, 346, 40, 9); g.fill(); g.fillRect(61, 110, 8, 236);
      g.fillStyle = lin(g, 0, 20, 0, 120, [[0, '#f7e1a8'], [1, '#e2b964']]);
      g.beginPath(); g.moveTo(34, 20); g.lineTo(96, 20); g.lineTo(118, 118); g.lineTo(12, 118); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(36, 30, 14, 80);
    });
  };

  S.plant = function () {
    // 葉っぱが端で切れないよう、キャンバスを広めにとる
    return make(340, 300, (g) => {
      const cx = 170, cy = 212;
      const r = rng(4);
      for (let i = 0; i < 9; i++) {
        const a = (i - 4) * 0.28; g.fillStyle = i % 2 ? '#2f7f4b' : '#3f9a5c';
        g.save(); g.translate(cx, cy); g.rotate(a); ell(g, 0, -70 - r() * 20, 16, 64); g.fill();
        g.strokeStyle = 'rgba(20,60,30,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -18); g.lineTo(0, -118); g.stroke();
        g.restore();
      }
      g.fillStyle = '#d8323c'; for (let i = 0; i < 6; i++) { ell(g, cx - 50 + r() * 100, 70 + r() * 100, 6, 6); g.fill(); }
      g.fillStyle = '#c56a3e'; g.beginPath(); g.moveTo(cx - 45, cy); g.lineTo(cx + 45, cy); g.lineTo(cx + 33, cy + 72); g.lineTo(cx - 33, cy + 72); g.closePath(); g.fill();
      g.fillStyle = '#a85030'; g.fillRect(cx - 49, cy - 4, 98, 14);
    });
  };

  // back：ドアの裏側（名札・リースなし、ドアノブは反対側）
  S.door = function (kind = 'wood', back = false) {
    return make(180, 380, (g) => {
      const c = kind === 'front' ? '#2f6b45' : kind === 'kids' ? '#f3e2c4' : '#b9895a';
      const cd = kind === 'front' ? '#1f4a30' : kind === 'kids' ? '#d6bf98' : '#8d6238';
      g.fillStyle = c; rr(g, 8, 8, 164, 364, 6); g.fill();
      g.strokeStyle = cd; g.lineWidth = 6; rr(g, 30, 34, 120, 120, 6); g.stroke(); rr(g, 30, 186, 120, 160, 6); g.stroke();
      const kx = back ? 34 : 146;
      g.fillStyle = '#e9c45a'; ell(g, kx, 196, 10, 10); g.fill(); g.fillStyle = '#b08c2a'; ell(g, kx + 2, 198, 4, 4); g.fill();
      if (back) return;
      if (kind === 'front') { // リース
        g.strokeStyle = '#2e7d3f'; g.lineWidth = 16; g.beginPath(); g.arc(90, 96, 36, 0, TAU); g.stroke();
        g.fillStyle = '#d8323c'; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ell(g, 90 + Math.cos(a) * 36, 96 + Math.sin(a) * 36, 5, 5); g.fill(); }
        g.beginPath(); g.moveTo(90, 132); g.lineTo(72, 150); g.lineTo(82, 152); g.lineTo(90, 136); g.lineTo(98, 152); g.lineTo(108, 150); g.closePath(); g.fill();
      }
      if (kind === 'kids') {
        g.fillStyle = '#ffd54a'; star(g, 90, 78, 32, 14);
        // 名札プレート
        g.fillStyle = '#fffaf0'; rr(g, 22, 116, 136, 50, 14); g.fill();
        g.strokeStyle = '#c9a26a'; g.lineWidth = 4; rr(g, 22, 116, 136, 50, 14); g.stroke();
        label(g, 'こども', 90, 142, 34, '#5a3a1e', '#fffaf0', 0.12);
      }
    });
  };

  S.snowman = function () {
    return make(220, 290, (g) => {
      g.fillStyle = rad(g, 96, 200, 10, 80, [[0, '#ffffff'], [1, '#d5e2f2']]); ell(g, 110, 212, 74, 66); g.fill();
      g.fillStyle = rad(g, 100, 110, 6, 56, [[0, '#ffffff'], [1, '#d5e2f2']]); ell(g, 110, 120, 52, 48); g.fill();
      g.strokeStyle = '#6b4226'; g.lineWidth = 6; g.beginPath(); g.moveTo(60, 190); g.lineTo(18, 160); g.moveTo(160, 190); g.lineTo(204, 158); g.stroke();
      g.fillStyle = '#2b2b2b'; ell(g, 94, 108, 5, 5); g.fill(); ell(g, 126, 108, 5, 5); g.fill();
      [180, 208, 236].forEach(y => { ell(g, 110, y, 5, 5); g.fill(); });
      g.fillStyle = '#f08a3c'; g.beginPath(); g.moveTo(108, 118); g.lineTo(146, 126); g.lineTo(108, 128); g.fill();
      g.fillStyle = '#d8323c'; rr(g, 64, 146, 92, 16, 8); g.fill(); g.fillRect(124, 150, 16, 44);
      g.fillStyle = '#2b2b2b'; g.fillRect(78, 54, 64, 12); g.fillRect(88, 14, 44, 44);
      g.fillStyle = '#d8323c'; g.fillRect(88, 44, 44, 8);
    });
  };

  S.pine = function (snowy = true) {
    return make(240, 400, (g) => {
      g.fillStyle = '#4a2f1c'; g.fillRect(110, 330, 20, 64);
      for (let i = 0; i < 4; i++) {
        const t = 40 + i * 72, b = t + 120, hw = 50 + i * 26;
        g.fillStyle = i % 2 ? '#1d4a37' : '#235842';
        g.beginPath(); g.moveTo(120, t); g.lineTo(120 + hw, b); g.lineTo(120 - hw, b); g.closePath(); g.fill();
        if (snowy) { g.fillStyle = '#eef5ff'; g.beginPath(); g.moveTo(120, t); g.lineTo(120 + hw * 0.5, t + 60); g.quadraticCurveTo(120, t + 46, 120 - hw * 0.5, t + 60); g.closePath(); g.fill(); g.beginPath(); g.moveTo(120 - hw, b); g.quadraticCurveTo(120, b - 16, 120 + hw, b); g.lineTo(120 + hw - 4, b + 4); g.quadraticCurveTo(120, b - 6, 120 - hw + 4, b + 4); g.fill(); }
      }
    });
  };

  S.fence = function () {
    return make(420, 140, (g) => {
      g.fillStyle = '#8a6a4a'; g.fillRect(0, 50, 420, 14); g.fillRect(0, 96, 420, 14);
      for (let x = 10; x < 410; x += 40) { g.fillStyle = '#a5825d'; g.beginPath(); g.moveTo(x, 132); g.lineTo(x, 30); g.lineTo(x + 13, 16); g.lineTo(x + 26, 30); g.lineTo(x + 26, 132); g.fill(); g.fillStyle = '#f3f8ff'; g.beginPath(); g.moveTo(x - 2, 30); g.lineTo(x + 13, 14); g.lineTo(x + 28, 30); g.quadraticCurveTo(x + 13, 26, x - 2, 30); g.fill(); }
      g.fillStyle = '#f3f8ff'; g.fillRect(0, 46, 420, 6); g.fillRect(0, 92, 420, 6);
    }, 4);
  };

  S.doghouse = function () {
    return make(280, 250, (g) => {
      g.fillStyle = '#b5453c'; g.fillRect(40, 100, 200, 140);
      g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 2; for (let y = 110; y < 240; y += 20) { g.beginPath(); g.moveTo(40, y); g.lineTo(240, y); g.stroke(); }
      g.fillStyle = '#1b1210'; g.beginPath(); g.moveTo(98, 240); g.lineTo(98, 170); g.arc(140, 170, 42, Math.PI, 0); g.lineTo(182, 240); g.fill();
      g.fillStyle = '#5a3a2a'; g.beginPath(); g.moveTo(14, 112); g.lineTo(140, 20); g.lineTo(266, 112); g.lineTo(250, 120); g.lineTo(140, 40); g.lineTo(30, 120); g.closePath(); g.fill();
      g.fillStyle = '#f3f8ff'; g.beginPath(); g.moveTo(12, 108); g.lineTo(140, 14); g.lineTo(268, 108); g.quadraticCurveTo(200, 70, 140, 34); g.quadraticCurveTo(80, 70, 12, 108); g.fill();
      g.fillStyle = '#f5e6c8'; rr(g, 100, 78, 80, 26, 4); g.fill(); g.fillStyle = '#5a3a2a'; g.font = 'bold 18px "Zen Maru Gothic",sans-serif'; g.textAlign = 'center'; g.fillText('ポチ', 140, 97);
    });
  };

  S.mailbox = function () {
    return make(120, 220, (g) => {
      g.fillStyle = '#5a3a2a'; g.fillRect(52, 90, 16, 124);
      g.fillStyle = '#c8323c'; rr(g, 18, 40, 84, 60, 26); g.fill(); g.fillRect(18, 70, 84, 30);
      g.fillStyle = '#f3f8ff'; rr(g, 16, 34, 88, 16, 8); g.fill();
      g.fillStyle = '#f2c54d'; g.fillRect(96, 52, 6, 30);
    });
  };

  S.bush = function (seed = 1) {
    return make(260, 120, (g) => {
      const r = rng(seed);
      for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? '#e9f1fb' : '#ffffff'; ell(g, 30 + i * 32 + r() * 10, 90 - r() * 30, 34 + r() * 14, 30 + r() * 10); g.fill(); }
      g.fillStyle = '#d9e6f5'; g.fillRect(0, 106, 260, 14);
    }, 0);
  };

  S.moon = function () {
    return make(300, 300, (g) => {
      g.fillStyle = rad(g, 150, 150, 40, 148, [[0, 'rgba(255,246,200,.85)'], [0.45, 'rgba(255,240,190,.25)'], [1, 'rgba(255,240,190,0)']]); g.fillRect(0, 0, 300, 300);
      g.fillStyle = '#fff6d2'; ell(g, 150, 150, 58, 58); g.fill();
      g.fillStyle = '#efe0aa'; ell(g, 132, 136, 12, 10); g.fill(); ell(g, 166, 170, 9, 8); g.fill(); ell(g, 170, 128, 6, 6); g.fill();
    }, 0);
  };

  S.hills = function (c1, c2, seed) {
    return make(1024, 220, (g) => {
      const r = rng(seed);
      g.fillStyle = c1; g.beginPath(); g.moveTo(0, 220);
      for (let x = 0; x <= 1024; x += 64) g.lineTo(x, 80 + Math.sin(x * 0.006 + seed) * 40 + r() * 20);
      g.lineTo(1024, 220); g.fill();
      g.fillStyle = c2; g.beginPath(); g.moveTo(0, 220);
      for (let x = 0; x <= 1024; x += 48) g.lineTo(x, 150 + Math.sin(x * 0.009 + seed * 2) * 26);
      g.lineTo(1024, 220); g.fill();
    }, 0);
  };

  S.houseWindow = function () {
    return make(200, 220, (g) => {
      g.fillStyle = '#f4efe6'; rr(g, 8, 8, 184, 204, 6); g.fill();
      g.fillStyle = rad(g, 100, 110, 10, 110, [[0, '#ffe7a3'], [1, '#f2a94b']]); g.fillRect(24, 24, 152, 168);
      g.fillStyle = 'rgba(120,60,20,.35)'; g.fillRect(24, 140, 152, 52);
      g.fillStyle = '#2d6a3e'; g.beginPath(); g.moveTo(140, 70); g.lineTo(166, 140); g.lineTo(114, 140); g.fill();
      g.fillStyle = '#f4efe6'; g.fillRect(94, 24, 12, 168); g.fillRect(24, 100, 152, 10);
      g.fillStyle = '#fbfdff'; rr(g, 0, 196, 200, 20, 6); g.fill();
    });
  };

  S.stockingNote = null;

  S.nightLight = function () {
    return make(110, 110, (g) => {
      g.fillStyle = rad(g, 55, 55, 6, 54, [[0, 'rgba(255,230,140,.95)'], [1, 'rgba(255,220,120,0)']]); g.fillRect(0, 0, 110, 110);
      g.fillStyle = '#ffe27a'; star(g, 55, 55, 24, 11);
    }, 0);
  };

  S.photoTable = function () {
    return make(240, 220, (g) => {
      g.fillStyle = '#6b4a2a'; g.fillRect(30, 120, 10, 94); g.fillRect(200, 120, 10, 94);
      g.fillStyle = '#8a5f38'; rr(g, 14, 108, 212, 20, 6); g.fill();
      g.fillStyle = '#f1e1b4'; g.beginPath(); g.moveTo(68, 30); g.lineTo(112, 30); g.lineTo(124, 76); g.lineTo(56, 76); g.closePath(); g.fill();
      g.fillStyle = '#3d2c22'; g.fillRect(86, 76, 8, 26); ell(g, 90, 104, 22, 6); g.fill();
      g.fillStyle = '#c94b4b'; rr(g, 140, 64, 54, 44, 4); g.fill(); g.fillStyle = '#f7ead2'; g.fillRect(146, 70, 42, 32);
      g.fillStyle = '#5b7bb5'; ell(g, 160, 92, 6, 8); g.fill(); g.fillStyle = '#d0607a'; ell(g, 175, 92, 6, 8); g.fill();
    });
  };

  // げた箱：M!LK の5人のテーマカラーのスリッパ
  //  ピーチヒップピンク / きらめきイエロー / サファイアブルー / クリスタルホワイト / ハッピーレッド
  const SLIPPERS = [
    { main: '#ffa8b8', dark: '#e57f95', trim: '#ffe1e7' },                 // ピーチヒップピンク
    { main: '#ffd83a', dark: '#e0b20f', trim: '#fff4b8', sparkle: true },  // きらめきイエロー
    { main: '#1f5fc4', dark: '#153f86', trim: '#7fb0ff' },                 // サファイアブルー
    { main: '#f7faff', dark: '#c9d6ea', trim: '#ffffff', sparkle: true, outline: '#9fb6d8' }, // クリスタルホワイト
    { main: '#e8303c', dark: '#a81b25', trim: '#ffb0b5' }                  // ハッピーレッド
  ];
  S.shoeRack = function () {
    return make(270, 200, (g) => {
      // 棚
      g.fillStyle = lin(g, 0, 20, 0, 196, [[0, '#9a6a40'], [1, '#7a5030']]); rr(g, 8, 20, 254, 172, 8); g.fill();
      g.fillStyle = '#5e3c22'; rr(g, 18, 30, 234, 70, 4); g.fill(); rr(g, 18, 110, 234, 72, 4); g.fill();
      g.fillStyle = '#a87648'; g.fillRect(14, 98, 242, 10); g.fillRect(14, 180, 242, 8);
      // スリッパ（横から見た形・1足＝2枚少しずらす）
      const slipper = (x, y, c, back) => {
        const m = back ? c.dark : c.main;
        g.fillStyle = back ? 'rgba(0,0,0,.25)' : c.dark; rr(g, x, y - 7, 68, 8, 4); g.fill();          // 底
        g.fillStyle = m;
        g.beginPath(); g.moveTo(x + 20, y - 6); g.quadraticCurveTo(x + 30, y - 34, x + 52, y - 30);
        g.quadraticCurveTo(x + 70, y - 26, x + 68, y - 6); g.closePath(); g.fill();                    // 甲
        if (c.outline && !back) { g.strokeStyle = c.outline; g.lineWidth = 2.5; g.stroke(); }
        g.strokeStyle = c.trim; g.lineWidth = 5; g.beginPath(); g.moveTo(x + 22, y - 8); g.quadraticCurveTo(x + 30, y - 30, x + 48, y - 29); g.stroke(); // ふわふわの縁
        if (!back) { g.fillStyle = 'rgba(255,255,255,.45)'; ell(g, x + 50, y - 22, 7, 3, -0.2); g.fill(); }
        if (c.sparkle && !back) { g.fillStyle = '#ffffff'; star(g, x + 40, y - 18, 5, 2, 4); star(g, x + 58, y - 14, 3.5, 1.4, 4); }
      };
      const pair = (x, y, c) => { slipper(x + 6, y - 3, c, true); slipper(x, y, c, false); };
      pair(22, 96, SLIPPERS[0]); pair(100, 96, SLIPPERS[1]); pair(178, 96, SLIPPERS[2]);
      pair(56, 178, SLIPPERS[3]); pair(144, 178, SLIPPERS[4]);
    });
  };

  // ---- 壁・床テクスチャ（タイル） ----
  S.wallpaper = function (kind) {
    return make(256, 256, (g, w, h) => {
      if (kind === 'living') {
        g.fillStyle = '#2f4d3e'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#365747'; g.fillRect(0, 0, 64, h); g.fillRect(128, 0, 64, h);
        g.fillStyle = 'rgba(232,197,106,.35)';
        for (let y = 32; y < h; y += 64) for (let x = 32; x < w; x += 64) { g.save(); g.translate(x + ((y / 64) % 2 ? 0 : 0), y); g.rotate(Math.PI / 4); g.fillRect(-6, -6, 12, 12); g.restore(); }
      } else if (kind === 'hall') {
        g.fillStyle = '#e6d8bd'; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(150,120,80,.12)'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 6, h);
        g.fillStyle = 'rgba(180,110,90,.18)'; for (let y = 16; y < h; y += 64) for (let x = 16; x < w; x += 64) { ell(g, x, y, 5, 5); g.fill(); }
      } else if (kind === 'wainscot') {
        g.fillStyle = '#7b5636'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#5c3d23'; g.lineWidth = 8; rr(g, 20, 30, w - 40, h - 60, 6); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(28, 38, w - 56, 20);
      } else if (kind === 'kids') {
        g.fillStyle = '#bcd6ee'; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,.55)';
        ell(g, 70, 60, 34, 16); g.fill(); ell(g, 96, 52, 26, 18); g.fill(); ell(g, 196, 180, 30, 14); g.fill(); ell(g, 218, 172, 22, 15); g.fill();
        g.fillStyle = 'rgba(255,226,122,.85)'; star(g, 180, 50, 10, 4.5); star(g, 40, 170, 8, 3.5); star(g, 128, 128, 6, 3); star(g, 226, 236, 7, 3);
      } else if (kind === 'siding') {
        g.fillStyle = '#8fa5c4'; g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, y, w, 4); g.fillStyle = 'rgba(20,30,60,.25)'; g.fillRect(0, y + 28, w, 4); }
      }
      grain(g, w, h, 0.06);
    }, 0);
  };
  S.floor = function (kind) {
    return make(256, 256, (g, w, h) => {
      const r = rng(kind.length * 13);
      if (kind === 'snow') {
        g.fillStyle = '#e9f0fa'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 160; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.8)' : 'rgba(170,190,225,.25)'; ell(g, r() * w, r() * h, 2 + r() * 9, 1 + r() * 4); g.fill(); }
      } else if (kind === 'carpet') {
        g.fillStyle = '#d9c4a5'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.12)' : 'rgba(90,60,30,.08)'; g.fillRect(r() * w, r() * h, 2, 2); }
      } else {
        const base = kind === 'darkwood' ? ['#6b4429', '#5c3a22', '#76492c'] : ['#a26c41', '#946039', '#b07848'];
        for (let y = 0; y < h; y += 32) {
          let x = -(r() * 200);
          while (x < w) { const L = 120 + r() * 140; g.fillStyle = base[(r() * 3) | 0]; g.fillRect(x, y, L, 32); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, y, 2, 32); x += L; }
          g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, y + 30, w, 2);
          g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, y + 2, w, 3);
        }
      }
      grain(g, w, h, 0.08);
    }, 0);
  };
  // 床のひび（きしむ場所）：はっきり見えるように
  S.floorCrack = function () {
    return make(256, 200, (g, w, h) => {
      g.fillStyle = rad(g, 128, 100, 10, 120, [[0, 'rgba(255,190,90,.6)'], [0.6, 'rgba(255,170,70,.28)'], [1, 'rgba(255,170,70,0)']]);
      g.fillRect(0, 0, w, h);
      const crack = (pts, wid) => {
        g.lineWidth = wid + 5; g.strokeStyle = 'rgba(255,240,210,.7)'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
        g.lineWidth = wid; g.strokeStyle = '#2b1a12'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
      };
      crack([[30, 110], [62, 96], [88, 108], [118, 88], [146, 102], [178, 84], [206, 98], [232, 86]], 7);
      crack([[118, 88], [112, 60], [126, 40]], 3.5);
      crack([[146, 102], [154, 132], [140, 158]], 3.5);
      crack([[62, 96], [52, 72]], 2.5);
      crack([[206, 98], [214, 126], [230, 140]], 2.5);
      crack([[88, 108], [94, 136]], 2.5);
    }, 0);
  };

  S.creakPlank = function () {
    return make(256, 128, (g, w, h) => {
      g.fillStyle = '#8a5a35'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y + 30, w, 2); }
      g.strokeStyle = 'rgba(30,15,5,.75)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(40, 40); g.lineTo(70, 52); g.lineTo(90, 46); g.lineTo(130, 62); g.moveTo(150, 90); g.lineTo(190, 80); g.lineTo(210, 96); g.stroke();
      g.fillStyle = 'rgba(255,210,120,.18)'; g.fillRect(0, 0, w, h);
      grain(g, w, h, 0.1);
    }, 0);
  };
  S.runner = function () {
    return make(256, 128, (g, w, h) => {
      g.fillStyle = '#8f2f35'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#e1b65a'; g.fillRect(0, 10, w, 6); g.fillRect(0, h - 16, w, 6);
      g.fillStyle = 'rgba(225,182,90,.45)'; for (let x = 16; x < w; x += 64) { g.save(); g.translate(x + 16, h / 2); g.rotate(Math.PI / 4); g.fillRect(-12, -12, 24, 24); g.restore(); }
      grain(g, w, h, 0.1);
    }, 0);
  };
  S.rug = function () {
    return make(512, 256, (g, w, h) => {
      g.fillStyle = '#7d2f3d'; ell(g, w / 2, h / 2, w / 2 - 6, h / 2 - 6); g.fill();
      g.strokeStyle = '#e1b65a'; g.lineWidth = 8; ell(g, w / 2, h / 2, w / 2 - 30, h / 2 - 26); g.stroke();
      g.strokeStyle = '#2f4d3e'; g.lineWidth = 14; ell(g, w / 2, h / 2, w / 2 - 70, h / 2 - 56); g.stroke();
      g.fillStyle = '#e1b65a'; star(g, w / 2, h / 2, 36, 15);
    }, 0);
  };
  S.blob = function () {
    return make(128, 128, (g) => { g.fillStyle = rad(g, 64, 64, 0, 62, [[0, 'rgba(0,0,10,.55)'], [1, 'rgba(0,0,10,0)']]); g.fillRect(0, 0, 128, 128); }, 0);
  };
  S.dot = function () {
    return make(64, 64, (g) => { g.fillStyle = rad(g, 32, 32, 0, 30, [[0, 'rgba(255,255,255,1)'], [0.5, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']]); g.fillRect(0, 0, 64, 64); }, 0);
  };
  S.glow = function (col = '255,210,120') {
    return make(128, 128, (g) => { g.fillStyle = rad(g, 64, 64, 0, 62, [[0, `rgba(${col},.9)`], [0.35, `rgba(${col},.35)`], [1, `rgba(${col},0)`]]); g.fillRect(0, 0, 128, 128); }, 0);
  };
  S.sky = function () {
    return make(512, 512, (g, w, h) => {
      g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#060b22'], [0.55, '#16224e'], [1, '#3a4a86']]); g.fillRect(0, 0, w, h);
      const r = rng(77);
      for (let i = 0; i < 260; i++) { const s = r() * 1.4 + 0.3; g.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.6})`; ell(g, r() * w, r() * h * 0.75, s, s); g.fill(); }
    }, 0);
  };
  S.dark = function () {
    return make(128, 256, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#0a0b14'], [0.7, '#1a1620'], [1, '#2a2028']]); g.fillRect(0, 0, w, h); }, 0);
  };
  S.warm = function () {
    return make(128, 256, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#4a2a18'], [1, '#c27a3c']]); g.fillRect(0, 0, w, h); }, 0);
  };

  window.Sprites = S;
})();
