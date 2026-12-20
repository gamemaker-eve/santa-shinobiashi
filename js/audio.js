/* =========================================================
   SFX / BGM — すべて WebAudio で合成（音声ファイル不要）
   最後のささやき声だけ audio/merry-christmas.mp3 を使う（なければ字幕のみ）
   ========================================================= */
(function () {
  let ctx = null, master = null, sfxBus = null, bgmBus = null, muted = false, nbuf = null, scareBuf = null, scareLoading = false;
  let amb = null, creakOsc = null, creakGain = null;
  const BGM_VOL = 0.16;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.85; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    bgmBus = ctx.createGain(); bgmBus.gain.value = BGM_VOL;
    // オルゴールっぽい響き（簡易ディレイ）
    const dl = ctx.createDelay(1); dl.delayTime.value = 0.23; const fb = ctx.createGain(); fb.gain.value = 0.28; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    bgmBus.connect(master); bgmBus.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(master);
    nbuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const ok = () => ctx && master;
  const now = () => ctx.currentTime;

  function tone(f, dur, { type = 'sine', vol = 0.2, when = 0, to = null, attack = 0.005, bus = null, at = null } = {}) {
    if (!ok()) return;
    const t = at != null ? at : now() + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus || sfxBus); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, { vol = 0.2, type = 'lowpass', f = 800, q = 1, when = 0, attack = 0.003, f2 = null } = {}) {
    if (!ok()) return;
    const t = now() + when, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = nbuf; fl.type = type; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur); fl.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(sfxBus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function bell(f, when = 0, vol = 0.12, dur = 1.2) {
    tone(f, dur, { vol, when }); tone(f * 2.01, dur * 0.6, { vol: vol * 0.4, when }); tone(f * 3.02, dur * 0.3, { vol: vol * 0.2, when });
  }
  // オルゴールの1音
  function mbox(midi, t, vol) {
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    tone(f, 1.6, { vol, at: t, bus: bgmBus, attack: 0.004 });
    tone(f * 2, 0.7, { vol: vol * 0.35, at: t, bus: bgmBus, attack: 0.003 });
    tone(f * 4.2, 0.18, { vol: vol * 0.12, at: t, bus: bgmBus, attack: 0.002 });
  }

  /* ---- BGM：ジングルベル（スロー・オルゴール） パブリックドメイン ---- */
  const E = 76, G = 79, C = 72, D = 74, F = 77;
  const A1 = [[E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, .5], [E, 4]];
  const MEL = [...A1, [F, 1], [F, 1], [F, 1.5], [F, .5], [F, 1], [E, 1], [E, 1], [E, .5], [E, .5], [E, 1], [D, 1], [D, 1], [E, 1], [D, 2], [G, 2],
    ...A1, [F, 1], [F, 1], [F, 1], [F, 1], [F, 1], [E, 1], [E, 1], [E, .5], [E, .5], [G, 1], [G, 1], [F, 1], [D, 1], [C, 4], [null, 2]];
  const BASS = [48, 48, 48, 48, 53, 48, 50, 43, 48, 48, 48, 48, 53, 48, 43, 48]; // 1小節ごと
  let bgm = null;
  function startBgm() {
    if (!ok() || bgm) return;
    const beat = 60 / 64;
    bgm = { i: 0, t: now() + 0.4, beatPos: 0, timer: null };
    bgm.timer = setInterval(() => {
      while (bgm.t < now() + 0.6) {
        const [m, len] = MEL[bgm.i];
        if (m) mbox(m, bgm.t, 0.09);
        const bp = bgm.beatPos;
        if (Math.abs(bp % 2) < 0.01 && bp < 64) { const b = BASS[Math.floor(bp / 4) % 16]; mbox(b - 12, bgm.t, 0.05); if (bp % 4 === 2) mbox(b - 5, bgm.t, 0.03); }
        bgm.t += len * beat; bgm.beatPos += len;
        bgm.i = (bgm.i + 1) % MEL.length;
        if (bgm.i === 0) bgm.beatPos = 0;
      }
    }, 120);
  }
  function duck(level, time = 0.4) { if (ok()) bgmBus.gain.setTargetAtTime(BGM_VOL * level, now(), time / 3); }

  /* ---- ささやき声（ファイル） ---- */
  let whisperEl = null, whisperOk = null, whisperBuf = null, whisperFetching = false;
  // 公開ページ（https）では、声を効果音と同じ仕組みで読みこんでおく。
  // iPhone は、タップしていない瞬間にふつうの音声ファイルを鳴らせないことがあるため
  function loadWhisperBuf() {
    if (whisperBuf || whisperFetching || !ctx || !/^https?:/.test(location.protocol) || !window.fetch) return;
    whisperFetching = true;
    fetch('audio/merry-christmas.mp3').then(r => r.ok ? r.arrayBuffer() : Promise.reject())
      .then(ab => new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); }))
      .then(b => { whisperBuf = b; }).catch(() => {}).finally(() => { whisperFetching = false; });
  }
  function prepWhisper() {
    loadWhisperBuf();
    if (whisperEl) return;
    whisperEl = new Audio('audio/merry-christmas.mp3');
    whisperEl.preload = 'auto'; whisperEl.volume = 1;
    whisperEl.addEventListener('canplaythrough', () => { whisperOk = true; }, { once: true });
    whisperEl.addEventListener('error', () => { whisperOk = false; }, { once: true });
    try { whisperEl.load(); } catch (e) { whisperOk = false; }
  }

  const A = {
    init() { init(); startBgm(); prepWhisper(); },
    get muted() { return muted; },
    toggleMute() { muted = !muted; if (master) master.gain.setTargetAtTime(muted ? 0 : 0.85, now(), 0.05); if (whisperEl) whisperEl.muted = muted; return muted; },
    duck,
    // 全部の音をすぐに消す／戻す（暗転のとき）
    hush(on) { if (master) { master.gain.cancelScheduledValues(now()); master.gain.setValueAtTime(on || muted ? 0 : 0.85, now()); } },
    step(soft) { noise(soft ? 0.05 : 0.07, { vol: soft ? 0.018 : 0.05, f: 500 + Math.random() * 200 }); },
    creak(soft) {
      if (!ok()) return; const t = now(), o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(180, t); o.frequency.linearRampToValueAtTime(soft ? 230 : 320, t + 0.5);
      l.frequency.value = 28; lg.gain.value = 40; l.connect(lg); lg.connect(o.frequency);
      f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 6; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(soft ? 0.05 : 0.25, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + (soft ? 0.35 : 0.6));
      o.connect(f); f.connect(g); g.connect(sfxBus); o.start(t); l.start(t); o.stop(t + 0.7); l.stop(t + 0.7);
    },
    squeak(kind) {
      if (kind === 'duck') { tone(1300, 0.12, { type: 'square', vol: 0.14, to: 1900 }); tone(1700, 0.18, { type: 'square', vol: 0.12, to: 1100, when: 0.12 }); }
      else if (kind === 'car') { noise(0.35, { vol: 0.2, type: 'bandpass', f: 3000, q: 4 }); tone(240, 0.3, { type: 'square', vol: 0.06 }); }
      else { [0, 0.07, 0.15].forEach(w => { tone(700 + Math.random() * 400, 0.06, { type: 'triangle', vol: 0.15, when: w }); noise(0.05, { vol: 0.15, f: 2500, type: 'bandpass', when: w }); }); }
    },
    jingleBell() { [2637, 3136, 2637, 3520].forEach((f, i) => bell(f, i * 0.06, 0.05, 0.5)); noise(0.3, { vol: 0.05, type: 'highpass', f: 7000 }); },
    sneezeWind() { noise(0.25, { vol: 0.05, type: 'bandpass', f: 1200, q: 1.2, attack: 0.1 }); },
    sneeze() { noise(0.22, { vol: 0.12, type: 'bandpass', f: 900, f2: 1800, q: 1, attack: 0.08 }); noise(0.5, { vol: 0.7, type: 'bandpass', f: 2600, f2: 700, q: 0.8, when: 0.28, attack: 0.01 }); tone(220, 0.35, { type: 'sawtooth', vol: 0.15, to: 120, when: 0.28 }); },
    stifle() { noise(0.18, { vol: 0.04, type: 'bandpass', f: 1500, q: 2 }); tone(300, 0.12, { vol: 0.03, when: 0.05 }); },
    // ドアに寄っていくときの、低くてふるえる音
    drone() { tone(55, 2.3, { type: 'sawtooth', vol: 0.12, to: 62, attack: 0.8 }); tone(58.3, 2.3, { type: 'sawtooth', vol: 0.1, to: 66, attack: 0.8 }); tone(880, 2.0, { type: 'sine', vol: 0.025, to: 1250, attack: 1.2 }); noise(2.2, { vol: 0.08, f: 260, attack: 1.0 }); },
    // こわい写真が出た瞬間の叫び声。待ち時間なしで鳴らせるよう、先に音のデータを用意しておく
    prepScare() {
      if (scareBuf || scareLoading || !ok() || !window.SCARE_WAV_B64) return;
      scareLoading = true;
      try {
        const bin = atob(window.SCARE_WAV_B64), u8 = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
        const done = b => { scareBuf = b; scareLoading = false; }, fail = () => { scareLoading = false; };
        const p = ctx.decodeAudioData(u8.buffer, done, fail);
        if (p && p.catch) p.catch(fail);
      } catch (e) { scareLoading = false; }
    },
    scareDur() { return scareBuf ? scareBuf.duration : 2.4; },
    scream() {
      if (muted || !ok()) return;
      if (scareBuf) {
        const s = ctx.createBufferSource(), g = ctx.createGain();
        s.buffer = scareBuf; g.gain.value = 1; s.connect(g); g.connect(master); s.start();
        return;
      }
      tone(95, 1.6, { type: 'sine', vol: 0.75, to: 28, attack: 0.003 });
      tone(48, 2.0, { type: 'sine', vol: 0.6, to: 24, attack: 0.003 });
      noise(0.5, { vol: 0.7, f: 180, attack: 0.002 });
    },
    bang() { tone(120, 0.6, { vol: 0.9, to: 35 }); noise(0.35, { vol: 0.7, f: 380 }); noise(0.12, { vol: 0.4, type: 'highpass', f: 1500 }); },
    alert() { tone(740, 0.14, { type: 'triangle', vol: 0.1 }); tone(988, 0.2, { type: 'triangle', vol: 0.1, when: 0.12 }); },
    sting() { tone(1046, 0.5, { type: 'square', vol: 0.08 }); tone(1108, 0.5, { type: 'square', vol: 0.06 }); tone(220, 0.8, { type: 'sawtooth', vol: 0.12, to: 110 }); },
    relief() { tone(523, 0.25, { vol: 0.05 }); tone(392, 0.35, { vol: 0.05, when: 0.15 }); },
    stir() { noise(0.5, { vol: 0.07, f: 700, attack: 0.15 }); },
    roll() { noise(0.7, { vol: 0.08, f: 500, attack: 0.25 }); },
    bark() { [0, 0.22, 0.44].forEach(w => { tone(420, 0.12, { type: 'sawtooth', vol: 0.16, to: 260, when: w }); noise(0.1, { vol: 0.12, type: 'bandpass', f: 900, q: 2, when: w }); }); },
    meow() { tone(700, 0.5, { type: 'sawtooth', vol: 0.12, to: 1100 }); tone(1100, 0.4, { type: 'sawtooth', vol: 0.1, to: 600, when: 0.35 }); },
    snore(kind) { if (kind === 'cat' || kind === 'dog') noise(0.5, { vol: 0.025, f: kind === 'dog' ? 380 : 500, attack: 0.2 }); },
    talk() { [0, 0.12, 0.24].forEach((w, i) => tone(900 + i * 120 + Math.random() * 80, 0.09, { vol: 0.03, when: w })); },
    pop() { tone(500, 0.12, { vol: 0.12, to: 1300 }); },
    click() { tone(1200, 0.05, { vol: 0.07, type: 'square' }); },
    softClick() { noise(0.05, { vol: 0.1, type: 'bandpass', f: 2200, q: 3 }); tone(300, 0.08, { vol: 0.05 }); },
    sparkle() { [1318, 1568, 2093, 2637].forEach((f, i) => bell(f, i * 0.07, 0.05, 0.6)); },
    whoosh() { noise(0.45, { vol: 0.08, type: 'bandpass', f: 900, q: 0.8, attack: 0.15 }); },
    clear() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => bell(f, i * 0.12, 0.08, 1.4)); },
    fail() { [392, 370, 349, 330].forEach((f, i) => tone(f, 0.4, { type: 'triangle', vol: 0.09, when: i * 0.22 })); },
    whisperDur() { if (whisperBuf) return whisperBuf.duration; return whisperOk && whisperEl && isFinite(whisperEl.duration) ? whisperEl.duration : 1.4; },
    // 最後のささやき。ファイルが再生できたら true
    whisper() {
      prepWhisper();
      if (muted) return Promise.resolve(false);
      if (whisperBuf && ok()) {
        duck(0.25, 0.5);
        const s = ctx.createBufferSource(), g = ctx.createGain();
        s.buffer = whisperBuf; g.gain.value = 1; s.connect(g); g.connect(master); s.start();
        setTimeout(() => duck(1, 1.5), whisperBuf.duration * 1000 + 100);
        return Promise.resolve(true);
      }
      if (whisperOk === false) return Promise.resolve(false);
      duck(0.25, 0.5);
      whisperEl.currentTime = 0;
      const p = whisperEl.play();
      const back = () => duck(1, 1.5);
      whisperEl.onended = back; setTimeout(back, 4500);
      return (p && p.then ? p.then(() => true) : Promise.resolve(true)).catch(() => { back(); return false; });
    },
    holdCreak(on, p) {
      if (!ok()) return;
      if (!creakOsc) {
        creakOsc = ctx.createOscillator(); creakOsc.type = 'sawtooth'; creakOsc.frequency.value = 140;
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 9;
        creakGain = ctx.createGain(); creakGain.gain.value = 0; creakOsc.connect(f); f.connect(creakGain); creakGain.connect(sfxBus); creakOsc.start();
      }
      creakOsc.frequency.setTargetAtTime(130 + p * 90 + Math.sin(now() * 20) * 15, now(), 0.05);
      creakGain.gain.setTargetAtTime(on ? 0.03 : 0, now(), 0.06);
    },
    ambient(kind) {
      if (!ok()) return;
      if (amb) { const a = amb; a.g.gain.setTargetAtTime(0, now(), 0.3); setTimeout(() => { try { a.s.stop(); } catch (e) { } }, 1200); amb = null; }
      if (kind === 'room') {
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = nbuf; s.loop = true; f.type = 'lowpass'; f.frequency.value = 220; g.gain.value = 0;
        s.connect(f); f.connect(g); g.connect(sfxBus); s.start(); g.gain.setTargetAtTime(0.02, now(), 0.8);
        amb = { s, g };
      }
    }
  };
  // iPhone では、アプリを切りかえたり画面を消したりすると音が止まったままになることがあるので、タップのたびに起こし直す
  const wake = () => { if (ctx && ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} } };
  ['pointerdown', 'touchend', 'keydown'].forEach(ev => window.addEventListener(ev, wake, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  window.SFX = A;
})();
