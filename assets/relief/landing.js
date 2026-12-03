import { loadTerrain } from './terrain.js';
import { PLACES } from './procedural.js';

const DATA = window.VC_DATA;
const B = DATA.budget, TOTAL = B.total;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const nf = (n) => n.toLocaleString('ru-RU');
const mln = (n) => (n / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobileQ = matchMedia('(max-width: 720px)');

// Проекты из data.js + короткие подписи для карты и связь с утверждениями карты согласия
const SHORT = { b1: 'Светофор у школы', b2: 'Вечерний автобус до Тарки', b3: 'Свет у озера Ак-Гёль', b4: 'Навесы и табло', b6: 'Кружки робототехники', b7: 'Двор на Петра Первого', b5: 'Площадка для собак', b8: 'Велодорожка у Каспия' };
const PLACE = { b1: 'проспект Акушинского', b2: 'Тарки', b3: 'озеро Ак-Гёль', b4: 'проспект Расула Гамзатова', b6: 'все школы района', b7: 'проспект Петра Первого', b5: 'Редукторный посёлок', b8: 'берег Каспия' };
const STMT = { b4: 's8', b6: 's6', b8: 's5' };
const clusters = DATA.consensus.clusters;
const projects = B.projects.map((p) => ({
  ...p, short: SHORT[p.id], place: PLACE[p.id],
  agree: STMT[p.id] ? clusters.map((c) => c.agree[STMT[p.id]]) : null,
  stmt: STMT[p.id] ? DATA.consensus.statements.find((s) => s.id === STMT[p.id]).text : null,
}));
const byId = Object.fromEntries(projects.map((p) => [p.id, p]));

// ---------- состояние выбора (общая для лендинга и макета) ----------
const selected = new Set();
const spent = () => [...selected].reduce((s, id) => s + byId[id].cost, 0);
const listeners = [];
function toggle(id) {
  if (selected.has(id)) selected.delete(id);
  else if (spent() + byId[id].cost <= TOTAL) selected.add(id);
  else { flashOver(id); return; }
  listeners.forEach((f) => f());
}
function flashOver(id) {
  const row = $(`.prow[data-id="${id}"]`); if (!row) return;
  row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake');
}

// ---------- тема ----------
const reliefs = [];
$('#theme-btn').addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('vc-theme', t); } catch (e) { /* приватный режим */ }
  reliefs.forEach((r) => r.setTheme(t));
});

// ---------- заглушка без WebGL ----------
function webglOK() {
  if (new URLSearchParams(location.search).has('nogl')) return false;
  try { return Boolean(document.createElement('canvas').getContext('webgl2')); }
  catch { return false; }
}
const GL = !reduced() && webglOK();
const [createRelief, map] = GL ? await Promise.all([
  import('./relief.js').then(module => module.createRelief),
  loadTerrain(mobileQ.matches).catch(() => null),
]) : [null, null];
let fallbackSVG;
function getFallback() { return fallbackSVG ??= fetch(new URL('fallback.svg', import.meta.url)).then(r => r.text()); }
async function mountFallback(host, onPin) {
  const wrap = document.createElement('div'); wrap.className = 'fallback'; wrap.innerHTML = await getFallback(); host.appendChild(wrap);
  host.dataset.reliefSource = 'svg';
  $$('.fb-pin', wrap).forEach((g) => {
    const p = byId[g.dataset.id]; if (!p) return;
    g.setAttribute('tabindex', onPin ? '0' : '-1'); g.setAttribute('role', onPin ? 'button' : 'img'); g.setAttribute('aria-label', `${p.title}, ${mln(p.cost)} млн ₽`);
    if (onPin) { g.addEventListener('click', () => onPin(p.id)); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPin(p.id); } }); }
  });
  const sync = () => $$('.fb-pin', wrap).forEach((g) => g.classList.toggle('is-sel', selected.has(g.dataset.id)));
  listeners.push(sync); sync();
  return wrap;
}
if (!GL) document.documentElement.classList.add('no-gl');

