{
const $ = s => document.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const blank = () => ({at:0, last:1, ver:4, who:'', a:{}, sec:0, off:[], oya:{}});
let S = blank(), rev = 0, raf = 0;   // at: 0=表紙 1〜7=各章 REVIEW=振り返り DONE=結果 ／ off: 計算から外した行動
const DONE = STEPS.length + 1, REVIEW = STEPS.length + .5, framed = window.self !== window.top;
const A = (s, q) => S.a[`${s.id}.${q.id}`] || {};
const TRI = [['yes', 'ある'], ['maybe', 'わからない'], ['no', 'ない']], WHO = {yes:'いる', no:'いない'};   // who:1 の設問は、人について聞く
const written = () => Object.values(S.a).some(v => v.v != null || v.list?.some(e => Object.values(e).some(Boolean)));

// 入力はこのページのメモリ上だけに置く。保存も送信もしない
let dirty = false;   // PDFに残していない入力があるか
function save(quiet) {
  if (!quiet) dirty = written();
  $('#state').textContent = written() ? '記録なし　閉じると消えます' : '';
}
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
// 確認画面。はい=true
const ask = (t, b, yes, no) => new Promise(ok => {
  const d = $('#dlg'); $('#dlgt').textContent = t; $('#dlgb').textContent = b; $('#dlgy').textContent = yes; $('#dlgn').textContent = no;
  const end = v => { d.onclose = null; d.close(); ok(v); }; $('#dlgy').onclick = () => end(true); $('#dlgn').onclick = () => end(false); d.onclose = () => ok(false); d.showModal(); $('#dlgn').focus();
});

// ---- 回答の読み取り ----
const guidesOf = (s, q) => {
  const v = A(s, q);
  if (q.by && v.v === 'yes') { const l = (v.list || []).filter(e => e.n); return l.length ? [...new Set(l.map(e => e.n in q.by ? q.by[e.n] : 'depAsk').filter(Boolean))] : q.yes; }   // 選んだ相手に合う案内。null は案内なし
  if (q.per && v.v === 'yes' && contracts().some(x => x.e.g === NO_AGENT)) return [...q.yes, ...q.no];
  if (q.type === 'tri') return (v.v && q[v.v]) || [];
  if (q.type === 'set') return setRows(q, v).some(x => x.n === UNKNOWN) ? q.maybe : [];
  if (q.type === 'one') return q.g[v.v] || [];
  if (q.type === 'multi') return v.v?.length ? q.g['*'] : [];
  return [];
};
// 家族向けの窓口。ペットの案内は、ペットを選んだ時だけ出す
const izaOf = s => s.iza.flatMap(k => { if (k !== 'depIza') return [k]; const q = s.q.find(q => q.by), v = A(s, q), l = v.v === 'yes' ? (v.list || []).filter(e => e.n).map(e => e.n) : [], pet = l.includes('ペット'); return [...(!pet || l.some(n => n !== 'ペット') ? ['depIza'] : []), ...(pet ? ['depPetIza'] : [])]; }).map(k => G[k]);
// 1件分の表記。「…」で終わる選択肢は、記入された名前に置き換える
const entry = (q, e) => {
  const other = e.n?.endsWith('…'), base = other ? e.n.slice(0, -1) : e.n || '';
  const name = other && e.o ? (base === 'その他' ? e.o : `${base.replace(/（.*）$/, '')}：${e.o}`) : base === 'その他' ? '' : base;
  return [name && e.m ? (name.includes('（') ? `${name}：${e.m}` : `${name}（${e.m}）`) : name || e.m || '', e.z && `残高 ${e.z}`, e.w && `頼める人 ${e.w}`, e.t].filter(Boolean).join('　');
};
const entries = (q, v) => (v.list || []).map(e => entry(q, e)).filter(Boolean);
const noteOf = c => NOTES[c]?.[0] || OBJECTS[c] && `${OBJECTS[c]}の置き場所`;   // 手がかりごとの追記欄の見出し
// 勤め先は、どこかで一度書けば、まだ書いていない欄の初期値になる
const workOf = c => Object.values(S.a).map(a => a.place?.[c]?.trim()).find(Boolean) || S.a['call.work']?.list?.find(e => e.n === SAME[c] && e.m)?.m || '';
const placeOf = (v, c) => v.place?.[c] ?? (SAME[c] ? workOf(c) : '');
// これまでに書いた場所（メール、担当者も同じ仕組み）。選び直して使えるようにする
const usedOf = c => { const l = Object.values(S.a).flatMap(a => Object.entries(a.place || {}).filter(([x]) => NOTES[c] ? x === c : !NOTES[x]).map(([, t]) => t));
  if (!NOTES[c]) for (const s of STEPS) for (const q of s.q) if (q.at) l.push(...(A(s, q).list || []).map(e => e.m));
  return [...new Set(l.map(t => t?.trim()).filter(Boolean))]; };
const pickBox = (id, c) => `<select class="used" data-for="${id}" data-kind="${esc(c)}" aria-label="前に書いた内容から選ぶ"></select>`;
const fillUsed = () => document.querySelectorAll('.used').forEach(el => { const now = $('#' + el.dataset.for).value.trim(), l = usedOf(el.dataset.kind).filter(t => t !== now); el.hidden = !l.length; el.innerHTML = `<option value="">前に書いた${NOTES[el.dataset.kind] ? '内容' : '場所'}から選ぶ</option>${l.map(t => `<option>${esc(t)}</option>`).join('')}`; });
const placesOf = v => (v.clue || []).filter(noteOf).map(x => ({name:noteOf(x), text:placeOf(v, x).trim()}));
// 指定代理請求人は、上で書いた保険の契約ごとに尋ねる。答えは契約の側（g=続柄、gm=名前）に持たせる
const contracts = () => STEPS.flatMap(s => s.q.filter(q => q.agent).flatMap(q => { const v = A(s, q); return v.v === 'yes' || v.v === 'maybe' ? (v.list || []).map((e, i) => ({k:`${s.id}.${q.id}`, i, e, name:entry(q, e)})).filter(x => x.name) : []; }));
// 決まった欄が並ぶ設問（電気・ガス・水道）の、記入済みの欄
const setRows = (q, v) => q.rows.map((x, i) => { const e = v.list?.[i] || {}; return {t:x.t, n:e.n, text:e.n === UNKNOWN || e.n === UNUSED ? e.n : entry(q, e)}; });
const known = x => x.n && x.n !== UNKNOWN;
const row = (s, q) => {
  const v = A(s, q), label = q.short || q.label;
  if (q.type === 'list') { const l = entries(q, v); return {label, state:l.length ? 'yes' : 'blank', text:l.join('\n')}; }
  if (q.type === 'set') { const l = setRows(q, v).filter(x => x.n), c = v.clue?.length ? [`手がかり：${v.clue.join('、')}`] : []; return {label, state:!l.length ? 'blank' : l.every(known) ? 'yes' : 'maybe', places:l.length ? placesOf(v) : [], text:l.length ? [...l.map(x => `${x.t}：${x.text}`), ...c].join('\n') : ''}; }
  if (q.type === 'one') return {label, state:v.v == null ? 'blank' : 'yes', text:q.opts[v.v] || ''};
  if (q.type === 'multi') return {label, state:v.v?.length ? 'yes' : 'blank', text:(v.v || []).map(i => q.opts[i]).join('、')};
  if (!v.v) return {label, state:'blank', text:''};
  if (v.v === 'no') return {label, state:'no', text:'なし'};
  if (q.bare && v.v === 'maybe') return {label, state:'maybe', text:''};
  const per = q.per ? contracts().filter(x => x.e.g || x.e.gm).map(x => `${x.name}：${[x.e.g, x.e.gm].filter(Boolean).join('　')}`) : [], l = [...per, ...entries(q, v)], many = l.length > 1 && (per.length || v.list.some(e => e.z || e.w)), t = [l.join(many ? '\n' : '、'), v.v === 'maybe' && v.memo].filter(Boolean).join(many ? '\n' : '　'), c = v.clue?.length ? `手がかり：${v.clue.join('、')}` : '';
  return {label, state:v.v, places:placesOf(v), text:[t || (v.v === 'yes' ? 'あり' : ''), c].filter(Boolean).join(many ? '\n' : '　')};
};

// ---- 減らせる負担の試算 ----
const half = x => Math.round(x * 2) / 2, num = n => n.toLocaleString('ja-JP');
const yen = n => n >= 1e4 ? `${num(Math.round(n / 1e3) / 10)}万円` : `${num(n)}円`;
const mins = m => m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? m % 60 + '分' : ''}` : `${m}分`;
const worth = e => Math.round(half(e.h) * EST.wage + e.yen);   // 時間も金額に直した合計
const amount = e => [e.h && `約${num(half(e.h) || .5)}時間`, e.yen && `約${yen(e.yen)}`].filter(Boolean).join('、');
function estimate() {
  const done = {h:0, yen:0, list:[]}, open = [], state = {}; let clues = 0;
  for (const s of STEPS) for (const q of s.q) {
    const k = `${s.id}.${q.id}`, r = row(s, q), v = A(s, q); if (r.state !== 'blank') clues++;
    if (!q.h) continue;
    const got = q.type === 'set' ? setRows(q, v).filter(known).length / q.rows.length : q.type === 'one' ? (q.ok.includes(v.v) ? 1 : 0) : r.state === 'yes' || r.state === 'no' ? 1 : r.state === 'maybe' && r.text ? .5 : 0;
    state[k] = got; done.h += q.h * got;
    if (got < 1) open.push({k, h:q.h * (1 - got), yen:0, guide:r.state === 'blank' ? null : guidesOf(s, q)[0]});
  }
  for (const f of EST.fees) { const o = open.find(x => f.q.includes(x.k)); if (o) o.yen += f.yen; else { done.yen += f.yen; done.list.push([f.t, f.yen]); } }
  const sv = S.a['pay.subs'] || {}, sub = open.find(x => x.k === 'pay.subs');
  if (sub) sub.yen += EST.sub.fee * EST.sub.count * EST.sub.months;
  else if (sv.v === 'yes') { const l = (sv.list || []).filter(e => e.n || e.o), y = (l.length ? l : [{}]).reduce((t, e) => t + (Number(e.y) || EST.sub.fee), 0) * EST.sub.months; done.yen += y; done.list.push([`会員費・サブスクなど（${EST.sub.months}か月分）`, y]); }
  const paid = [], line = STEPS.flatMap(s => s.q).find(q => q.type === 'set'), lo = open.find(x => x.k === 'pay.line');   // 電気・ガス・水道：住む人がいなくなった後も続く支払い
  setRows(line, S.a['pay.line'] || {}).forEach((x, i) => { const u = EST.util.items[i], y = u.yen * EST.util.months; if (x.n === UNUSED) return; if (known(x)) { done.yen += y; paid.push([u.t, y]); } else lo.yen += y; });
  if (paid.length) done.list.push([`${paid.map(p => p[0]).join('・')}の支払い（平均額の${EST.util.months}か月分）`, paid.reduce((t, p) => t + p[1], 0)]);
  const by = {}; for (const o of open) { const g = by[o.guide || 'blank'] ||= {h:0, yen:0, n:0}; g.h += o.h; g.yen += o.yen; g.n++; }
  const med = STEPS.find(s => s.id === 'med'), wishes = med.q.filter(q => q.id !== 'doc').map(q => row(med, q)).filter(r => r.state === 'yes');
  return {clues, done, by, wishes, rest:open.reduce((t, o) => ({h:t.h + o.h, yen:t.yen + o.yen}), {h:0, yen:0}), kouken:S.a['home.dairi']?.v !== 0};
}
// 家族への効果を、時間・お金・気持ちに分けて返す。当てはまるものだけ
const gainsOf = g => { const x = GAIN[g.k] || {}, fee = x.fee && g.e.yen;
  return [['負担', g.loss], ['時間', x.h && (g.e.h ? `約${num(half(g.e.h) || .5)}時間の削減。` : '') + x.h], ['お金', fee ? (x.fee.includes('{円}') ? x.fee.replace('{円}', `約${yen(g.e.yen)}`) : `約${yen(g.e.yen)}の削減。${x.fee}`) : x.y], ['気持ち', x.m]].filter(([, t]) => t); };
const result = () => {
  const E = estimate(), seen = new Set(['place']);
  for (const s of STEPS) for (const q of s.q) guidesOf(s, q).forEach(k => seen.add(k));
  const now = [...seen].map(k => ({k, ...G[k]})).filter(g => g.when === 'now').sort((a, b) => a.pri - b.pri);
  const gain = now.filter(g => E.by[g.k]).map(g => ({...g, e:E.by[g.k]}));
  if (E.by.blank) gain.push({k:'blank', min:Math.max(1, Math.ceil(E.by.blank.n / 2)), t:`まだ答えていない${E.by.blank.n}項目に答える`, b:'「わからない」を選ぶだけでも、家族が調べる先が伝わります。', e:E.by.blank});
  gain.forEach(g => g.effect = g.short || amount(g.e));
  // 減らせる負担の大きい順。金額に直せないものは、その後ろに pri の順で並べる
  const care = now.filter(g => !E.by[g.k] && g.k !== 'place').map(g => ({...g, fx:g.fx || GAIN[g.k].h, e:{h:0, yen:g.k === 'ninni' && E.kouken ? EST.kouken : g.yen || 0}}));
  const big = (a, b) => worth(b.e) - worth(a.e); gain.sort(big); care.sort((a, b) => big(a, b) || a.pri - b.pri);
  const week = [...gain, ...care].slice(0, 3), more = [...gain, ...care].filter(g => !week.includes(g)).sort(big).map(g => ({...g, gains:gainsOf(g), time:mins(g.min)}));
  week.forEach(g => g.time = mins(g.min));
  return {who:S.who, weekTime:mins(week.reduce((t, g) => t + g.min, 0)), first:['first', 'work'].some(id => row(STEPS.at(-1), STEPS.at(-1).q.find(q => q.id === id)).state === 'yes'), date:new Date().toLocaleDateString('ja-JP', {year:'numeric', month:'long', day:'numeric'}), E, week, more, total:amount(week.filter(g => !g.fx).reduce((t, g) => ({h:t.h + g.e.h, yen:t.yen + g.e.yen}), {h:0, yen:0})),
    sections:STEPS.map(s => ({name:s.name, fu:s.fu, rows:s.q.map(q => row(s, q))})),
    iza:STEPS.flatMap(izaOf)};
};

// ---- 部品 ----
const src = g => g.url ? `<a href="${g.url}" target="_blank" rel="noopener">${g.src}</a>` : '';
const nowMeta = g => { const m = [g.ask && `相談先：${g.ask}`, src(g)].filter(Boolean).join('　'); return m ? `<p class="sub">${m}</p>` : ''; };
const izaItem = g => `<details><summary>${g.t}</summary><div><p class="sub">使う時：${g.cond}</p><p>${g.b}</p><p class="sub">${[g.cost && '費用：' + g.cost, g.limit, src(g)].filter(Boolean).join('　')}</p></div></details>`;
const sheet = sec => `<section class="sheet"><h3>${sec.name}</h3><dl class="led">${sec.rows.map(r => `<div><dt>${esc(r.label)}</dt><dd>${r.state === 'blank' ? '<span class="sub">まだ書いていません</span>' : r.state === 'maybe' ? `<span class="may">要確認</span> ${esc(r.text)}` : esc(r.text)}${(r.places || []).filter(p => p.text).map(p => `<br>${p.name}：${esc(p.text)}`).join('')}</dd></div>`).join('')}</dl></section>`;
const pair = l => `<dl class="led pair">${l.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

const selOpts = (pick, n) => { const o = x => `<option${x === n ? ' selected' : ''}>${esc(x)}</option>`; return Array.isArray(pick) ? pick.map(o).join('') : Object.entries(pick).map(([g, l]) => `<optgroup label="${g}">${l.map(o).join('')}</optgroup>`).join(''); };
function listHtml(k, id, q, v) {
  const l = v.list?.length ? v.list : [{}];
  return l.map((e, i) => { const at = f => `id="${id}-${i}-${f}" data-q="${k}" data-i="${i}" data-f="${f}" autocomplete="off"`, inp = (f, ph, x = '') => `<input ${at(f)} ${x} aria-label="${ph}" placeholder="${ph}" value="${esc(e[f])}">`;
    return `<div class="ent">${q.pick ? `<select ${at('n')} aria-label="${q.noun} ${i + 1}件目"><option value="">${v.v === 'maybe' ? `心当たりの${q.noun}（空欄でも可）` : `${q.noun}を選ぶ`}</option>${selOpts(q.pick, e.n)}</select>` : ''}${e.n?.endsWith('…') ? inp('o', '名前を入力') : ''}${q.more ? inp('m', q.more) : ''}${q.at ? pickBox(`${id}-${i}-m`, '') : ''}${q.bal ? `<select ${at('z')} class="bal" aria-label="残高のめやす（任意）"><option value="">残高のめやす（任意）</option>${selOpts(BALANCE, e.z)}</select>` : ''}${q.help ? inp('w', q.help, 'class="wide"') : ''}${q.tel ? q.tel === 1 ? inp('t', '電話番号', 'type="tel"') : inp('t', q.tel, 'class="wide"') : ''}${q.fee ? inp('y', '月額・円（任意・およそでOK）', 'class="y" inputmode="numeric"') : ''}${l.length > 1 || Object.values(e).some(Boolean) ? `<button type="button" class="del" data-q="${k}" data-del="${i}" aria-label="${i + 1}件目を消す">消す</button>` : ''}</div>`; }).join('') +
    `<button type="button" class="add" data-q="${k}" data-add="1">もう1件追加</button>`;
}
const placeHtml = (k, id, q, v) => {
  const l = (v.clue || []).filter(noteOf); if (!l.length) return '';
  return `<div class="place"><p class="sub">くわしく残すなら（任意）　空欄なら、PDFに手書き用の欄が入ります。</p>${l.map(c => { const n = `${id}-p${q.clue.indexOf(c)}`; return `<div><label for="${n}">${noteOf(c)}</label><div class="fill"><input id="${n}" data-q="${k}" data-place="${c}" ${c === MAIL ? 'inputmode="email" autocapitalize="off" spellcheck="false"' : ''} placeholder="${NOTES[c]?.[1] || '例：寝室の引き出し'}" value="${esc(placeOf(v, c))}" autocomplete="off">${pickBox(n, c)}</div></div>`; }).join('')}</div>`;
};
// 契約ごとの「代わりに請求できる人」
const perHtml = l => `<p class="sub">契約ごとに、わかる範囲で選んでください。</p>${l.map(({k, i, e, name}) => { const id = `per-${k.replace('.', '-')}-${i}`, at = f => `id="${id}-${f}" data-q="${k}" data-i="${i}" data-f="${f}"`; return `<div class="per"><p>${esc(name)}</p><div class="ent"><select ${at('g')} aria-label="${esc(name)}の、代わりに請求できる人"><option value="">続柄を選ぶ</option>${selOpts([...REL, NO_AGENT, 'わからない'], e.g)}</select><input ${at('gm')} aria-label="${esc(name)}の、代わりに請求できる人のお名前（任意）" placeholder="お名前（任意）" value="${esc(e.gm)}" autocomplete="off"></div></div>`; }).join('')}`;
const clueHtml = (k, id, q, v) => `<div><p class="sub">どこを見ればわかりそうですか（いくつでも選べます）</p><div class="chips">${q.clue.map(c => `<button type="button" data-q="${k}" data-c="${c}" aria-pressed="${!!v.clue?.includes(c)}">${c}</button>`).join('')}</div>${placeHtml(k, id, q, v)}</div>`;
const setHtml = (k, id, q, v) => `<div class="more" style="margin-top:0"><div class="set">${q.rows.map((x, i) => { const e = v.list?.[i] || {}, at = f => `id="${id}-${i}-${f}" data-q="${k}" data-i="${i}" data-f="${f}"`; return `<div><label for="${id}-${i}-n">${x.t}</label><div class="ent"><select ${at('n')}><option value="">契約先を選ぶ</option><option${e.n === UNKNOWN ? ' selected' : ''}>${UNKNOWN}</option>${x.none ? `<option${e.n === UNUSED ? ' selected' : ''}>${UNUSED}</option>` : ''}${selOpts(x.pick, e.n)}</select>${e.n?.endsWith('…') ? `<input ${at('o')} aria-label="${x.t}の契約先の名前" placeholder="名前を入力" value="${esc(e.o)}" autocomplete="off">` : ''}</div></div>`; }).join('')}</div>${v.list?.some(e => e.n) ? clueHtml(k, id, q, v) : ''}</div>`;
function qBody(s, q) {
  const k = `${s.id}.${q.id}`, v = A(s, q), id = k.replace('.', '-');
  const btn = (val, label, on) => `<button type="button" data-q="${k}" data-v="${val}" aria-pressed="${!!on}">${label}</button>`;
  let h = `<fieldset><legend>${q.label}</legend>`;
  if (q.type === 'list') h += `<div class="more" style="margin-top:0">${listHtml(k, id, q, v)}</div>`;
  if (q.type === 'set') h += setHtml(k, id, q, v);
  if (q.type === 'one') h += `<div class="pick">${q.opts.map((o, i) => btn(i, o, v.v === i)).join('')}</div>`;
  if (q.type === 'multi') h += `<div class="pick m">${q.opts.map((o, i) => btn(i, o, v.v?.includes(i))).join('')}</div>`;
  if (q.type === 'tri') {
    h += `<div class="seg">${TRI.filter(([x]) => !q.two || x !== 'maybe').map(([x, l]) => btn(x, q.who && WHO[x] || l, v.v === x)).join('')}</div>`;
    const per = q.per && v.v === 'yes' ? contracts() : [], own = !per.length || entries(q, v).length;
    if (v.v === 'yes' || v.v === 'maybe' && !q.bare) h += `<div class="more">${per.length ? perHtml(per) : ''}${own ? listHtml(k, id, q, v) : ''}${v.v === 'maybe' ? `<input id="${id}-memo" data-q="${k}" data-f="memo" aria-label="思い出せること" placeholder="思い出せること（例：結婚した時に入った）" value="${esc(v.memo)}" autocomplete="off">` : ''}${q.clue ? clueHtml(k, id, q, v) : ''}</div>`;
  }
  return h + '</fieldset>' + guidesOf(s, q).map(g => G[g]).map(g => `<div class="todo"><h3>${g.t}</h3><p>${g.b}</p>${nowMeta(g)}</div>`).join('');
}

// 章の終わりに、親御さんのことをひとつだけ尋ねる。答えなくても進める
const oyaHtml = s => { const v = S.oya[s.id], i = STEPS.indexOf(s), btn = (x, t) => `<button type="button" data-oya="${s.id}" data-val="${x}" aria-pressed="${v === x}">${t}</button>`;
  return `<div class="oya" id="oya">${pairArt(Math.round(40 * (1 - i / (STEPS.length - 1))))}<div><p class="sub">親御さんのこと</p><h3 class="serif">${s.oya.q}</h3><div class="seg">${btn(1, '知っている')}${btn(0, '知らない')}</div><div role="status">${v === 0 ? `<p>次に話す時に、これだけ聞いてみてください。<q>${s.oya.say}</q></p>` : ''}${v == null ? '' : `<p class="gt">${v ? '知っていることで、すでに避けられている負担' : '聞いておくと、避けられる負担'}</p><div class="gains">${OYA_GAIN[s.id].map(([l, t]) => `<span><b>${l}</b><span>${t}</span></span>`).join('')}</div>`}</div></div></div>`; };
const oyaAsk = () => { const l = OYA_ORDER.map(id => STEPS.find(s => s.id === id)); return {no:l.filter(s => S.oya[s.id] === 0), list:[...l.filter(s => S.oya[s.id] === 0), ...l.filter(s => S.oya[s.id] == null)].slice(0, 3)}; };
const effectOf = g => g.fx || g.effect;
const moreItem = g => `<details><summary><span>${g.t}<span class="gains">${g.gains.map(([l, t]) => `<span><b>${l}</b><span>${t}</span></span>`).join('')}</span></span><small>かける時間<br>${mins(g.min)}ほど</small></summary><div><p>${g.b}</p>${g.k === 'ninni' && g.e.yen ? `<p class="sub">約${yen(EST.kouken)}は、判断能力が低下して法定後見になった場合との費用差です（55か月利用のモデル世帯の試算）。</p>` : ''}${nowMeta(g)}${g.k === 'blank' ? '<button class="link" data-do="edit">続きを書く</button>' : ''}</div></details>`;
// 結果の画面で、親御さんへつなぐ
const oyaSec = () => { const {no, list} = oyaAsk();
  return `<section class="gift io" id="gift"><div class="w"><div class="gh">${pairArt(0, 'join')}<div><h2>次は、親御さんの番です</h2><p>${no.length ? `親御さんについて、まだ知らないことが${no.length}つありました。` : ''}今日、あなたが残した手がかりと同じものが、親御さんの分にも必要です。聞けるのは、元気な今のうちです。</p></div></div>
    ${list.length ? `<div><h3>はじめに聞く、${list.length}つのこと</h3><p class="sub">お金より先に、体や連絡先のことから。一度に全部聞かなくて大丈夫です。</p><ul class="say">${list.map(s => `<li><q>${s.oya.say}</q></li>`).join('')}</ul><p class="sub">転倒やもの忘れが気になりはじめたら、親御さんが住む地域の地域包括支援センターへ。子からも無料で相談できます。<br>${src(G.careSpot)}</p></div>` : ''}
    <div><h3>LINEやメールで声をかける</h3><textarea id="gmsg" rows="9" aria-label="親御さんに送る文面">自分に何かあった時のために、口座や保険を書き出してみたよ。15分くらいで終わった。
お父さん、お母さんのことも、かかりつけの病院と薬だけでも教えてもらえると安心です。
家族用の無料券ももらったので、よかったら使ってみて。書いた内容は、私には見えないようになっているよ。</textarea>
      <div class="btns" style="margin-top:14px"><button data-do="copy">文面をコピー</button><span id="cmsg" class="sub" role="status"></span></div></div>
    <div class="ticket">セミナー参加者限定<strong class="serif">お父さん・お母さんへ<br>無料で使えるギフト券</strong><span>有効期限 2027年1月まで</span><p class="sub">親御さんが書いた内容は、子には見えません。要介護認定や死亡などの時にだけ、指定した家族へ届ける仕組みを準備しています。試作版のため、ギフト券の発行と預かりはまだ動きません。</p></div></div></section>`; };

// ---- 画面 ----
const views = {
  start: () => { const go = written(), name = S.last > STEPS.length ? '結果' : STEPS[S.last - 1].name; return `<section class="w hero"><div class="lead"><p>親のことが気になる。でも、口座や保険の話は切り出しにくい。</p><p style="margin-top:10px">だから、まず自分で書いてみましょう。「自分も書いたよ」のひとこととともに、ご両親に声をかけてみてください。</p>
    <p class="sub" style="margin-top:14px">思い出せないものは「わからない」で大丈夫です。15分ほどで書き終わります。書いた内容は記録されず、ページを閉じると消えます。最後にPDFで残せます。</p>
    <div class="btns"><button class="go" data-do="begin">${go ? '続きから書く' : '書きはじめる'}</button><button class="link" data-do="sample">記入例を見る</button></div>${go ? `<p class="sub" style="margin-top:12px">「${name}」まで進んでいます。</p>` : ''}</div>
    <div class="duo">${pairArt(0, 'join')}</div>
    <figure><div class="page"><p class="serif">手がかりシート</p><dl><div><dt>ふだん使う銀行</dt><dd>ゆうちょ銀行　通帳は寝室の引き出し</dd></div><div><dt>生命保険</dt><dd><span class="may">要確認</span> 会社名が思い出せない。毎月、通帳から引き落とし</dd></div><div><dt>家族が使える窓口</dt><dd>生命保険契約照会制度</dd></div><div><dt>介護を受けたい場所</dt><dd>なるべく自宅</dd></div></dl></div></figure></section>
    <section class="bridge io"><div class="w"><div><h2>ご両親に聞けるのは、<br>元気な今のうちです</h2><p>使っている銀行も、飲んでいる薬も、本人に聞けば数分でわかります。聞けなくなってからでは、家族が窓口をひとつずつ回って探すことになります。</p></div>
      <div>${visitsArt()}<p>年に2回会う親御さんなら、10年で20回。<br>そのうちの1回を、この話に。</p></div></div></section>
    <section class="w about"><div><h2>${STEPS.length}つのことを、順に伺います</h2><p class="sub" style="margin-top:16px">家族が探すのに時間のかかるものから並べています。答えたくない項目は、空けたままで構いません。</p></div><ol class="chap">
    ${STEPS.map((s, i) => `<li><span class="num">${i + 1}</span><h3>${s.name}</h3><span class="sub">${s.min}分</span><p>${s.why}</p></li>`).join('')}</ol></section>`; },
  step: s => `<div class="w step"><div><div class="ttl"><h2 tabindex="-1">${s.name}</h2>${motif(s.id)}</div><p class="why">${s.why}</p><p class="sub">${s.lead}</p><div style="margin-top:14px">
    ${s.q.map(q => `<div class="q" id="q-${s.id}-${q.id}">${qBody(s, q)}</div>`).join('')}</div>
    ${oyaHtml(s)}
    <div class="nav"><button class="link" data-do="back">${S.at === 1 ? '表紙へ' : '前へ戻る'}</button><button class="go" data-do="next">${S.at === STEPS.length ? '書き終える' : '次へ'}</button></div></div>
    <aside><div id="live">${sheet(result().sections[S.at - 1])}</div><div class="help"><h3 style="margin-bottom:10px">家族が使える窓口</h3><div id="iza">${izaOf(s).map(izaItem).join('')}</div><p class="sub" style="margin-top:10px">条件と費用は${CHECKED}に確認</p></div></aside></div>`,
  done: () => { const R = result(), E = R.E, n = R.sections.flatMap(s => s.rows).filter(r => r.state === 'maybe').length;
    return `<section class="w head"><div><h2 tabindex="-1">手がかりシートができました</h2><p style="margin-top:14px">${n ? `「要確認」が${n}件あります。そのままでも、家族には調べる先が伝わります。` : 'このまま、家族の手がかりとして使えます。'}${amount(E.done) ? `<br>今日書いた分で、家族の負担は${amount({h:E.done.h, yen:worth(E.done)})}分減りました。` : ''}</p></div>
      <div><label for="who" class="sub">シートに載せるお名前（任意）</label><input id="who" value="${esc(S.who)}" autocomplete="off">
      <div class="btns" style="margin-top:16px"><button class="go" data-do="pdf">PDFを保存</button><button data-do="print" id="print" hidden>印刷する</button></div><p id="msg" class="sub" role="status">A4サイズです。印刷する時は、保存したPDFを開いてください。</p><p class="sub">保存したら、置き場所を家族の1人に伝えてください。「いざの時はここを見て」の一言で足ります。</p></div></section>
    <section class="plan"><div class="w"><div class="intro"><h2>今週の3つ</h2><p style="margin-top:12px">家族の時間とお金を、いちばん大きく減らせる3つです。難しそうなものは、印を外してください。</p></div>
      <div>${R.week.map(g => `<div class="act"><input type="checkbox" id="act-${g.k}" data-act="${g.k}" ${S.off.includes(g.k) ? '' : 'checked'}><div><label for="act-${g.k}">${g.t}</label><p>${g.b}</p>${g.loss ? `<div class="loss"><b>減らせる負担</b><p>${g.loss}</p></div>` : ''}${nowMeta(g)}${g.k === 'blank' ? '<button class="link" data-do="edit">続きを書く</button>' : ''}</div><dl><dt>かける時間</dt><dd>${mins(g.min)}ほど</dd>${g.loss ? '' : `<dt>${g.fx ? '家族への効果' : '減らせる負担'}</dt><dd>${effectOf(g)}</dd>`}</dl></div>`).join('')}</div>
      <div class="tot" id="tot" aria-live="polite">${totHtml(R)}</div></div></section>
    ${oyaSec()}
    ${R.more.length ? `<section class="w care"><div><h2>もっとしっかり<br>準備したい人向け</h2><p style="margin-top:14px">今週の3つで、最初の一歩としては十分です。</p><p style="margin-top:10px">ただ、介護や相続で苦労した家族を見てきた方、同じ思いをさせたくない方は、この先へ。元気なうちにしか決められないこともあります。</p><p class="sub" style="margin-top:14px">各項目に、家族が得られる効果を「時間」「お金」「気持ち」で添えました。効果が大きい順です。時間と金額は、仮の前提による試算です。</p></div>
      <div>${R.more.slice(0, 5).map(moreItem).join('')}${R.more.length > 5 ? `<details class="rest"><summary>あと${R.more.length - 5}件を見る</summary><div>${R.more.slice(5).map(moreItem).join('')}</div></details>` : ''}</div></section>` : ''}
    <section class="w keep"><h2>家族に残る手がかり</h2><div class="cols">${R.sections.map(sheet).join('')}</div><div class="btns"><button data-do="edit">内容を直す</button><button class="link" data-do="again">減らせた負担をもう一度見る</button></div>
      <div style="margin-top:72px"><h2 style="font-size:22px">家族が使える窓口</h2><p class="sub" style="margin-block:8px 16px">PDFの「家族の方へ」に入ります。条件と費用は${CHECKED}に確認</p><div class="help two" style="margin:0">${R.iza.map(izaItem).join('')}</div></div></section>`; },
};
function totHtml(R) {
  const on = R.week.filter(g => !S.off.includes(g.k)), t = on.reduce((a, g) => ({m:a.m + g.min, h:a.h + g.e.h, y:a.y + g.e.yen}), {m:0, h:0, y:0});
  if (!on.length) return '<p class="sub">印をつけたものの合計が、ここに出ます。</p>';
  return `<p class="sub">選んだ${on.length}つに、${mins(t.m)}ほどかけると</p><div class="r"><p class="sub">家族が探す時間</p><p>約<span class="num">${num(half(t.h))}</span>時間</p></div><div class="r"><p class="sub">家族が払う費用</p><p>${t.y ? `約<span class="num">${t.y >= 1e4 ? num(Math.round(t.y / 1e3) / 10) : num(t.y)}</span>${t.y >= 1e4 ? '万円' : '円'}` : '変わりません'}</p></div><p class="sub" style="margin-top:12px">が減る見込みです。時間も金額に直すと、あわせて約${yen(worth({h:t.h, yen:t.y}))}になります。</p><details style="margin-top:14px"><summary class="sub">計算の前提</summary>${BASIS}</details>`;
}
const BASIS = `<ul class="basis"><li>探す時間は、項目ごとに0.5〜2時間（合計${STEPS.flatMap(s => s.q).reduce((t, q) => t + (q.h || 0), 0)}時間）と置いた仮の値です。行政書士事務所が示す目安（相続手続き全体で30〜50時間、うち銀行・証券は10〜20時間）を参考にしています。</li><li>「ある」「ない」は全部、「わからない」は手がかりがあれば半分を、減らせる時間に数えます。</li><li>照会費用は、金融機関や会社の名前がわかれば払わずに済むものとして数えます（${CHECKED}時点の金額、各1回分）。</li><li>会員費・サブスクなどは、家族が気づいて解約するまで${EST.sub.months}か月分を払う前提です。月額の記入がないものは1件${num(EST.sub.fee)}円、件数がわからない時は${EST.sub.count}件と置いています。</li><li>電気・ガス・水道は、住む人がいなくなった後、家族が気づいて止めるまで${EST.util.months}か月分を払う前提です。1か月の平均額は${EST.util.items.map(u => `${u.t}${num(u.yen)}円`).join('、')}です（総務省 家計調査、2025年平均、二人以上の世帯）。</li><li>時間を金額に直す時は、1時間${num(EST.wage)}円（厚生労働省 毎月勤労統計、2026年9月速報の一般労働者）です。</li><li>かける時間も、仮の目安です。</li></ul>`;
const bigNum = e => `<p class="big">${e.h ? `<span><small>約</small><b class="num" data-n="${half(e.h)}">0</b><small>時間</small></span>` : ''}${e.yen ? `<span><small>約</small><b class="num" data-n="${e.yen >= 1e4 ? Math.round(e.yen / 1e3) / 10 : e.yen}">0</b><small>${e.yen >= 1e4 ? '万円' : '円'}</small></span>` : ''}</p>`;
const spent = () => S.sec >= 60 ? `${Math.round(S.sec / 60)}分` : '数分';
const REV = [
  E => ({t:'おつかれさまでした', b:`<p class="big"><span><b class="num" data-n="${E.clues}">0</b><small>件の手がかりが残りました</small></span></p><p>${spent()}で書いた内容です。「わからない」と答えたものも、家族が確かめる時の目印になります。</p>`,
    p:pair(STEPS.map(s => [s.name, `${s.q.filter(q => row(s, q).state !== 'blank').length}件`]))}),
  E => amount(E.done) ? {t:`${S.sec >= 60 && S.sec < 1230 ? 'たった' : ''}${S.sec >= 60 ? spent() : 'わずかな時間'}で、<br class="sp">家族の負担が<br>これだけ減りました`, b:bigNum({h:E.done.h, yen:worth(E.done)}),
    p:`${pair([...(half(E.done.h) ? [[`家族が探す時間　約${num(half(E.done.h))}時間分`, `${num(half(E.done.h) * EST.wage)}円`]] : []), ...E.done.list.map(([t, y]) => [t, `${num(y)}円`]), ['<b>あわせて</b>', `<b>${num(worth(E.done))}円</b>`]])}<details style="margin-top:14px"><summary class="sub">計算の前提</summary>${BASIS}</details>`}
    : {t:'ここから、少しずつ減らせます', b:'<p>口座や保険の項目に答えると、家族が探す時間と費用がどれだけ減るかを計算できます。</p>', p:''},
  E => E.wishes.length ? {t:'あなたの希望が、よりどころになります', b:'<p style="margin-top:14px">家族が医療や介護のことを考える時、あなたの言葉があると話しはじめやすくなります。気持ちが変わったら、いつでも書き直せます。</p>', p:`<ul class="words">${E.wishes.slice(0, 4).map(r => `<li><small>${r.label}</small>${esc(r.text.split(/[、\n]/)[0])}</li>`).join('')}</ul>`}
    : {t:'医療や介護の希望は、いつでも書けます', b:'<p style="margin-top:14px">今決めなくても大丈夫です。考えてみたくなった時に、ひとつだけ選んでみてください。</p><p><button class="link" data-go="3">今、ひとつ書いてみる</button></p>', p:''},
  E => amount(E.rest) ? {t:'もう少し進めると、さらに減らせます', b:`${bigNum(E.rest)}<p>「要確認」と、まだ書いていない項目がわかった場合の見込みです。まずは、効果の大きいものから。</p>`, p:`${pair(result().week.map(g => [g.t, g.fx ? '' : g.effect.replace('、', '<br>')]))}`}
    : {t:'必要な手がかりは、そろっています', b:'<p style="margin-top:14px">このまま家族に渡せます。年に一度ほど見直すと、安心して使い続けられます。</p>', p:''},
  () => { const {no} = oyaAsk(); return {t:'この安心を、<br class="sp">親御さんとも', b:`<p style="margin-top:14px">あなたが${spent()}で残した手がかり。親御さんの分も、元気な今なら、同じように残せます。</p>${no.length ? `<p style="margin-top:10px">まだ知らないことは${no.length}つ。ひとつ聞くだけでも、いざという時の支えになります。</p>` : ''}`, p:pairArt(0, 'join')}; },
];
const revHtml = () => { const x = REV[rev](estimate()); return `<section class="rev"><div class="w"><div><h2 tabindex="-1">${x.t}</h2>${x.b}<div class="btns"><button class="go" data-do="rev">${rev === REV.length - 1 ? '結果を見る' : '次へ'}</button>${rev < REV.length - 1 ? '<button class="link" data-do="skip">結果へ進む</button>' : ''}</div>${rev % 2 ? '<p class="sub" style="margin-top:16px">時間と金額は、仮の前提による試算です。</p>' : ''}</div><div>${x.p}</div></div></section>`; };
function countUp() {
  cancelAnimationFrame(raf); const els = [...document.querySelectorAll('[data-n]')], still = matchMedia('(prefers-reduced-motion:reduce)').matches, t0 = performance.now();
  const f = t => { const p = still ? 1 : Math.min(1, Math.max(0, t - t0 - 300) / 1200), e = 1 - (1 - p) ** 3; for (const el of els) { const n = +el.dataset.n; el.textContent = p === 1 ? num(n) : n % 1 ? (n * e).toFixed(1) : num(Math.round(n * e)); } if (p < 1) raf = requestAnimationFrame(f); };
  f(t0);
}

function bar() {
  const on = S.at > 0 && S.at !== REVIEW, names = [...STEPS.map(s => s.name), '結果'], b = $('#bar'); b.hidden = !on; $('#pause').hidden = !(S.at > 0 && S.at < REVIEW);
  const left = STEPS.slice(Math.max(S.at - 1, 0)).reduce((t, s) => t + s.min, 0);
  b.innerHTML = names.map((n, i) => `<button data-go="${i + 1}" ${S.at === i + 1 ? 'aria-current="step"' : ''} class="${S.at > i + 1 ? 'ok' : ''}">${n}</button>`).join('') + (on ? `<p>${S.at === DONE ? '<button class="link" style="display:inline" data-go="1">内容を直す</button>' : `${S.at} / ${STEPS.length}　${names[S.at - 1]}　<span class="sub">このあと約${left}分</span>`}</p>` : '');
}
function render(focus) {
  app.innerHTML = S.at === 0 ? views.start() : S.at === DONE ? views.done() : S.at === REVIEW ? revHtml() : views.step(STEPS[S.at - 1]);
  bar(); fillUsed(); const p = $('#print'); if (p) p.hidden = framed || matchMedia('(pointer:coarse)').matches;   // 埋め込み表示では印刷ダイアログが開かない
  if (S.at === REVIEW) countUp();
  app.querySelectorAll('.art').forEach(el => seen ? seen.observe(el) : el.classList.add('in'));
  if (focus) { scrollTo(0, 0); app.querySelector('h2[tabindex]')?.focus({preventScroll:true}); }
}
const go = n => { if (n === REVIEW) rev = 0; S.at = n; if (n > 0) S.last = n === REVIEW ? DONE : n; save(true); render(true); };
const redraw = (s, q) => { $(`#q-${s.id}-${q.id}`).innerHTML = qBody(s, q); fillUsed(); };
// 保険の契約を書き換えたら、契約ごとの欄も作り直す
const syncPer = k => { const s = STEPS[S.at - 1], [si, qi] = k.split('.'); if (s?.id === si && s.q.find(q => q.id === qi)?.agent) redraw(s, s.q.find(q => q.per)); };
const live = () => { const el = $('#live'), z = $('#iza'); if (!el) return; el.innerHTML = sheet(result().sections[S.at - 1]); const l = izaOf(STEPS[S.at - 1]); if (z.childElementCount !== l.length || z.querySelector('summary').textContent !== l[0].t) z.innerHTML = l.map(izaItem).join(''); };
// 画面に入ったら動きはじめる絵
const seen = 'IntersectionObserver' in window ? new IntersectionObserver(l => l.forEach(x => { if (x.isIntersecting) { x.target.classList.add('in'); seen.unobserve(x.target); } }), {threshold:.25}) : null;

async function pdf(btn) {
  const m = $('#msg'); btn.disabled = true; m.textContent = 'PDFを作成しています。少しお待ちください。';
  try {
    const blob = await makePdf(result()), name = 'いざの手がかりシート.pdf';
    if (!framed) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); }
    else { m.textContent = 'この表示方法ではPDFを保存できません。ブラウザで直接開いてください。'; return; }
    dirty = false; m.textContent = 'PDFを作成しました。端末に保存されたことを確かめてから、ページを閉じてください。';
  } catch (e) { console.error(e); m.textContent = 'PDFを保存できませんでした。もう一度お試しください。'; }
  finally { btn.disabled = false; }
}

