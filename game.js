import { ASSETS, START, CAP, GROUPS, ROUNDS } from './content.js';
export { ASSETS, START, CAP, GROUPS, ROUNDS };

export const num = v => { const x = parseFloat(String(v ?? '').replace(/,/g, '')); return isFinite(x) ? x : 0; };
export const fm = n => (Math.round(n * 100) / 100).toLocaleString('th-TH', { maximumFractionDigits: 2 });
export const fp = n => (n > 0 ? '+' : '') + (Math.round(n * 100) / 100).toLocaleString('th-TH', { maximumFractionDigits: 2 }) + '%';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const zero = () => Object.fromEntries(ASSETS.map(a => [a.k, 0]));
export const normAlloc = a => Object.fromEntries(ASSETS.map(x => [x.k, Math.max(0, num(a && a[x.k]))]));
export const sum = a => ASSETS.reduce((s, x) => s + num(a[x.k]), 0);
export const gname = g => 'กลุ่ม ' + g;
export const at = (o, i) => (o == null ? undefined : o[i] ?? o[String(i)]);

export const PHASE = {
  lobby: 'รอเริ่มเกม', news: 'ข่าวจากวงใน', open: 'เปิดให้แบ่งเงิน', closed: 'ปิดรับแล้ว รอเฉลย',
  event: 'เกิดอะไรขึ้น', reveal: 'เฉลยผลตอบแทน', ended: 'จบเกม'
};

export function validate(a, start) {
  const cap = start * CAP;
  const over = ASSETS.filter(x => a[x.k] > cap + 0.005);
  const inv = sum(a);
  return { over, cap, inv, overTotal: inv > start + 0.005, ok: !over.length && inv <= start + 0.005 };
}

// คิดเงินทุกตาของกลุ่มเดียว จากข้อมูลกลุ่ม + ผลที่เฉลยแล้ว
export function compute(g, game) {
  const out = []; let st = START;
  for (let r = 1; r <= 3; r++) {
    const rd = at(g && g.rounds, r);
    const ret = at(game && game.returns, r);
    const draft = normAlloc(rd && rd.alloc);
    const v = validate(draft, st);
    const confirmed = !!(rd && rd.confirmed);
    const used = confirmed && v.ok;
    const a = used ? draft : zero();
    const inv = sum(a);
    let close = null;
    if (ret) close = st - inv + ASSETS.reduce((s, x) => s + a[x.k] * (1 + num(ret[x.k]) / 100), 0);
    out.push({ r, start: st, alloc: a, draft, confirmed, invalid: confirmed && !v.ok, inv, close, ret, at: rd && rd.confirmedAt });
    if (close == null) { for (let q = r + 1; q <= 3; q++) out.push({ r: q, start: null }); break; }
    st = close;
  }
  return out;
}
export const money = rows => { let m = START; rows.forEach(x => { if (x.close != null) m = x.close; }); return m; };
export const lastRevealed = game => { let n = 0; for (let r = 1; r <= 3; r++) if (at(game && game.returns, r)) n = r; return n; };

// อันดับ: ยอดเงินมากสุดชนะ ถ้าเท่ากัน ใครกดยืนยันตาล่าสุดที่เฉลยแล้ว (ตา 3 ตอนจบ) ก่อนชนะ
export function standings(groups, game) {
  const lr = lastRevealed(game);
  const list = [];
  for (let i = 1; i <= GROUPS; i++) {
    const g = at(groups, i);
    if (!g || !(g.owner || g.joinedAt || g.rounds)) continue;
    const rows = compute(g, game);
    const tie = lr ? (rows[lr - 1] && rows[lr - 1].confirmed && rows[lr - 1].at) || Infinity : Infinity;
    list.push({ g: i, rows, m: money(rows), tie });
  }
  list.sort((a, b) => (Math.round(b.m * 100) - Math.round(a.m * 100)) || (a.tie - b.tie) || (a.g - b.g));
  list.forEach((x, i) => {
    const p = list[i - 1];
    x.rank = i + 1;
    x.tiedByTime = !!(p && Math.round(p.m * 100) === Math.round(x.m * 100)) || !!(list[i + 1] && Math.round(list[i + 1].m * 100) === Math.round(x.m * 100));
  });
  return list;
}

export function riskDots(a) {
  return '<span class="risk">ความเสี่ยง ' + [1, 2, 3, 4, 5].map(x => `<i style="${x <= a.r ? 'background:' + a.c : ''}"></i>`).join('') + '</span>';
}
export function assetHead(a) {
  return `<div class="th"><div class="ic" style="background:${a.c}">${a.icon}</div><div><h3>${a.n}</h3>${riskDots(a)}</div></div>`;
}

/* ---------- Popup ใหญ่ ---------- */
let pop;
export function popup({ type = 'error', title, msg = '', ok = 'เข้าใจแล้ว', cancel = null }) {
  if (!pop) {
    pop = document.createElement('div');
    pop.className = 'pop';
    pop.setAttribute('role', 'alertdialog');
    pop.setAttribute('aria-modal', 'true');
    pop.innerHTML = '<div class="popc"><div class="popi"></div><h2 class="popt"></h2><div class="popm"></div><div class="popb"><button class="pno"></button><button class="pok"></button></div></div>';
    document.body.appendChild(pop);
  }
  const icon = { error: '!', warn: '?', ok: '✓', info: 'i' }[type] || '!';
  pop.dataset.type = type;
  pop.querySelector('.popi').textContent = icon;
  pop.querySelector('.popt').textContent = title;
  const m = pop.querySelector('.popm');
  if (Array.isArray(msg)) { m.innerHTML = '<ul>' + msg.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'; } else m.textContent = msg;
  const bOk = pop.querySelector('.pok'), bNo = pop.querySelector('.pno');
  bOk.textContent = ok; bNo.textContent = cancel || ''; bNo.hidden = !cancel;
  pop.classList.add('on');
  setTimeout(() => bOk.focus(), 30);
  return new Promise(res => {
    const done = v => { pop.classList.remove('on'); bOk.onclick = bNo.onclick = null; res(v); };
    bOk.onclick = () => done(true); bNo.onclick = () => done(false);
  });
}
export function closePopup() { if (pop) pop.classList.remove('on'); }

export function errText(e) {
  const s = String((e && (e.code || e.message)) || e);
  if (/PERMISSION_DENIED|permission/i.test(s)) return 'ระบบไม่ยอมให้บันทึก อาจเพราะพี่ปิดรับแล้ว หรือเครื่องนี้ไม่ได้เป็นตัวแทนกลุ่มแล้ว';
  if (/network|offline|unavailable/i.test(s)) return 'อินเทอร์เน็ตมีปัญหา ลองเช็กสัญญาณแล้วลองใหม่';
  return 'เกิดข้อผิดพลาด: ' + s;
}