// ---------- сцена лендинга ----------
const V = (x, y, z) => ({ x, y, z });
const PROCEDURAL_KEYS = {
  desk: [
    { pos: V(40, 30, -44), tgt: V(-1, 0, 4) },      // общий план с моря
    { pos: V(22, 24, -36), tgt: V(2, 0, -9) },      // идеи по городу
    { pos: V(40, 15, 22), tgt: V(1, 2, -3) },       // столбики-цены, хребет слева
    { pos: V(16, 40, -22), tgt: V(6, 0, -4) },      // сверху: три нити
  ],
  mob: [
    { pos: V(41, 48, -46), tgt: V(-2, 0, 6) },
    { pos: V(30, 44, -40), tgt: V(3, 0, -9) },
    { pos: V(50, 30, 26), tgt: V(4, 2, -3) },
    { pos: V(22, 58, -26), tgt: V(8, 0, -4) },
  ],
};
const KEYS = map ? {
  // Первый кадр — наклонный объёмный вид центра: дома, порт и маяки читаются как макет.
  // Общий план всего города — на шаге «идеи».
  desk: [
    { pos: V(74, 54, 46), tgt: V(8, 2, 8), shift: { x: 0.2, y: 0.04 } },
    { pos: V(165, 143, 59), tgt: V(12, 2, 24), shift: { x: 0.2, y: 0.08 } },
    { pos: V(61, 37, 25), tgt: V(3, 3, 6) },
    { pos: V(45, 58, -35), tgt: V(14, 2, 1) },
  ],
  mob: [
    { pos: V(66, 84, 46), tgt: V(8, 2, 8), shift: { x: 0, y: 0.19 } },
    { pos: V(202, 122, -17), tgt: V(12, 2, 16), shift: { x: -0.035, y: 0.12 } },
    { pos: V(55, 60, 35), tgt: V(9, 2, 8) },
    { pos: V(51, 76, -45), tgt: V(14, 2, 1) },
  ],
} : PROCEDURAL_KEYS;
const stage = $('#stage');
let story = null;
// Подписи на карте не заходят под текст: прямоугольники активного шага
function avoidRects() {
  const hr = stage.getBoundingClientRect(); const st = +(stage.dataset.step || 0);
  const els = st === 0 ? ['.hero', '.addr', '.hero-meta'].map((s) => $(s)) : [$(`.step[data-step="${st}"] .card`)];
  return els.filter(Boolean).map((el) => { const r = el.getBoundingClientRect(); return { l: r.left - hr.left - 8, r: r.right - hr.left + 8, t: r.top - hr.top - 8, b: r.bottom - hr.top + 8 }; });
}

function pickStoryPin(id) {
  if (Number(stage.dataset.step) === 2) toggle(id);
  else {
    const p = byId[id];
    $('#addr-out').textContent = `${p.title}. ${mln(p.cost)} млн ₽, ${nf(p.votes)} голосов.`;
  }
}

if (GL) {
  story = createRelief(stage, {
    projects, map, story: true, maxLabels: mobileQ.matches ? 3 : 6, avoid: avoidRects,
    onPick: pickStoryPin,
  });
  reliefs.push(story);
  const k0 = KEYS[mobileQ.matches ? 'mob' : 'desk'][0];
  story.setView(k0.pos, k0.tgt, true, k0.shift);
  story.intro();
  listeners.push(() => story.setSelected(selected));
} else {
  mountFallback(stage, pickStoryPin);
}

const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let addrLock = null;
function onScroll() {
  const sec = $('#story'), r = sec.getBoundingClientRect();
  const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
  const seg = p * 3, i = Math.min(2, Math.floor(seg)), f = ss(0.2, 0.8, seg - i);
  const step = Math.round(seg);
  $$('.step').forEach((el) => el.classList.toggle('is-active', +el.dataset.step === step));
  stage.dataset.step = step;
  if (!story) return;
  if (addrLock !== null && Math.abs(scrollY - addrLock) > 60) { addrLock = null; story.setHover(null); }
  if (addrLock !== null) return;
  const K = KEYS[mobileQ.matches ? 'mob' : 'desk'], a = K[i], b = K[i + 1];
  const pos = V(lerp(a.pos.x, b.pos.x, f), lerp(a.pos.y, b.pos.y, f), lerp(a.pos.z, b.pos.z, f));
  const tgt = V(lerp(a.tgt.x, b.tgt.x, f), lerp(a.tgt.y, b.tgt.y, f), lerp(a.tgt.z, b.tgt.z, f));
  const shift = { x: lerp(a.shift?.x ?? 0, b.shift?.x ?? 0, f), y: lerp(a.shift?.y ?? 0, b.shift?.y ?? 0, f) };
  story.setView(pos, tgt, false, shift);
  story.setMode(['votes', 'ideas', 'cost', 'agree'][step]);
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll);
onScroll();