document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || b.closest('dialog')) return;
  const {q, v, c, add, del, go:to} = b.dataset, act = b.dataset.do;
  if (to) return go(+to);
  if (b.dataset.oya) { const k = b.dataset.oya, x = +b.dataset.val; if (S.oya[k] === x) delete S.oya[k]; else S.oya[k] = x; save(true); $('#oya').outerHTML = oyaHtml(STEPS[S.at - 1]); $('#oya .art').classList.add('in', 'still'); $(`[data-val="${x}"]`).focus({preventScroll:true}); return; }
  if (q) {
    const [si, qi] = q.split('.'), s = STEPS.find(x => x.id === si), qq = s.q.find(x => x.id === qi), a = S.a[q] ||= {}, draw = () => { save(); redraw(s, qq); syncPer(q); live(); };
    if (add || del != null) {
      a.list = a.list?.length ? a.list : [{}];
      if (add) a.list.push({});
      else { const t = entry(qq, a.list[+del]); if (t && !await ask(`「${t}」を消しますか`, 'この1件だけが消えます。', '消す', '残す')) return; a.list.splice(+del, 1); }
      draw(); $(`#${si}-${qi}-${add ? a.list.length - 1 : 0}-${qq.pick ? 'n' : 'm'}`)?.focus({preventScroll:true}); return;
    }
    if (c) a.clue = a.clue?.includes(c) ? a.clue.filter(x => x !== c) : [...(a.clue || []), c];
    else if (qq.type === 'multi') {
      const i = +v, last = qq.opts.length - 1; let l = a.v || [];
      if (l.includes(i)) l = l.filter(x => x !== i); else if (i === last) l = [i]; else { l = l.filter(x => x !== last); if (l.length < qq.max) l = [...l, i]; }
      a.v = l;
    } else { const nv = qq.type === 'one' ? +v : v; if (a.v === nv) delete a.v; else a.v = nv; }
    draw(); $(`#q-${si}-${qi}`).querySelector(c ? `[data-c="${c}"]` : `[data-v="${v}"]`)?.focus({preventScroll:true});
    return;
  }
  if (act === 'begin') go(written() ? S.last : 1);
  if (act === 'next') go(S.at === STEPS.length ? REVIEW : S.at + 1);
  if (act === 'rev') { if (++rev < REV.length) render(true); else go(DONE); }
  if (act === 'skip') go(DONE);
  if (act === 'again') go(REVIEW);
  if (act === 'back') go(S.at - 1);
  if (act === 'edit') { const i = STEPS.findIndex(s => s.q.some(q => row(s, q).state === 'blank')); go(i < 0 ? 1 : i + 1); }
  if (act === 'pause' && await ask('表紙へ戻りますか', 'ここまでの内容は、このページを開いている間だけ残ります。閉じたり、再読み込みしたりすると消えます。', '表紙へ戻る', '書き続ける')) go(0);
  if (act === 'sample' && (!written() || await ask('記入例に切り替えますか', '今書いてある内容は、記入例に置き換わって消えます。', '切り替える', 'やめる'))) { S = {...blank(), ...JSON.parse(JSON.stringify(SAMPLE))}; go(REVIEW); }
  if (act === 'clear' && await ask('書いた内容をすべて消しますか', '消した内容は元に戻せません。残しておきたい時は、先に結果の画面でPDFを保存してください。', 'すべて消す', '残しておく')) { S = blank(); save(); render(true); }
  if (act === 'pdf') pdf(b);
  if (act === 'print') { try { const u = URL.createObjectURL(await makePdf(result())), f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; f.src = u; f.onload = () => f.contentWindow.print(); document.body.append(f); } catch (err) { console.error(err); $('#msg').textContent = '印刷できませんでした。PDFを保存して印刷してください。'; } }
  if (act === 'copy') { const m = $('#cmsg'); try { await navigator.clipboard.writeText($('#gmsg').value); m.textContent = 'コピーしました。'; } catch { $('#gmsg').select(); m.textContent = '文面を選択しました。長押しか Ctrl+C でコピーしてください。'; } }
});
document.addEventListener('input', e => {
  const {q, f, i, act, place} = e.target.dataset, to = e.target.dataset.for;
  if (to) { const x = $('#' + to); if (e.target.value) { x.value = e.target.value; x.dispatchEvent(new Event('input', {bubbles:true})); } fillUsed(); x.focus({preventScroll:true}); return; }
  if (e.target.id === 'who') { S.who = e.target.value; save(); }
  if (act) { S.off = e.target.checked ? S.off.filter(x => x !== act) : [...S.off, act]; save(true); $('#tot').innerHTML = totHtml(result()); }
  if (!q) return;
  if (place) { ((S.a[q] ||= {}).place ||= {})[place] = e.target.value; save(); live(); return; }
  const a = S.a[q] ||= {}, val = f === 'y' ? e.target.value.normalize('NFKC').replace(/\D/g, '') : e.target.value;
  if (i == null) a[f] = val; else { a.list = a.list?.length ? a.list : (STEPS.flatMap(s => s.q.map(x => [`${s.id}.${x.id}`, x])).find(([k]) => k === q)[1].rows || [0]).map(() => ({})); a.list[+i][f] = val; }
  save(); live();
  if (f === 'n') { const id = e.target.id, [si, qi] = q.split('.'), s = STEPS.find(x => x.id === si), c = Object.keys(SAME).find(x => SAME[x] === val), x = a.list?.[+i]; if (q === 'call.work' && c && !x.m) x.m = workOf(c); redraw(s, s.q.find(x => x.id === qi)); live(); $('#' + id).focus({preventScroll:true}); }
  if (f === 'g') { const s = STEPS[S.at - 1], id = e.target.id; redraw(s, s.q.find(x => x.per)); $('#' + id).focus({preventScroll:true}); }
  else if (i != null && f !== 'gm') syncPer(q);
});
document.addEventListener('change', e => { if (e.target.dataset.place || e.target.dataset.f === 'm') fillUsed(); });
setInterval(() => { if (S.at > 0 && S.at < REVIEW && !document.hidden) { S.sec++; if (S.sec % 5 === 0) save(true); } }, 1000);

render();
}
