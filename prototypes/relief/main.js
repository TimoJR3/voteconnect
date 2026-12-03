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
  document.documentElement.dataset.theme = t; localStorage.setItem('relief-theme', t);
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
function getFallback() { return fallbackSVG ??= fetch('fallback.svg').then(r => r.text()); }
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
$('#addr').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#addr-in').value.trim().toLowerCase(); const out = $('#addr-out');
  const hit = q && STREETS.find(([s]) => s.toLowerCase().includes(q) || q.includes(s.toLowerCase().replace('проспект ', '')));
  if (!hit) { out.textContent = 'Такого места в демо-районе нет. Попробуйте «Тарки» или «проспект Акушинского».'; return; }
  const p = byId[hit[1]], pl = (map?.places ?? PLACES)[p.id];
  out.textContent = `Рядом с вами: ${p.title.toLowerCase().startsWith('бесплатные') ? p.title : p.title}. ${mln(p.cost)} млн ₽, ${nf(p.votes)} голосов.`;
  if (story) { addrLock = scrollY; story.setMode('votes'); story.setView(V(pl.x + 16, 16, pl.z - 18), V(pl.x, 1, pl.z)); story.setHover(p.id); }
});

// шаг 2: мини-бюджет
function renderStorySum() {
  const s = spent(); $('#story-meter .meter-fill').style.width = (s / TOTAL) * 100 + '%';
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

// ---------- навигация приложения ----------
const ICON = {
  home: '<path d="M4 11 12 4l8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.5a.5.5 0 0 1-.5-.5Z"/>',
  decide: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  vote: '<circle cx="12" cy="12" r="8"/><path d="m14.8 9.2-1.6 4-4 1.6 1.6-4Z"/>',
  help: '<path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4 4v-4h0A2 2 0 0 1 5 14Z"/><path d="M9.5 9.5h5M9.5 12.2h3"/>',
  me: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1-3.6 4-5.5 7.5-5.5s6.5 1.9 7.5 5.5"/>',
};
const NAV = [
  { id: 'home', name: 'Район', has: 'лента, события и участки, уведомления, поиск' },
  { id: 'decide', name: 'Решения', has: 'бюджет, карта согласия, инициативы, опросы' },
  { id: 'vote', name: 'Выборы', has: 'компас взглядов, кандидаты, обещания, дебаты' },
  { id: 'help', name: 'Помощник', has: 'помощник с памятью, академия, демо-тур' },
  { id: 'me', name: 'Профиль', has: 'приватность, данные, тема и шрифт, QR, кабинеты администрации и кандидата, отчёт' },
];
$$('[data-nav]').forEach((nav) => {
  const act = nav.dataset.active || 'home';
  nav.innerHTML = NAV.map((n) => `<a href="#${n.id}" class="${n.id === act ? 'is-on' : ''}" ${n.id === act ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n.id]}</svg><span>${n.name}</span></a>`).join('');
  nav.addEventListener('click', (e) => e.preventDefault());
});
$('#nav-map').innerHTML = NAV.map((n) => `<li><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n.id]}</svg><b>${n.name}</b><span>${n.has}</span></li>`).join('');

// ---------- главная приложения ----------
const ini = DATA.initiatives[0];
$('#todo').innerHTML = [
  { t: 'Карта согласия', d: `${DATA.consensus.statements.length} утверждений о городе. Ответьте хотя бы на три.`, a: 'Отвечать', icon: 'decide' },
  { t: ini.title, d: `Собрано ${nf(ini.support)} подписей из ${nf(ini.goal)}.`, a: 'Подписать', prog: ini.support / ini.goal, icon: 'decide' },
  { t: 'Компас взглядов', d: '12 вопросов покажут, чьи позиции ближе к вашим.', a: 'Пройти', icon: 'vote' },
].map((x) => `<li><div><b>${x.t}</b><p>${x.d}</p>${x.prog ? `<div class="meter thin"><span class="meter-fill" style="width:${x.prog * 100}%"></span></div>` : ''}</div><a class="btn btn-small btn-ghost" href="#">${x.a}</a></li>`).join('');

const posts = [DATA.feed[2], DATA.feed[1]];
$('#feed').innerHTML = posts.map((p) => {
  const all = Math.min(...p.support) >= 75;
  return `<article class="post"><header><span class="avatar sm">${p.avatar}</span><div><b>${p.author}</b><span class="muted">${p.type === 'candidate' ? 'Кандидат' : 'Житель района'}, ${p.time}</span></div></header>
  <p>${p.text}</p>
  <footer><div class="support" aria-label="Поддержка по группам: ${p.support.map((v, j) => gname[j] + ' ' + v + '%').join(', ')}">${p.support.map((v, j) => `<span class="g${j + 1}" style="--v:${v / 100}"></span>`).join('')}<em>${all ? 'Согласны все группы' : 'Мнения расходятся'}</em></div>
  <span class="muted small">${nf(p.likes)} отметок, ${nf(p.comments)} комментариев</span></footer></article>`;
}).join('');
const mon = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
$('#events').innerHTML = DATA.events.slice(0, 3).map((e) => { const d = new Date(e.date); return `<li><span class="date"><b>${d.getDate()}</b>${mon[d.getMonth()].slice(0, 3)}</span><div><b>${e.title}</b><span class="muted">${e.time}, ${e.place}</span></div></li>`; }).join('');

const homeMap = $('#home-map');
new IntersectionObserver(async ([entry], observer) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  homeMap.innerHTML = await getFallback();
  const svg = $('svg', homeMap);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.removeAttribute('role');
}).observe(homeMap);