// поиск адреса
const STREETS = [['проспект Акушинского', 'b1'], ['Тарки', 'b2'], ['озеро Ак-Гёль', 'b3'], ['проспект Расула Гамзатова', 'b4'], ['центр города', 'b6'], ['проспект Петра Первого', 'b7'], ['Редукторный посёлок', 'b5'], ['набережная Каспия', 'b8']];
$('#streets').innerHTML = STREETS.map(([s]) => `<option value="${s}">`).join('');
// Адрес ищется на карте прямо здесь; ссылка «Продолжить с этим адресом» открывает приложение,
// и оно подставит адрес в регистрацию (через sessionStorage, как раньше на главной).
$('#addr').addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = $('#addr-in').value.trim().slice(0, 80), q = raw.toLowerCase(); const out = $('#addr-out'), go = $('#addr-go');
  if (!raw) { out.textContent = 'Введите улицу или район.'; go.hidden = true; $('#addr-in').focus(); return; }
  try { sessionStorage.setItem('vc-addr', raw); } catch (err) { /* приватный режим */ }
  go.hidden = false;
  const hit = STREETS.find(([s]) => s.toLowerCase().includes(q) || q.includes(s.toLowerCase().replace('проспект ', '')));
  if (!hit) { out.textContent = 'Рядом с этим адресом в демо пока нет проектов. В приложении можно предложить свой.'; return; }
  const p = byId[hit[1]], pl = (map?.places ?? PLACES)[p.id];
  out.textContent = `Рядом с вами: ${p.title}. ${mln(p.cost)} млн ₽, ${nf(p.votes)} голосов.`;
  if (story) { addrLock = scrollY; story.setMode('votes'); story.setView(V(pl.x + 16, 16, pl.z - 18), V(pl.x, 1, pl.z)); story.setHover(p.id); }
});

// Число проголосовавших и срок — из данных демо (даты в data.js сдвигаются к сегодняшнему дню)
{
  const end = new Date(B.stages[2].to + 'T00:00:00');
  const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  $('#voters').textContent = nf(B.voters);
  $('#vote-end').textContent = `${end.getDate()} ${MON[end.getMonth()]}`;
}

// шаг 2: мини-бюджет
function renderStorySum() {
  const s = spent(); $('#story-meter .meter-fill').style.width = (s / TOTAL) * 100 + '%';
  $('#story-go').textContent = selected.size ? `Проголосовать за выбранное (${selected.size})` : 'Открыть голосование';
  $('#story-sum').textContent = selected.size ? `Выбрано: ${selected.size} ${plural(selected.size, 'проект', 'проекта', 'проектов')} на ${mln(s)} млн ₽. Осталось ${mln(TOTAL - s)} млн ₽.` : 'Нажмите на столбик на карте, чтобы попробовать.';
}
listeners.push(renderStorySum);
function plural(n, a, b, c) { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 10 || h >= 20) ? b : c; }

// шаг 3: согласие
const gname = clusters.map((c) => c.short);
$('#agree-list').innerHTML = ['b4', 'b8'].map((id) => {
  const p = byId[id]; const all = Math.min(...p.agree) > 0.6;
  return `<li><p><b>${p.short}</b> <span class="verdict ${all ? 'ok' : 'split'}">${all ? 'согласны все' : 'делит район'}</span></p>
  <div class="trio">${p.agree.map((v, j) => `<span class="bar g${j + 1}" style="--v:${v}" title="${gname[j]}"><i></i><em>${Math.round(v * 100)}%</em></span>`).join('')}</div></li>`;
}).join('');

// администрации
const A = DATA.admin;
$('#admin-facts').innerHTML = [
  [nf(B.voters), 'жителей проголосовали'], [B.duplicatesBlocked, 'повторных голосов отсеяно'],
  [A.impact.firstTime + '%', 'участвуют впервые'], [A.impact.offline, `голосов приняли ${A.impact.offlinePoints} офлайн-пункта`],
].map(([n, t]) => `<div><dt>${n}</dt><dd>${t}</dd></div>`).join('');
const maxV = Math.max(...projects.map((p) => p.votes));
$('#report-chart').innerHTML = [...projects].sort((a, b) => b.votes - a.votes).slice(0, 5).map((p) =>
  `<div class="rc-row"><span>${p.short}</span><i style="--w:${p.votes / maxV}"></i><b>${nf(p.votes)}</b></div>`).join('');

// ---------- переходы в приложение ----------
// Проекты, выбранные на карте, и адрес передаём через sessionStorage, а не в адресе страницы:
// так они не попадают в логи сервера и историю браузера. Приложение само проверяет данные.
const keep = (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* приватный режим: просто откроется приложение */ } };
$('#story-go').addEventListener('click', () => keep('vc-pb-picks', JSON.stringify([...selected])));
$('#hero-go').addEventListener('click', () => { if (selected.size) keep('vc-pb-picks', JSON.stringify([...selected])); });

listeners.forEach((f) => f());
window.__relief = { toggle, selected, story: () => story };
