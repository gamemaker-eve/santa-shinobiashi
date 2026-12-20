/* =========================================================
   おめでとうカウンター
   people = おめでとうを押した「人数」（1人は何回押しても1）
   total  = おめでとうが押された「回数」
   保存先：Google スプレッドシートの2マス（COUNTER_URL）／未設定ならこのブラウザ内
   「もう数えた人か」はこのブラウザが覚えていて、初めてのときだけ first: true を送る
   ========================================================= */
(function () {
  const cfg = window.GAME_CONFIG || {};
  const url = (cfg.COUNTER_URL || '').trim();
  const remote = !!url;
  const LS_COUNTED = 'santa_bday_counted', LS_LOCAL = 'santa_bday_local_v2';

  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };

  // スプレッドシートへ送信（text/plain で送ると追加の確認通信なしで届く）
  async function send(times, name) {
    const first = !get(LS_COUNTED);
    const res = await fetch(url, { method: 'POST', body: JSON.stringify({ first, times, name: name || '' }) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    if (j.error) throw new Error(j.error);
    if (first) set(LS_COUNTED, '1');   // 届いたのを確認してから「数えた」印をつける
    return { people: Number(j.people) || 0, total: Number(j.total) || 0 };
  }

  // 連打されても通信は少しまとめて送る
  let pending = 0, flushing = null, last = null, lastName = '';
  async function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      while (pending > 0) { const n = pending; pending = 0; last = await send(n, lastName); }
      return last;
    })();
    try { return await flushing; } finally { flushing = null; }
  }

  window.BdayCounter = {
    remote,
    async press(name) {
      if (!remote) {
        let d; try { d = JSON.parse(get(LS_LOCAL)) || { people: 0, total: 0 }; } catch (e) { d = { people: 0, total: 0 }; }
        if (!get(LS_COUNTED + '_local')) { d.people += 1; set(LS_COUNTED + '_local', '1'); }
        d.total += 1; set(LS_LOCAL, JSON.stringify(d));
        return { people: d.people, total: d.total, local: true };
      }
      pending += 1; lastName = name || '';
      const optimistic = last ? { people: last.people, total: last.total + pending } : null;
      try {
        await new Promise(r => setTimeout(r, 300));
        return (await flush()) || optimistic;
      } catch (e) {
        console.warn('おめでとうカウンターに接続できませんでした', e);
        return optimistic ? Object.assign(optimistic, { offline: true }) : { people: null, total: null, offline: true };
      }
    }
  };
})();