// ---------- голосование ----------
const plist = $('#plist');
plist.innerHTML = projects.map((p) => `<li><button class="prow" type="button" data-id="${p.id}" aria-pressed="false">
  <span class="check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 12.5 4 4 8-9"/></svg></span>
  <span class="pt"><b>${p.title}</b><span class="pmeta">${p.place[0].toUpperCase() + p.place.slice(1)}. ${nf(p.votes)} голосов</span><span class="why"></span></span>
  <span class="pcost">${mln(p.cost)}<small> млн ₽</small></span></button></li>`).join('');
plist.addEventListener('click', (e) => { const b = e.target.closest('.prow'); if (b) toggle(b.dataset.id); });
let vote = null;
plist.addEventListener('mouseover', (e) => { const b = e.target.closest('.prow'); if (b && vote) vote.setHover(b.dataset.id); });
plist.addEventListener('mouseleave', () => vote && vote.setHover(null));
plist.addEventListener('focusin', (e) => { const b = e.target.closest('.prow'); if (b && vote) vote.setHover(b.dataset.id); });

function renderVote() {
  const s = spent(), left = TOTAL - s;
  $('#left-num').textContent = mln(left);
  $('#purse-sub').textContent = selected.size ? `из 15 млн ₽. Выбрано ${selected.size} ${plural(selected.size, 'проект', 'проекта', 'проектов')} на ${mln(s)} млн ₽.` : 'из 15 млн ₽. Выберите один или несколько проектов.';
  $('#segbar').innerHTML = projects.filter((p) => selected.has(p.id)).map((p) => `<span style="flex:${p.cost}" title="${p.short}"><em>${p.short}</em></span>`).join('') + `<span class="rest" style="flex:${Math.max(left, 1)}"></span>`;
  $$('.prow').forEach((r) => {
    const p = byId[r.dataset.id], on = selected.has(p.id), over = !on && p.cost > left;
    r.setAttribute('aria-pressed', on); r.classList.toggle('is-over', over);
    r.querySelector('.why').textContent = over ? `Не хватает ${mln(p.cost - left)} млн ₽. Снимите другой проект.` : '';
  });
  $('#bar-count').textContent = selected.size ? `${selected.size} ${plural(selected.size, 'проект', 'проекта', 'проектов')}, ${mln(s)} из 15 млн ₽` : 'Ничего не выбрано';
  $('#bar-fill').style.width = (s / TOTAL) * 100 + '%';
  $('#submit').disabled = !selected.size;
}
listeners.push(renderVote);

const voteHost = $('#vote-map');
function voteView() {
  if (map) return mobileQ.matches ? { pos: V(65, 87, -56), tgt: V(6, 2, 7) } : { pos: V(70, 73, -60), tgt: V(7, 2, 6) };
  return mobileQ.matches ? { pos: V(34, 56, -30), tgt: V(5, 0, -2) } : { pos: V(42, 40, -34), tgt: V(4, 1, -1) };
}
if (GL) {
  vote = createRelief(voteHost, { projects, map, onPick: toggle, maxLabels: mobileQ.matches ? 3 : 8 });
  vote.setMode('budget'); const v = voteView(); vote.setView(v.pos, v.tgt, true);
  reliefs.push(vote); listeners.push(() => vote.setSelected(selected));
  mobileQ.addEventListener('change', () => { const v = voteView(); vote.setView(v.pos, v.tgt, true); });
} else mountFallback(voteHost, toggle);

$$('.vote-tabs [data-vt]').forEach((b) => b.addEventListener('click', () => {
  $$('.vote-tabs [data-vt]').forEach((x) => x.setAttribute('aria-selected', x === b));
  $$('.vt').forEach((v) => (v.hidden = v.dataset.vt !== b.dataset.vt));
}));
const vsum = projects.reduce((s, p) => s + p.votes, 0);
$('#results').innerHTML = [...projects].sort((a, b) => b.votes - a.votes).map((p, i) => `<li class="${i < 4 ? 'win' : ''}"><div><b>${p.short}</b><span>${nf(p.votes)}</span></div><i style="--w:${p.votes / maxV}"></i></li>`).join('');
const ST = { done: 'Готово', progress: 'Строится', contract: 'Подписан договор' };
$('#lastyear').innerHTML = B.lastYear.map((x) => `<li><div><b>${x.title}</b><span class="muted">${ST[x.status]}, ${mln(x.cost)} млн ₽</span></div><div class="meter thin"><span class="meter-fill" style="width:${x.progress}%"></span></div></li>`).join('');

$('#submit').addEventListener('click', () => {
  $('#rc-code').textContent = Math.random().toString(16).slice(2, 5).toUpperCase() + '-' + Math.random().toString(16).slice(2, 5).toUpperCase();
  $('#rc-list').innerHTML = projects.filter((p) => selected.has(p.id)).map((p) => `<li><span>${p.title}</span><b>${mln(p.cost)} млн ₽</b></li>`).join('') + `<li class="total"><span>Итого</span><b>${mln(spent())} из 15 млн ₽</b></li>`;
  $('#receipt').hidden = false; $('#rc-close').focus();
});
$('#rc-close').addEventListener('click', () => { $('#receipt').hidden = true; $('#submit').focus(); });

listeners.forEach((f) => f());
window.__relief = { toggle, selected, story: () => story, vote: () => vote };

// Шапка лендинга уходит, когда начинаются макеты приложения
const topBar = $('.top'), firstMock = $('#app-home');
function syncTop() { topBar.classList.toggle('is-away', firstMock.getBoundingClientRect().top < 80); }
addEventListener('scroll', syncTop, { passive: true }); syncTop();
