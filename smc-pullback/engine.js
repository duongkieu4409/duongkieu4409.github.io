// Bộ máy nhận diện Valid / Invalid Pullback. Chạy tuần tự từng nến đã đóng, giống cách Pine Script sẽ chạy.
// Chiều giảm dùng lại đúng luật chiều tăng bằng cách lật dấu giá (d = 1 tăng, d = -1 giảm).
(function (g) {
  const TICK = 0.1, E = 1e-6;
  const f = x => x.toFixed(1);

  function run(bars, o) {
    const auto = o.bias === 'Auto', ob = o.outside || 'a';
    let d = o.bias === 'Bullish' ? 1 : o.bias === 'Bearish' ? -1 : 0;
    let phase = 'impulse', ref = null, ext = null, key = null, cluster = false, trSum = 0, max = null;
    const piv = [], vp = [], ivp = [], obs = [], flips = [], maxs = [], log = [];
    // H/L: đỉnh, đáy nhìn theo chiều đang xét
    const H = (b, s) => s > 0 ? b.h : -b.l, L = (b, s) => s > 0 ? b.l : -b.h;
    const hiPt = (b, i, s) => ({ i, p: s > 0 ? b.h : b.l }), loPt = (b, i, s) => ({ i, p: s > 0 ? b.l : b.h });
    const W = s => s > 0 ? { top: 'đỉnh', bot: 'đáy', dir: 'tăng' } : { top: 'đáy', bot: 'đỉnh', dir: 'giảm' };

    const confirm = () => { // nhịp hồi kết thúc: chốt điểm hồi, tính độ sâu
      const from = piv[piv.length - 1], depth = Math.abs(from.p - ext.p);
      piv.push(ext); key = ext;
      if (!max || depth > max.depth + E) {
        if (max) maxs.pop();
        max = { i: ext.i, p: ext.p, depth, d }; maxs.push(max);
      }
    };

    bars.forEach((b, i) => {
      const pc = i ? bars[i - 1].c : b.o;
      trSum += Math.max(b.h - b.l, Math.abs(b.h - pc), Math.abs(b.l - pc));
      const tol = o.unit === 'ATR' ? o.tol * trSum / (i + 1) : o.tol * TICK;
      const say = (kind, text) => log.push({ i, kind, text });

      if (!ref) { ref = { ...b, i }; if (d) { key = loPt(b, i, d); piv.push(key); ext = hiPt(b, i, d); } return say('ref', 'Nến đầu tiên, dùng làm nến tham chiếu.'); }

      if (!d) { // Auto: chờ nến đầu tiên phá đúng một phía để biết chiều
        const up = b.h > ref.h + tol + E, dn = b.l < ref.l - tol - E;
        if (up === dn) { if (up) ref = { ...b, i }; return say('ref', 'Chưa rõ chiều, chờ nến phá một phía.'); }
        d = up ? 1 : -1; key = loPt(bars[ref.i], ref.i, d); piv.push(key);
        ext = hiPt(b, i, d); ref = { ...b, i };
        return say('imp', `Phá ${W(d).top} nến trước. Auto chọn xu hướng ${W(d).dir}.`);
      }

      // Đổi xu hướng: chỉ tính giá đóng cửa vượt điểm hồi hợp lệ gần nhất
      if (auto && key && d * b.c < d * key.p - E) {
        const old = key.p, w = W(d);
        if (phase === 'impulse') { if (H(b, d) > d * ext.p) ext = hiPt(b, i, d); piv.push(ext); }
        else if (L(b, d) >= d * ext.p) { /* giữ điểm cực trị cũ */ }
        const from = piv[piv.length - 1], low = phase === 'pull' && d * ext.p < L(b, d) ? ext : loPt(b, i, d);
        d = -d; key = from; ext = low; ref = { ...b, i }; phase = 'impulse'; max = null; cluster = false;
        flips.push({ i, d, p: old });
        return say('flip', `Đóng cửa ${f(b.c)}, vượt ${w.bot} hồi ${f(old)}. Đổi sang xu hướng ${W(d).dir}.`);
      }

      const w = W(d), r = ref, rh = f(d > 0 ? r.h : r.l), rl = f(d > 0 ? r.l : r.h), rn = `nến ${r.i + 1}`;
      const hb = H(b, d), lb = L(b, d), rH = H(r, d), rL = L(r, d);

      if (phase === 'impulse') {
        const up = hb > rH + tol + E, dn = lb < rL - E, eq = !up && Math.abs(hb - rH) <= tol + E;
        if (hb > d * ext.p + E) ext = hiPt(b, i, d);
        if (dn && (!up || ob === 'a')) {
          piv.push(ext); vp.push({ i, d, p: loPt(b, i, d).p, outside: up });
          ext = loPt(b, i, d); phase = 'pull'; ref = { ...b, i }; cluster = false;
          return say('vp', up ? `Phá cả ${w.top} lẫn ${w.bot} ${rn}. Cách a: tính là Valid Pullback.`
            : `Phá ${w.bot} ${rl} của ${rn}. Valid Pullback.`);
        }
        if (dn) { // cách b, c: chỉ dời biên tham chiếu
          ref = { ...b, i }; cluster = false;
          if (ob === 'b') { ivp.push({ i, d }); return say('ivp', `Phá hai phía ${rn}. Cách b: không hợp lệ, dời biên tham chiếu sang nến này.`); }
          obs.push({ i, d }); return say('ob', `Phá hai phía ${rn}. Cách c: ghi OB, chờ nến sau phá phía nào.`);
        }
        if (up) { ref = { ...b, i }; cluster = false; return say('imp', `Phá ${w.top} ${rh} của ${rn}. Nhịp ${w.dir} đi tiếp.`); }
        if (!cluster) ivp.push({ i, d, eq });
        cluster = true;
        return say('ivp', eq ? `${w.top[0].toUpperCase() + w.top.slice(1)} bằng ${rn}, chưa phá ${w.bot} ${rl}. Không hợp lệ, vẫn giữ ${rn} làm tham chiếu.`
          : `Chưa phá ${w.bot} ${rl} của ${rn}. Không hợp lệ, gộp vào nhịp ${w.dir}.`);
      }

      // Đang trong nhịp hồi
      const dn = lb < rL - tol - E, up = hb > rH + E;
      if (lb < d * ext.p - E) ext = loPt(b, i, d);
      if (up && (!dn || ob === 'a')) {
        const at = ext; confirm(); phase = 'impulse'; ext = hiPt(b, i, d); ref = { ...b, i };
        return say('end', `Phá ${w.top} ${rh} của ${rn}. Nhịp hồi kết thúc, điểm hồi chốt ở ${f(at.p)}.`);
      }
      if (up) { ref = { ...b, i }; if (ob === 'c') obs.push({ i, d }); return say('ob', `Phá hai phía ${rn} trong nhịp hồi. Dời biên tham chiếu, nhịp hồi chưa kết thúc.`); }
      if (dn) { ref = { ...b, i }; return say('pull', `Phá tiếp ${w.bot} ${rl}. Nhịp hồi sâu thêm.`); }
      return say('wait', `Nằm trong biên ${rn}. Nhịp hồi chưa kết thúc.`);
    });
    return { piv, live: ext, phase, d, ref, vp, ivp, obs, flips, maxs, log };
  }

  const B = a => a.map(([o, h, l, c]) => ({ o, h, l, c }));
  // Nến mẫu, viết cho chiều tăng. Chiều giảm lấy đối xứng.
  const scenes = {
    valid: B([[100,103,99,102.5],[102.5,106,101.5,105.5],[105.5,109,104.5,108.5],[107,108.4,103.5,108],[108,108.2,102,102.8],[103,107.5,102.5,107],[107,111,106,110.5],[110.5,114,109.5,113.5]]),
    inside: B([[96,99,95,98.5],[98.5,104,98,103.5],[103,110,100,109],[108,108,103,104.5],[104.5,106,102,105.5],[105.5,107,101,102],[102,105,98.5,99.5],[99.5,106.5,99,106],[106,112,105,111.5]]),
    equal: B([[96,99,95,98.5],[98.5,104,98,103.5],[103.5,110,102,109],[108,110,104,105],[105,110.1,103.5,109],[109,109.5,102.5,103.5],[103.5,113,103,112.5],[112.5,116,111.5,115.5]]),
    outside: B([[96,99,95,98.5],[98.5,103,98,102.5],[102.5,106,102,105.5],[105,108.5,100.5,104.5],[104.5,107.5,102,107],[107,110.5,106,110],[110,114,109,113.5],[113.5,115,108,109],[109,116,108.5,115.5]]),
    flip: B([[96,99,95,98.5],[98.5,104,98,103.5],[103.5,108,102.5,107.5],[107,107.5,101,102],[102,109,101.5,108.5],[108.5,113,107.5,112],[112,112.5,100,103.5],[103.5,104,102,103],[103,103.5,96,97],[97,98.5,93,94],[94,100,93.5,99],[99,99.5,91,92],[92,93,88,89]])
  };
  (function () { // Đoạn dài tự tạo, cố định theo hạt giống
    let s = g.SEED || 7, p = 100; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, r1 = x => Math.round(x * 10) / 10, out = [];
    for (let i = 0; i < 70; i++) {
      const drift = i < 32 ? 0.55 : i < 54 ? -0.75 : 0.6, o = p, c = r1(o + drift + (rnd() - 0.5) * 4.6);
      out.push({ o, h: r1(Math.max(o, c) + rnd() * 1.3), l: r1(Math.min(o, c) - rnd() * 1.3), c }); p = c;
    }
    scenes.mix = out;
  })();
  const flipBars = b => b.map(x => ({ o: 210 - x.o, h: 210 - x.l, l: 210 - x.h, c: 210 - x.c }));
  const api = { run, scenes, flipBars, TICK };
  if (typeof module !== 'undefined') module.exports = api; else g.SMC = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
