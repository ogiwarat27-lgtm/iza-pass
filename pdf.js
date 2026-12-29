// 手がかりシートをA4のPDFにする。文字は画像ではなくテキストとして埋め込む。
let fontCache;
async function loadFonts() {
  const b64 = async u => {
    const r = await fetch(u); if (!r.ok) throw new Error('font ' + r.status);
    const blob = await r.blob();
    return new Promise((ok, ng) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.onerror = ng; f.readAsDataURL(blob); });
  };
  return fontCache ||= Promise.all(['NotoSansJP-Regular.ttf', 'NotoSansJP-Bold.ttf', 'NotoSerifJP-Medium-jis1.ttf'].map(b64)).catch(e => { fontCache = null; throw e; });
}

async function makePdf(R) {
  R = JSON.parse(JSON.stringify(R).replace(/\u301c/g, '\uff5e').replace(/\u2212/g, '\uff0d'));   // 埋め込みフォントにない波ダッシュとマイナスを、同じ形の文字に置き換える
  const [reg, bold, min] = await loadFonts();
  const d = new jspdf.jsPDF({unit:'mm', format:'a4', compress:true});
  d.addFileToVFS('r.ttf', reg); d.addFont('r.ttf', 'biz', 'normal');
  d.addFileToVFS('b.ttf', bold); d.addFont('b.ttf', 'biz', 'bold');
  d.addFileToVFS('m.ttf', min); d.addFont('m.ttf', 'mincho', 'normal');
  d.setProperties({title:'いざの手がかりシート'});
  const L = 16, W = 178, BOT = 280, NAVY = '#526B5C', INK = '#303630', SUB = '#686d66', ORG = '#7a6439', LINE = '#dcd9d0';
  let y = 0;
  const font = (s, b, c) => { d.setFont('biz', b ? 'bold' : 'normal'); d.setFontSize(s); d.setTextColor(c || INK); };
  const mincho = (s, c) => { d.setFont('mincho', 'normal'); d.setFontSize(s); d.setTextColor(c); };
  const wrap = (s, w) => {
    const out = []; let l = '';
    for (const ch of String(s)) {
      if (ch === '\n') { out.push(l); l = ''; continue; }
      if (d.getTextWidth(l + ch) > w && l) {
        if ('、。）」』・ー％'.includes(ch)) { l += ch; continue; }   // 行頭禁則はぶら下げ
        let carry = ''; if ('（「『'.includes(l.slice(-1))) { carry = l.slice(-1); l = l.slice(0, -1); }
        const m = l.match(/[0-9,A-Za-z.@_+\-]+$/); if (m && /[0-9,A-Za-z.@_+\-]/.test(ch) && m[0].length < l.length) { carry = m[0]; l = l.slice(0, -m[0].length); }
        out.push(l); l = carry + ch;
      } else l += ch;
    }
    if (l) out.push(l); return out;
  };
  const need = h => { if (y + h > BOT) { d.addPage(); y = 18; } };
  const text = (s, {x = L, w = W, size = 9.5, b, c, lh = 1.55} = {}) => {
    font(size, b, c); const step = size * .3528 * lh;
    for (const l of wrap(s, w)) { if (y + step > BOT + 4) { d.addPage(); y = 18; font(size, b, c); } d.text(l, x, y + size * .3528); y += step; }
  };
  const height = (s, size, w, b) => { font(size, b); return wrap(s, w).length * size * .3528 * 1.55; };
  const h2 = (s, sub) => { need(28); mincho(14, NAVY); d.text(s, L, y + 5); if (sub) { font(8.5, 0, SUB); d.text(sub, L + W, y + 5, {align:'right'}); } d.setDrawColor(NAVY); d.setLineWidth(.35); d.line(L, y + 8, L + W, y + 8); y += 12; };
  const link = g => { if (!g.url) return; font(8, 0, '#526B5C'); need(5); d.textWithLink(`${g.src}　${g.url}`, L + 7, y + 2.8, {url:g.url}); y += 4.4; };

  // 1枚目：手がかり
  mincho(21, NAVY); d.text('いざの手がかりシート', L, 18);
  font(9, 0, SUB); d.text(`${R.who ? R.who + '　' : ''}作成日 ${R.date}`, L + W, 13, {align:'right'}); d.text('全部は書いてありません。探す時の出発点です。', L + W, 18, {align:'right'});
  y = 25;
  // 使い方。窓口一覧のページ番号は、一覧の位置が決まってから書き込む
  mincho(12, NAVY); d.text('家族の方へ：この紙の使い方', L, y + 4); y += 7;
  const how = (n, s) => { const y0 = y; text(`${n}.`, {size:9.5, b:1, c:NAVY}); y = y0; text(s, {x:L + 6, w:W - 6, size:9.5}); y += .6; };
  how(1, R.first ? '下の「連絡先と置き場所」に書いてある人と、勤め先・団体に連絡します。' : 'まず、身近な家族に知らせます（連絡先は、まだ書かれていません）。');
  how(2, '銀行や保険など、会社の名前が書いてある項目は、その会社に連絡します。必要な手続きは、窓口で教えてもらえます。');
  const how3 = y, step3 = p => how(3, `「要確認」「未記入」の項目は、書いてある手がかりや置き場所から探します。見つからない時は、${p}ページからの「いざの時に使える窓口」に相談します。`);
  y += height(`「要確認」「未記入」の項目は、書いてある手がかりや置き場所から探します。見つからない時は、0ページからの「いざの時に使える窓口」に相談します。`, 9.5, W - 6) + 2.6;
  for (const s of [R.sections.at(-1), R.sections.at(-2), ...R.sections.slice(0, -2)]) {
    need(24); mincho(12, NAVY); d.text(s.name, L, y + 4); font(8.5, 0, SUB); d.text(s.fu, L + W, y + 4, {align:'right'});
    y += 6; d.setDrawColor(NAVY); d.setLineWidth(.3); d.line(L, y, L + W, y); y += 1.5;
    for (const r of s.rows) {
      const val = r.state === 'maybe' ? `要確認${r.text ? '　' + r.text : ''}` : r.state === 'blank' ? '未記入' : r.text;
      const places = (r.places || []).map(p => {
        const name = `${p.name}（任意）`; font(8, 0, SUB); const x = L + 68 + d.getTextWidth(name); font(9, 0, INK);
        return {name, x, lines:p.text ? wrap(p.text, L + W - x) : ['']};
      }), ph = places.reduce((n, p) => n + p.lines.length, 0) * 6.6;
      const h = ph + Math.max(height(r.label, 8.5, 60), height(val, 9, 112, r.state === 'maybe')) + .8;
      need(h); const y0 = y;
      text(r.label, {w:60, size:8.5, c:SUB}); y = y0;
      text(val, {x:L + 65, w:112, size:9, b:r.state === 'maybe', c:r.state === 'maybe' ? ORG : r.state === 'blank' ? SUB : INK});
      // 置き場所：記入済みなら文字、空欄なら手書き用の下線
      let by = y0 + h - ph + 4.3;
      for (const p of places) {
        font(8, 0, SUB); d.text(p.name, L + 65, by);
        for (const l of p.lines) {
          if (l) { font(9, 0, INK); d.text(l, p.x, by); }
          d.setDrawColor(SUB); d.setLineWidth(.15); d.setLineDashPattern([.6, .6], 0); d.line(p.x, by + 1.2, L + W, by + 1.2); d.setLineDashPattern([], 0); by += 6.6;
        }
      }
      y = y0 + h; d.setDrawColor(LINE); d.setLineWidth(.15); d.line(L, y - .3, L + W, y - .3); y += .4;
    }
    y += 2.2;
  }

  // 家族へ
  y += 6; if (y > 190) { d.addPage(); y = 18; }
  h2('家族の方へ：いざの時に使える窓口', `制度の条件・費用は${CHECKED}時点`);
  { const y0 = y, p = d.getNumberOfPages(); d.setPage(1); y = how3; step3(p); d.setPage(p); y = y0; }
  for (const g of R.iza) {
    need(12 + height(g.b, 9, W - 7) + (g.cost || g.limit ? 5 : 0) + (g.url ? 4.4 : 0));   // 出典だけが次のページに送られないようにする
    d.setFillColor(ORG); d.circle(L + 2, y + 2, 1.2, 'F');
    text(g.t, {x:L + 7, w:W - 7, size:10.5, b:1}); text(`使う時：${g.cond}`, {x:L + 7, w:W - 7, size:8.5, b:1, c:ORG});
    text(g.b, {x:L + 7, w:W - 7, size:9});
    const m = [g.cost && `費用：${g.cost}`, g.limit && `目安：${g.limit}`].filter(Boolean).join('　'); if (m) text(m, {x:L + 7, w:W - 7, size:8.5, c:SUB});
    link(g); y += 3;
  }

  // 本人へ
  y += 3; if (y > 215) { d.addPage(); y = 18; }
  const gains = g => g.gains.map(([l, t]) => `${l}：${t}`).join('\n');   // 家族への効果
  const item = (g, right) => {
    need(13 + height(g.b, 9, W - 7) + (g.gains ? height(gains(g), 8.5, W - 7) : g.loss ? 5 : 0));
    d.setDrawColor(NAVY); d.setLineWidth(.25); d.rect(L, y + .5, 3.4, 3.4);
    text(g.t, {x:L + 7, w:W - 7, size:10, b:1}); text(right, {x:L + 7, w:W - 7, size:8.8, c:ORG}); text(g.b, {x:L + 7, w:W - 7, size:8.8});
    if (g.gains) text(gains(g), {x:L + 7, w:W - 7, size:8.5, c:ORG});
    if (g.loss && !g.gains) text(`減らせる負担：${g.loss}`, {x:L + 7, w:W - 7, size:8.5, c:ORG});
    if (g.ask) text(`相談先：${g.ask}`, {x:L + 7, w:W - 7, size:8.3, c:SUB}); link(g); y += 1.5;
  };
  h2('ご本人へ：今週の3つ', R.total && `あわせて　かける時間${R.weekTime}ほど → ${R.total}の削減`);
  for (const g of R.week) item(g, `かける時間${g.time}ほど${g.fx || g.loss ? '' : ` → ${g.effect}の削減`}`);
  text('このシートの置き場所を、家族の1人に伝えてください。「削減」は、家族が探す時間と払う費用が減る見込みで、仮の前提による試算です。', {size:8, c:SUB}); y += 3;
  if (R.more.length) {
    h2('もっとしっかり準備したい人向け', '家族への効果が大きい順');
    for (const g of R.more.slice(0, 3)) item(g, `かける時間${g.time}ほど`);
    if (R.more.length > 3) { need(24); text('このほかに', {size:9.5, b:1}); y += 1; }
    for (const g of R.more.slice(3)) {
      need(6 + height(gains(g), 8.3, W - 7)); d.setDrawColor(NAVY); d.setLineWidth(.25); d.rect(L, y + .5, 3, 3);
      text(g.t, {x:L + 7, w:W - 7, size:9, b:1}); text(gains(g), {x:L + 7, w:W - 7, size:8.3, c:ORG}); y += 1.2;
    }
  }
  const n = d.getNumberOfPages();
  for (let i = 1; i <= n; i++) { d.setPage(i); font(7.5, 0, SUB); d.text('いざ準備パス（仮称）　授業用プロトタイプで作成。医療・法律・税務の助言ではありません。', L, 290); d.text(`${i} / ${n}`, L + W, 290, {align:'right'}); }
  return d.output('blob');
}
