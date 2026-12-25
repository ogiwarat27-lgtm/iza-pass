// 幾何学の形だけで描いた絵。色と動きは index.html の「絵」の欄で決める。
// 主役は、大きい半分のハート（親）と小さい半分のハート（子）。寄り添うとひとつのハートになる。
const HALF = 'M0 90 L-64 26 A45.25 45.25 0 0 1 0 -38 Z';
const HEART = 'M0 9 L-8 1 A5.66 5.66 0 0 1 0 -7 A5.66 5.66 0 0 1 8 1 Z';
// gap: 2人の間のひらき（0で触れ合う） ／ cls: join=離れたところから寄り添う
const pairArt = (gap = 0, cls = '') => `<svg class="art pairart ${cls}" viewBox="-112 -112 224 214" style="--d:${gap}px" aria-hidden="true">
  <path class="thread" pathLength="1" d="M-108 97 C-70 97 -45 91 0 91 S70 97 108 97"/>
  <g class="par"><g class="sway"><path class="f-sage" d="${HALF}"/><circle class="f-sage" cx="-38" cy="-78" r="20"/></g></g>
  <g class="chi"><g class="sway"><g transform="translate(0 90) scale(-.74 .74) translate(0 -90)"><path class="f-rose" d="${HALF}"/><circle class="f-rose" cx="-38" cy="-78" r="20"/></g></g></g>
  <g class="spark" transform="translate(34 -72) scale(1.25)"><path class="f-gold" d="${HEART}"/></g></svg>`;

// 年2回×10年＝20回。ひとつだけハートになる
const visitsArt = () => `<svg class="art visits" viewBox="0 0 440 96" role="img" aria-label="20個の丸のうち、1つがハートになっている絵">${Array.from({length:20}, (_, i) => {
  const x = 22 + (i % 10) * 44, y = i < 10 ? 24 : 72, at = `style="--i:${i}"`;
  return i === 6 ? `<g transform="translate(${x} ${y}) scale(2.1)"><path class="f-rose beat" ${at} d="${HEART}"/></g>` : `<circle class="dot" ${at} cx="${x}" cy="${y}" r="11"/>`; }).join('')}</svg>`;

// 章ごとの小さな絵。どれにも小さなハートがひとつある
const heartAt = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="f-rose beat" d="${HEART}"/></g>`;
const MOTIF = {
  bank: `<circle class="f-soft" cx="60" cy="50" r="42"/><circle class="s-gold" cx="48" cy="52" r="25"/><circle class="f-sage" cx="80" cy="60" r="17"/>${heartAt(48, 51, 1.15)}`,
  ins: `<circle class="f-soft" cx="60" cy="50" r="42"/><path class="f-sage" d="M20 52 A40 40 0 0 1 100 52 Z"/><path class="f-ivory" d="M46.5 52 A13.3 40 0 0 1 60 12 A13.3 40 0 0 1 73.5 52 Z" opacity=".28"/><path class="l-sage" d="M60 52 V80 a8 8 0 0 0 16 0"/>${heartAt(38, 71, 1.1)}`,
  med: `<circle class="f-soft" cx="60" cy="50" r="42"/><path class="f-sage" d="M60 90 C30 82 20 60 22 40 C46 42 60 58 60 90 Z"/><path class="f-gold" d="M60 90 C90 82 100 60 98 40 C74 42 60 58 60 90 Z"/>${heartAt(60, 27, 1.7)}`,
  home: `<circle class="f-soft" cx="60" cy="50" r="42"/><path class="f-ivory" d="M32 46 H88 V88 H32 Z"/><path class="f-sage" d="M20 48 L60 14 L100 48 Z"/><path class="f-gold" d="M51 88 V73 a9 9 0 0 1 18 0 V88 Z"/>${heartAt(60, 38, .95)}`,
  pay: `<circle class="f-soft" cx="60" cy="50" r="42"/>${Array.from({length:12}, (_, i) => { const a = (i * 30 - 90) * Math.PI / 180, x = (60 + 32 * Math.cos(a)).toFixed(1), y = (50 + 32 * Math.sin(a)).toFixed(1); return `<circle class="${i % 3 ? 'f-sage' : 'f-gold'}" cx="${x}" cy="${y}" r="${i % 3 ? 4 : 6}"/>`; }).join('')}${heartAt(60, 49, 1.5)}`,
  kin: `<circle class="f-soft" cx="60" cy="50" r="42"/><path class="f-sage" d="M14 88 a21 21 0 0 1 42 0 Z"/><circle class="f-sage" cx="35" cy="52" r="11"/><path class="f-gold" d="M64 88 a21 21 0 0 1 42 0 Z"/><circle class="f-gold" cx="85" cy="52" r="11"/><path class="f-ivory" d="M47 88 a13 13 0 0 1 26 0 Z"/><circle class="f-ivory" cx="60" cy="66" r="7.5"/>${heartAt(60, 27, 1.2)}`,
  call: `<circle class="f-soft" cx="60" cy="50" r="42"/><path class="f-ivory" d="M20 32 H100 V84 H20 Z"/><path class="f-sage" d="M20 32 H100 L60 62 Z"/>${heartAt(60, 60, 1.35)}`,
};
const motif = id => `<svg class="art motif" viewBox="0 0 120 100" aria-hidden="true">${MOTIF[id]}</svg>`;
