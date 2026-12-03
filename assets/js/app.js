/* «Махачкала решает» — приложение (vanilla JS, без сборки). */
(function () {
  "use strict";
  const D = window.VC_DATA;
  const { ic } = window.VCIcons;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const { esc, cleanHTML, csvCell } = window.VCSanitize;
  const fmt = (n) => n.toLocaleString("ru-RU");
  const cand = (id) => D.candidates.find((c) => c.id === id);
  const topic = (id) => D.topics.find((t) => t.id === id);
  const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  const MONTHS_NOM = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
  const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2.5c-6.1 0-11 4.8-11 10.8C5 21.2 16 29.5 16 29.5s11-8.3 11-16.2C27 7.3 22.1 2.5 16 2.5z" fill="var(--brand)"/><path d="M10.8 13.6l3.6 3.6 7-7.2" stroke="#fff" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${esc(D.name)}</span>`;
  const photo = (id, w = 900) => `assets/img/${String(id).replace(/[^\w-]/g, "")}-${w >= 1000 ? 1200 : 700}.jpg`;   // фото хранятся локально (Unsplash License)
  const topicName = (id) => (topic(id) || { name: "" }).name;
  const AVA_BG = ["e2efe6", "f3e3c7", "dbe4f3", "f1d6d3", "ece3f5", "e8e2d6"];
  const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
  function ava(name, cls = "", seed) {
    const s = seed || name, bg = AVA_BG[hash(s) % AVA_BG.length];
    const key = hash(s).toString(36), known = (window.VC_AVATARS || []).includes(key);   // аватары только локальные, имя никуда не уходит
    return `<span class="avatar ${cls}">${esc(initials(name))}${known ? `<img src="assets/avatars/${key}.svg" alt="" loading="lazy">` : ""}</span>`;
  }

  document.addEventListener("error", (e) => { if (e.target.tagName === "IMG" && e.target.closest(".avatar")) e.target.remove(); }, true);

  /* ---------- Состояние (только в браузере пользователя) ---------- */
  const KEY = "voteconnect-demo-v2";
  const DEMO_STREET = "проспект Петра Первого";
  const defaults = () => ({
    compass: {}, weights: {}, consensus: {}, polls: {}, likes: {}, supported: {}, academy: {}, badges: {}, xp: 0,
    going: {}, posts: [], args: [], myInitiatives: [], comments: {}, commentLikes: {}, answered: {}, readNotifs: {},
    privacy: { views: "me", activity: "friends", matches: "me" }, profile: null, memory: [], chat: [], pb: { picks: [], submitted: false, receipt: "" },
    forget: {}, consents: {}
  });
  // Сохранённые данные проверяются по типам: испорченное или устаревшее поле заменяется значением по умолчанию,
  // а не роняет экран. Берутся только известные ключи — лишние (в том числе __proto__) отбрасываются.
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  function normalize(o) {
    const d = defaults();
    // В сокращённом демо те же ID могут обозначать другие проекты.
    if (!isObj(o) || o.scenario === "makhachkala") return d;
    Object.keys(d).forEach((k) => {
      const v = o[k], dv = d[k];
      if (k === "profile") d.profile = isObj(v) ? v : null;
      else if (Array.isArray(dv)) { if (Array.isArray(v)) d[k] = v.filter(isObj); }
      else if (isObj(dv)) { if (isObj(v)) d[k] = v; }
      else if (typeof v === typeof dv) d[k] = v;
    });
    d.pb = { ...defaults().pb, ...d.pb }; if (!Array.isArray(d.pb.picks)) d.pb.picks = []; d.pb.receipt = String(d.pb.receipt || "");
    d.privacy = { ...defaults().privacy, ...d.privacy };
    Object.keys(d.compass).forEach((i) => { if (!(i in D.compass) || ![-2, -1, 0, 1, 2].includes(d.compass[i])) delete d.compass[i]; });
    d.posts = d.posts.map((p) => ({ ...p, id: String(p.id), text: String(p.text || ""), author: String(p.author || ""), likes: +p.likes || 0, comments: +p.comments || 0, support: Array.isArray(p.support) && p.support.length === 3 ? p.support.map((x) => +x || 0) : undefined }));
    d.myInitiatives = d.myInitiatives.map((i) => ({ ...i, id: String(i.id), support: +i.support || 0, goal: +i.goal || 1000, responses: +i.responses || 0 }));
    d.memory = d.memory.filter((m) => ["fact", "preference", "opinion", "event"].includes(m.type) && typeof m.key === "string")
      .map((m) => ({ ...m, value: String(m.value), conf: typeof m.conf === "number" ? m.conf : 0.9 }));
    const P = d.profile;
    if (P) {
      P.name = String(P.name || "Гость"); P.street = P.street ? String(P.street) : "";
      P.district = !P.district || P.district === "Северный округ" || /избирательный/.test(P.district) ? D.district : String(P.district);
      if (P.demo === true && P.street === "Садовая") P.street = DEMO_STREET;
      P.interests = Array.isArray(P.interests) ? P.interests.filter((t) => topic(t)) : [];
    }
    return d;
  }
  let S = defaults();
  try {
    if (/[?&]reset=1/.test(location.search)) localStorage.removeItem(KEY);
    const raw = localStorage.getItem(KEY); if (raw) S = normalize(JSON.parse(raw));
  } catch (e) { /* приватный режим или повреждённые данные */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } };
  const myName = () => (S.profile && S.profile.name) || "Гость";

  function toast(msg) {
    const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
    $("#toasts").appendChild(t); setTimeout(() => t.remove(), 2800);
  }
  const addXP = (n) => { S.xp += n; save(); };
  function award(id) {
    if (S.badges[id]) return;
    S.badges[id] = true; addXP(25);
    toast(`Новый значок: «${D.badges.find((x) => x.id === id).name}»`);
  }
  const level = () => Math.floor(S.xp / 100) + 1;
  let timers = [];
  const clearTimers = () => { timers.forEach(clearInterval); timers = []; };

  /* ---------- Каркас ---------- */
  $$("[data-logo]").forEach((el) => (el.innerHTML = LOGO));
  const daysLeft = Math.max(0, Math.ceil((new Date(D.election.date + "T08:00:00") - new Date()) / 864e5));
  const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? b : c);
  const voteDaysLeft = Math.max(0, Math.round((new Date(D.budget.stages[2].to + "T23:59:59") - new Date()) / 864e5));
  const headerMenu = $("#header-menu");
  const theme = () => document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  // Крупный шрифт — для старшего поколения и слабовидящих; хранится только на устройстве.
  const bigFont = () => document.documentElement.dataset.size === "lg";
  try { if (localStorage.getItem("vc-font") === "lg") document.documentElement.dataset.size = "lg"; } catch (e) { /* ignore */ }
  function refreshShell() {
    const unread = D.notifications.filter((n) => !S.readNotifs[n.id]).length;
    $("#bellDot").hidden = !unread; $("#bellDot").textContent = unread;
    $("#meAva").innerHTML = ava(myName(), "sm me");
    $("#districtName").textContent = ((S.profile && S.profile.district) || D.district).split(" ")[0];
    $(".hdr [data-theme-toggle]").setAttribute("aria-pressed", String(theme() === "dark"));
  }
  const pageHead = (title, sub = "", extra = "") => `<div class="page-head"><div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div><span class="spacer"></span>${extra}</div>`;

  /* ---------- Карта согласия: геометрия и группа пользователя ---------- */
  const G = D.consensus.clusters;
  function userPos() {
    const v = S.consensus; let x = 0, y = 0, n = 0;
    D.consensus.statements.forEach((s) => { if (v[s.id] === 1 || v[s.id] === -1) { x += v[s.id] * s.load[0]; y += v[s.id] * s.load[1]; n++; } });
    return n ? { x: Math.max(-1, Math.min(1, x / n * 1.25)), y: Math.max(-1, Math.min(1, y / n * 1.25)) } : null;
  }
  function nearestIdx(p) {
    let best = 0, bd = 9;
    G.forEach((c, i) => { const d = Math.hypot(c.center[0] - p.x, c.center[1] - p.y); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  const myGroup = () => { const p = userPos(); return p ? nearestIdx(p) : 1; };

  /* ---------- Поддержка по группам ---------- */
  function support(sup) {
    const agrees = Math.min(...sup) >= 70;
    const label = agrees ? "Согласны все" : "Мнения расходятся";
    const details = sup.map((v, i) => `${G[i].short} ${v}%`).join(", ");
    return `<div class="support${agrees ? " agreed" : ""}" role="img" aria-label="${esc(label + ". " + details)}" title="${esc(details)}">
      <span class="support-bars" aria-hidden="true">${sup.map((v) => `<span style="height:${Math.max(0, Math.min(100, v))}%"></span>`).join("")}</span>
      ${label}
    </div>`;
  }
  const mediaImg = (id, w, eager) => `<img src="${photo(id, w)}" alt="" loading="${eager ? "eager" : "lazy"}">`;

  /* ---------- Компас: расчёт ---------- */
  const compassDone = () => Object.keys(S.compass).length >= Math.ceil(D.compass.length * 0.6);
  function matches() {
    return D.candidates.map((c) => {
      let dist = 0, max = 0;
      D.compass.forEach((st, i) => {
        const u = S.compass[i]; if (u === undefined || u === null) return;
        const w = S.weights[i] ? 2 : 1; dist += w * Math.abs(u - c.positions[i]); max += w * 4;
      });
      return { c, pct: max ? Math.round((1 - dist / max) * 100) : 0 };
    }).sort((a, b) => b.pct - a.pct);
  }
  const POS = { "-2": ["Против", "bad"], "-1": ["Скорее против", "bad"], "0": ["Нейтрально", ""], "1": ["Скорее за", "ok"], "2": ["За", "ok"] };
  const posChip = (v) => (v === undefined || v === null) ? `<span class="chip pos">—</span>` : `<span class="chip pos ${POS[v][1]}">${POS[v][0]}</span>`;
  const COMPASS_PHOTO = { transport: "1780866701554-254dcf3fac8e", "eco-n": "1683144651287-f00e40a97199", eco: "1789062665477-b58eb89a22b6", digital: "1714931773030-5d57ca092d77",
    housing: "1714931773030-5d57ca092d77", social: "1777529178036-18e4a92ec0b6", edu: "1608487583634-0f31766e4cb1", health: "1777529178036-18e4a92ec0b6" };

  const views = {}, binders = {};
  const RUDE = ["идиот", "дурак", "туп", "бред", "заткнись", "дебил", "клоун"];
  const isRude = (s) => RUDE.some((w) => s.toLowerCase().includes(w));

  /* ================= ЛЕНТА ================= */
  let feedSort = "all", composerOpen = false;
  const openThreads = {};
  const allPosts = () => [...S.posts, ...D.feed];
  function blindSpot() {
    const g = myGroup();
    return allPosts().filter((p) => p.support && p.support[g] < 55 && Math.max(...p.support.filter((_, i) => i !== g)) >= 70);
  }
  views.feed = () => {
    const posts = allPosts();
    const blind = blindSpot();
    const list = feedSort === "all" ? [...posts].sort((a, b) => Math.min(...(b.support || [50])) - Math.min(...(a.support || [50])))
      : feedSort === "blind" ? blind : posts;
    const g = myGroup(), spent = budgetSpent();
    const closest = compassDone() ? matches()[0] : null;
    const initiative = D.initiatives.find(i => i.support < i.goal);
    const signatures = initiative.support + Number(Boolean(S.supported[initiative.id]));
    const budgetYear = B.title.match(/\b\d{4}\b/)?.[0] ?? "";
    return `<section class="district-board" aria-labelledby="district-budget-title">
      <div class="district-map relief-map" id="district-map" aria-hidden="true"></div>
      <div class="district-board-copy">
        <p class="district-kicker">Сейчас в районе</p>
        <div class="page-head"><div><h1 id="district-budget-title">Голосование за бюджет ${esc(budgetYear)}</h1>
          <p class="sub">${esc(D.city)}, ${esc(D.region)} · демо</p></div></div>
        <p id="countdown">До конца голосования <b>${voteDaysLeft} ${plural(voteDaysLeft, "день", "дня", "дней")}</b>.</p>
        <p>${S.pb.submitted ? "Ваш голос учтён." : S.pb.picks.length ? `В корзине ${S.pb.picks.length} ${plural(S.pb.picks.length, "проект", "проекта", "проектов")} на ${rub(spent)}.` : "Вы ещё не выбрали проекты."}</p>
        <div class="bar" aria-hidden="true"><span style="width:${spent / B.total * 100}%"></span></div>
        <a class="btn" href="#/budget">${S.pb.submitted ? "Открыть бюджет" : "Выбрать проекты"}</a>
      </div>
    </section>
    <div class="district-columns feed">
      <section class="district-actions" aria-labelledby="district-actions-title"><h2 id="district-actions-title">Ваш голос нужен</h2>
        <ul class="district-tasks">
          <li><div><h3>Карта согласия</h3><p>${D.consensus.statements.length} утверждений о городе.</p></div><a class="btn ghost small" href="#/consensus">Отвечать</a></li>
          <li><div><h3>${esc(initiative.title)}</h3><p>${fmt(signatures)} из ${fmt(initiative.goal)} подписей</p>
            <div class="bar" aria-hidden="true"><span style="width:${Math.min(100, signatures / initiative.goal * 100)}%"></span></div></div>
            <a class="btn ghost small" href="#/initiatives">${S.supported[initiative.id] ? "Открыть" : "Подписать"}</a></li>
          <li><div><h3>Компас взглядов</h3><p>${closest ? `${esc(closest.c.name)} · совпадение ${closest.pct}%` : `${D.compass.length} вопросов о жизни района.`}</p></div><a class="btn ghost small" href="#/compass">${closest ? "Результаты" : "Пройти"}</a></li>
        </ul>
      </section>
      <section class="feed-stream" aria-labelledby="district-feed-title"><h2 id="district-feed-title">Лента района</h2>
      ${composerOpen ? `<div class="composer-open">
        <div class="composer">${ava(myName())}<label for="postText">Что происходит в районе?</label></div>
        <textarea id="postText" maxlength="500"></textarea>
        <div class="composer-controls">
          <select id="postTopic" aria-label="Тема публикации"><option value="">Без темы</option>${D.topics.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select>
          <div class="row"><button class="btn ghost small" id="postCancel">Отмена</button><button class="btn small" id="postBtn">Опубликовать</button></div>
        </div>
        <div class="small muted" id="toneHint" role="status"></div>
      </div>` : `<div class="composer">${ava(myName())}<button id="composeBtn">Что происходит в районе? ${ic("pen")}</button></div>`}
      <div class="seg" role="group" aria-label="Порядок ленты">
        <button data-sort="all" class="${feedSort === "all" ? "active" : ""}" aria-pressed="${feedSort === "all"}" title="Сначала то, что поддерживают все группы">Для всех</button>
        <button data-sort="new" class="${feedSort === "new" ? "active" : ""}" aria-pressed="${feedSort === "new"}">Новое</button>
        <button data-sort="blind" class="${feedSort === "blind" ? "active" : ""}" aria-pressed="${feedSort === "blind"}">Слепое пятно <span class="n">${blind.length}</span></button>
      </div>
      ${feedSort === "blind" ? `<div class="info">${ic("info")}<span>Это обсуждают другие группы, но почти не видит ваша — «${esc(G[g].short)}».${userPos() ? "" : ` Группа уточнится после <a href="#/consensus">Карты согласия</a>.`}</span></div>` : ""}
      ${list.map((p, i) => postCard(p, i)).join("") || `<p class="empty">Здесь пока пусто</p>`}
    </section>
    <aside class="district-events" aria-labelledby="district-events-title"><h2 id="district-events-title">Скоро</h2>
      ${upcoming(3)}
    </aside></div>`;
  };
  function postCard(p, idx = 9) {
    const c = p.candidate ? cand(p.candidate) : null, t = p.topic ? topic(p.topic) : null, liked = S.likes[p.id];
    const cmCount = p.comments + (S.comments[p.id] || []).length;
    const expanded = !!openThreads[p.id];
    const meta = [c ? `Кандидат · ${D.parties[c.party].name}` : p.type === "official" ? "Официальный аккаунт" : "Житель района", p.time, t?.name];
    const note = p.note ? `<div class="note${p.flagged ? " bad" : ""}"><b>${p.flagged ? "Ложная информация" : "Контекст от жителей"}</b>${esc(String(p.note).replace(/^(Контекст от сообщества|Ложная информация)\.?:?\s*/, ""))}</div>` : "";
    return `<article class="post${p.flagged ? " flagged" : ""}">
      <header class="post-head">${p.type === "official" ? `<span class="avatar post-official">${ic("shield")}</span>` : ava(p.author, "", c ? c.id : p.author)}
        <div><div class="name">${c ? `<a href="#/candidate/${esc(c.id)}">${esc(p.author)}</a>` : esc(p.author)}${c && c.verified ? ` <span class="vmark" title="Личность подтверждена">${ic("check")}</span>` : ""}</div>
        <div class="meta">${esc(meta.filter(Boolean).join(" · "))}</div></div>
      </header>
      ${p.flagged ? note : ""}
      <p class="post-text">${esc(p.text)}</p>
      ${p.verified ? `<p class="post-source">${ic("check")} ${esc(p.verified)}</p>` : ""}
      ${p.photo ? `<figure class="post-media">${mediaImg(p.photo, 1200, idx < 2)}</figure>` : ""}
      ${p.flagged ? "" : note}
      <footer class="post-footer">
        ${p.support && !p.flagged ? support(p.support) : ""}
        <div class="post-actions">
          <button data-like="${esc(p.id)}" class="${liked ? "on" : ""}" aria-pressed="${!!liked}" aria-label="Нравится: ${fmt(p.likes + (liked ? 1 : 0))}">${ic(liked ? "heartOn" : "heart")} ${fmt(p.likes + (liked ? 1 : 0))}</button>
          <button data-cm="${esc(p.id)}" aria-expanded="${expanded}" aria-label="Комментарии: ${fmt(cmCount)}">${ic("comment")} ${fmt(cmCount)}</button>
          <button data-share="${esc(p.id)}" aria-label="Поделиться" title="Поделиться">${ic("share")} <span>Поделиться</span></button>
          ${!p.flagged ? `<button data-note="${esc(p.id)}" title="Добавить контекст с источником" aria-label="Добавить контекст с источником">${ic("pen")}</button>` : ""}
        </div>
      </footer>
      ${expanded ? threadHTML(p) : ""}
    </article>`;
  }
  function threadHTML(p) {
    const list = [...(D.comments[p.id] || []), ...(S.comments[p.id] || [])];
    return `<div class="thread">
      ${list.map((c, i) => {
        const k = p.id + ":" + i, liked = S.commentLikes[k], cc = c.candidate ? cand(c.candidate) : null;
        return `<div class="comment">${ava(c.author, "sm", cc ? cc.id : c.author)}<div class="bubble"><b>${esc(c.author)}</b>${cc ? ` <span class="muted small">· кандидат</span>` : ""}
          <div>${esc(c.text)}</div><button class="link-btn ${liked ? "on" : ""}" data-cl="${esc(k)}" aria-label="Нравится: ${c.likes + (liked ? 1 : 0)}">${ic(liked ? "heartOn" : "heart")} ${c.likes + (liked ? 1 : 0)}</button></div></div>`;
      }).join("")}
      <div class="comment">${ava(myName(), "sm")}<div style="flex:1;display:flex;gap:8px"><input class="cm-input" data-ci="${esc(p.id)}" aria-label="Ваш ответ" placeholder="Ответить…" maxlength="300"><button class="btn small" data-cs="${esc(p.id)}" aria-label="Отправить">${ic("send")}</button></div></div>
    </div>`;
  }
  binders.feed = () => {
    mountDistrictMap();
    const renderAndRestore = (selector) => { render(); $(selector)?.focus({ preventScroll: true }); };
    const cb = $("#composeBtn"); if (cb) cb.addEventListener("click", () => { composerOpen = true; render(); $("#postText").focus(); });
    const ta = $("#postText");
    if (ta) {
      ta.addEventListener("input", () => { $("#toneHint").textContent = isRude(ta.value) ? "Похоже на оскорбление — переформулируете?" : ""; });
      $("#postCancel").addEventListener("click", () => { composerOpen = false; renderAndRestore("#composeBtn"); });
      $("#postBtn").addEventListener("click", () => {
        const text = ta.value.trim();
        if (text.length < 5) return toast("Напишите чуть подробнее");
        if (isRude(text)) return toast("Давайте обсуждать идеи, а не людей");
        S.posts.unshift({ id: "u" + Date.now(), type: "citizen", author: myName(), time: "только что", text, topic: $("#postTopic").value || null, verified: null, likes: 0, comments: 0 });
        composerOpen = false; save(); addXP(5); feedSort = "new"; renderAndRestore("[data-sort=new]"); toast("Опубликовано");
      });
    }
    $$("[data-sort]").forEach((b) => b.addEventListener("click", () => {
      feedSort = b.dataset.sort; renderAndRestore(`[data-sort="${feedSort}"]`);
    }));
    $$("[data-like]").forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.like; S.likes[id] = !S.likes[id]; save(); renderAndRestore(`[data-like="${CSS.escape(id)}"]`);
    }));
    $$("[data-share]").forEach((b) => b.addEventListener("click", async () => {
      const url = location.href.split("#")[0] + "#/feed";
      try { await navigator.clipboard.writeText(url); toast("Ссылка скопирована"); } catch (e) { toast(url); }
    }));
    $$("[data-note]").forEach((b) => b.addEventListener("click", () => toast("Контекст появится, когда его одобрят разные группы")));
    $$("[data-cm]").forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.cm, escapedId = CSS.escape(id);
      openThreads[id] = !openThreads[id];
      if (openThreads[id]) { render(); $(`[data-ci="${escapedId}"]`)?.focus(); }
      else renderAndRestore(`[data-cm="${escapedId}"]`);
    }));
    $$("[data-cl]").forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.cl; S.commentLikes[id] = !S.commentLikes[id]; save(); renderAndRestore(`[data-cl="${CSS.escape(id)}"]`);
    }));
    const send = (id) => {
      const inp = $(`[data-ci="${CSS.escape(id)}"]`), text = inp.value.trim(); if (text.length < 2) return;
      if (isRude(text)) return toast("Похоже на оскорбление — переформулируйте");
      (S.comments[id] = S.comments[id] || []).push({ author: myName(), text, likes: 0 });
      save(); addXP(2); render(); const n = $(`[data-ci="${CSS.escape(id)}"]`); if (n) n.focus();
    };
    $$("[data-cs]").forEach((b) => b.addEventListener("click", () => send(b.dataset.cs)));
    $$("[data-ci]").forEach((i) => i.addEventListener("keydown", (e) => { if (e.key === "Enter") send(i.dataset.ci); }));
  };

  /* ================= КОМПАС ================= */
  let cq = 0;
  views.compass = (arg) => {
    const n = D.compass.length;
    if (!S.consents.views) return compassConsent();
    if (cq >= n && !Object.keys(S.compass).length) return pageHead("Компас взглядов", "Ответов нет") + `
      <div class="card" style="max-width:640px"><h3>Вы пропустили все вопросы</h3><p class="muted">Без ответов совпадение с кандидатами не посчитать.</p>
        <a class="btn" href="#/compass/retake" id="retake">Пройти заново</a></div>`;
    if (cq >= n || (cq === 0 && compassDone() && arg !== "retake")) return compassResults();
    const st = D.compass[cq], cur = S.compass[cq];
    return pageHead("Компас взглядов", `Вопрос ${cq + 1} из ${n}`) + `
      <div class="progress"><span style="width:${cq / n * 100}%"></span></div>
      <div class="card q-card fade-in">
        <img class="q-photo" src="${photo(COMPASS_PHOTO[st.topic], 1000)}" alt="">
        <div class="q-in"><div class="q-step">${esc(topicName(st.topic))}</div>
          <div class="q-text">${esc(st.text)}</div>
          <div class="answers">${[[2, "Полностью за"], [1, "Скорее за"], [0, "Не знаю"], [-1, "Скорее против"], [-2, "Полностью против"]].map(([v, l]) => `<button data-ans="${v}" class="${cur === v ? "sel" : ""}" aria-pressed="${cur === v}">${l}</button>`).join("")}</div>
          <div class="row" style="margin-top:14px">
            <label class="row small" style="gap:8px"><input type="checkbox" id="imp" ${S.weights[cq] ? "checked" : ""}> Для меня это важно</label>
            <span class="spacer"></span>${cq > 0 ? `<button class="btn ghost small" id="prevQ">Назад</button>` : ""}<button class="btn ghost small" id="skipQ">Пропустить</button></div>
        </div>
      </div>
      <div class="info" style="margin-top:12px;max-width:640px">${ic("lock")}<span>Ответы остаются на вашем устройстве.</span></div>`;
  };
  // Отдельное согласие: ответы Компаса — политические взгляды, особая категория персональных данных (ст. 10 152-ФЗ).
  function compassConsent() {
    return pageHead("Компас взглядов", "12 вопросов о жизни района") + `
      <div class="card q-card consent-card fade-in" style="max-width:640px"><div class="q-in">
        <div class="q-step">${ic("lock")} Отдельное согласие</div>
        <h2 style="margin:6px 0 10px">Сначала — о ваших данных</h2>
        <p>Ответы Компаса показывают ваши политические взгляды. Закон относит их к особой категории персональных данных, поэтому мы спрашиваем отдельно.</p>
        <ul class="consent-list">
          <li>Ответы хранятся и считаются только на этом устройстве — на сервер они не отправляются.</li>
          <li>Их не видят другие жители, кандидаты и администрация.</li>
          <li>Согласие можно отозвать в профиле — ответы удалятся сразу.</li>
        </ul>
        <div class="row" style="margin-top:16px"><button class="btn" id="cmpAgree">Согласен, начать</button><a class="btn ghost" href="#/feed">Не сейчас</a></div>
        <p class="small muted" style="margin:12px 0 0">Подробнее — в <a href="privacy.html" target="_blank" rel="noopener">условиях обработки данных</a>.</p>
      </div></div>`;
  }
  function compassResults() {
    const m = matches();
    return pageHead("Ваши совпадения", `Учтено ответов: ${Object.keys(S.compass).length} из ${D.compass.length}`, `<a class="btn ghost small" href="#/compass/retake" id="retake">Пройти заново</a>`) + `
    <div class="layout"><div class="stack">
      <div class="card pad0">${m.map((x) => `<a class="match-row" href="#/candidate/${esc(x.c.id)}">${ava(x.c.name, "lg", x.c.id)}
        <div><b>${esc(x.c.name)}</b><div class="small muted"><i class="party-dot" style="background:${esc(D.parties[x.c.party].color)}"></i>${esc(D.parties[x.c.party].name)}</div>
        <div class="bar"><span style="width:${x.pct}%"></span></div></div><div class="pct">${x.pct}%</div></a>`).join("")}</div>
      <div class="card"><h3>Вы и ${esc(m[0].c.name.split(" ")[0])}</h3>
        <div style="overflow-x:auto"><table class="diff-table"><thead><tr><th></th><th>Вы</th><th>${esc(m[0].c.name.split(" ")[0])}</th></tr></thead><tbody>
        ${D.compass.map((st, i) => `<tr><td>${esc(st.text)}</td><td>${posChip(S.compass[i])}</td><td>${posChip(m[0].c.positions[i])}</td></tr>`).join("")}</tbody></table></div></div>
    </div>
    <aside class="rail"><div class="card"><h3>Дальше</h3><div class="stack" style="gap:8px">
      <a class="btn soft" href="#/promises">Проверить обещания</a><a class="btn soft" href="#/calendar">Сходить на дебаты</a><a class="btn soft" href="#/candidate/${m[0].c.id}">Задать вопрос</a></div></div></aside></div>`;
  }
  binders.compass = () => {
    const ag = $("#cmpAgree"); if (ag) ag.addEventListener("click", () => { S.consents.views = todayISO; save(); toast("Согласие сохранено на этом устройстве"); render(); });
    const r = $("#retake");
    if (r) r.addEventListener("click", (e) => { e.preventDefault(); cq = 0; S.compass = {}; S.weights = {}; save(); location.hash = "#/compass/retake"; });
    const next = () => { cq++; if (cq >= D.compass.length) { if (compassDone()) award("compass"); location.hash = "#/compass"; } render(); };
    $$("[data-ans]").forEach((b) => b.addEventListener("click", () => { S.compass[cq] = Number(b.dataset.ans); S.weights[cq] = $("#imp").checked; save(); next(); }));
    const skip = $("#skipQ"); if (skip) skip.addEventListener("click", () => { delete S.compass[cq]; save(); next(); });
    const prev = $("#prevQ"); if (prev) prev.addEventListener("click", () => { cq--; render(); });
  };

  /* ================= КАРТА СОГЛАСИЯ ================= */
  function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }
  let crowd = null;
  const crowdCount = D.admin.active30;   // демо-число; раньше оно «росло» само — это выглядело как настоящая активность
  function makeCrowd() {
    const r = rng(42), pts = [];
    G.forEach((cl, ci) => { for (let i = 0; i < cl.size; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 0.33; pts.push({ x: cl.center[0] + Math.cos(a) * d, y: cl.center[1] + Math.sin(a) * d * 0.85, c: ci }); } });
    return pts;
  }
  const MW = 540, MH = 400, sx = (x) => MW / 2 + x * MW * 0.42, sy = (y) => MH / 2 - y * MH * 0.42;
  function cmapSVG() {
    const up = userPos();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    return `<svg class="cmap" viewBox="0 0 ${MW} ${MH}" role="img" aria-label="Карта мнений участников">
      ${G.map((c, i) => `<ellipse cx="${sx(c.center[0])}" cy="${sy(c.center[1])}" rx="${MW * 0.17}" ry="${MH * 0.15}" fill="var(--c${i + 1})" opacity=".1"/>
        <text x="${sx(c.center[0])}" y="${sy(c.center[1]) - MH * 0.16}" text-anchor="middle" font-size="13" font-weight="700" fill="var(--text)">${esc(c.short)}</text>`).join("")}
      <g id="crowd">${crowd.map((p) => `<circle cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="4" fill="var(--c${p.c + 1})" opacity=".8"/>`).join("")}</g>
      ${up ? `<circle cx="${sx(up.x)}" cy="${sy(up.y)}" r="16" fill="var(--text)" opacity=".12">${reduced ? "" : '<animate attributeName="r" values="10;20;10" dur="2s" repeatCount="indefinite"/>'}</circle>
        <circle cx="${sx(up.x)}" cy="${sy(up.y)}" r="8" fill="var(--text)" stroke="var(--surface)" stroke-width="2.5"/>
        <text x="${sx(up.x)}" y="${sy(up.y) + 26}" text-anchor="middle" font-size="13" font-weight="700" fill="var(--text)">Вы</text>` : ""}
    </svg>`;
  }
  views.consensus = () => {
    if (!crowd) crowd = makeCrowd();
    const C = D.consensus, up = userPos();
    const common = C.statements.filter((s) => G.every((c) => c.agree[s.id] >= 0.7));
    const divisive = C.statements.map((s) => { const v = G.map((c) => c.agree[s.id]); return { s, gap: Math.max(...v) - Math.min(...v) }; }).filter((x) => x.gap >= 0.6).sort((a, b) => b.gap - a.gap);
    const bars = (s) => `<div class="cluster-bars" title="Доля «за» в каждой группе">${G.map((c, i) => `<span style="height:${Math.max(3, c.agree[s.id] * 32)}px;background:var(--c${i + 1})"></span>`).join("")}</div>`;
    return pageHead("Карта согласия", esc(C.question), `<span class="chip" title="Демо-данные: участники вымышлены">${fmt(crowdCount)} участников · демо</span>`) + `
    <div class="layout wide"><div class="stack">
      <div class="card">${cmapSVG()}
        <div class="legend" style="margin-top:12px">${G.map((c, i) => `<span><i style="background:var(--c${i + 1})"></i>${esc(c.label.replace(/[«»]/g, ""))}</span>`).join("")}</div>
        ${up ? `<p class="small" style="margin:10px 0 0">Вы ближе к группе «${esc(G[nearestIdx(up)].short)}».</p>` : ""}</div>
      <div class="card"><h3>Ваше мнение</h3>
        ${C.statements.map((s) => { const v = S.consensus[s.id]; return `<div class="vote-row"><div>${esc(s.text)}</div><div class="vote-btns">
          <button data-cv="${esc(s.id)}:1" class="${v === 1 ? "sel a" : ""}" aria-pressed="${v === 1}">За</button><button data-cv="${esc(s.id)}:-1" class="${v === -1 ? "sel d" : ""}" aria-pressed="${v === -1}">Против</button><button data-cv="${esc(s.id)}:0" class="${v === 0 ? "sel p" : ""}" aria-pressed="${v === 0}">Пропуск</button></div></div>`; }).join("")}</div>
    </div>
    <aside class="rail">
      <div class="card" id="commonCard"><h3>С чем согласны все</h3>
        ${common.map((s) => `<div class="row" style="flex-wrap:nowrap;padding:8px 0;border-bottom:1px solid var(--border)"><div class="small" style="flex:1">${esc(s.text)}</div>${bars(s)}</div>`).join("")}</div>
      <div class="card"><h3>Где расходятся</h3>
        ${divisive.map((x) => `<div class="row" style="flex-wrap:nowrap;padding:8px 0;border-bottom:1px solid var(--border)"><div class="small" style="flex:1">${esc(x.s.text)}</div>${bars(x.s)}</div>`).join("")}</div>
    </aside></div>`;
  };
  binders.consensus = () => {
    $$("[data-cv]").forEach((b) => b.addEventListener("click", () => { const [id, v] = b.dataset.cv.split(":"); S.consensus[id] = Number(v); save(); award("consensus"); render(); }));
  };

  /* ================= ОПРОСЫ ================= */
  const pollVotes = D.polls.map((p) => p.votes.slice());
  views.polls = () => pageHead("Опросы", "Результаты видны после голосования", `<span class="chip">Голосование открыто</span>`) + `
    <div class="grid two">${D.polls.map((p, pi) => {
      const silent = p.election && daysLeft <= 5, mine = silent ? undefined : S.polls[p.id], votes = pollVotes[pi].map((v, i) => v + (mine === i ? 1 : 0)), total = votes.reduce((a, b) => a + b, 0);
      if (silent) return `<div class="card"><h3>${esc(p.text)}</h3><p class="small muted">Результаты скрыты: за 5 дней до голосования их публикация запрещена (ст. 46 67-ФЗ).</p></div>`;
      return `<div class="card" data-poll="${pi}"><h3>${esc(p.text)}</h3>
        ${p.options.map((o, i) => `<button class="poll-opt ${mine === i ? "mine" : ""}" data-pv="${pi}:${i}">
          <span class="fill" style="width:${mine !== undefined ? (votes[i] / total * 100).toFixed(1) : 0}%"></span><span>${esc(o)}</span><span data-pct>${mine !== undefined ? Math.round(votes[i] / total * 100) + "%" : ""}</span></button>`).join("")}
        <div class="small muted" data-total>${mine !== undefined ? `${fmt(total)} голосов` : "Один человек — один голос"}</div>${p.election ? `<p class="small muted" style="margin:8px 0 0">Демо-опрос «${esc(D.name)}», онлайн, участники платформы округа № 7, ${MONTHS_NOM[TODAY.getMonth()].toLowerCase()} ${TODAY.getFullYear()}, опрошено ${fmt(total)} чел. Вопрос — как в заголовке. Выборка не случайная и не репрезентативна: результаты нельзя переносить на всех избирателей округа, статистическая погрешность для такой выборки не рассчитывается. Заказчик и организатор в демо — «${esc(D.name)}».</p>` : ""}</div>`;
    }).join("")}</div>`;
  binders.polls = () => {
    $$("[data-pv]").forEach((b) => b.addEventListener("click", () => {
      const [pi, i] = b.dataset.pv.split(":").map(Number), id = D.polls[pi].id; if (S.polls[id] !== undefined) return;
      S.polls[id] = i; save(); addXP(3); render();
    }));
  };

  /* ================= КАНДИДАТЫ ================= */
  let candTopic = "";
  views.candidates = () => {
    const m = compassDone() ? Object.fromEntries(matches().map((x) => [x.c.id, x.pct])) : null;
    const list = D.candidates.filter((c) => !candTopic || c.focus.includes(candTopic));
    return pageHead("Кандидаты", `${esc(D.election.title)} · ${esc(D.electionDistrict)} · ${esc(D.election.label)}, через ${daysLeft} ${plural(daysLeft, "день", "дня", "дней")}`) + `
    <div class="seg" style="margin-bottom:14px"><button data-ct="" class="${!candTopic ? "active" : ""}">Все</button>${D.topics.map((t) => `<button data-ct="${esc(t.id)}" class="${candTopic === t.id ? "active" : ""}">${esc(t.name)}</button>`).join("")}</div>
    <div class="grid three">${list.map((c) => `<a class="card cand-card" href="#/candidate/${esc(c.id)}" style="color:inherit;text-decoration:none">
      <div class="row">${ava(c.name, "lg", c.id)}<div style="flex:1;min-width:0"><b>${esc(c.name)}</b><div class="small muted"><i class="party-dot" style="background:${esc(D.parties[c.party].color)}"></i>${esc(D.parties[c.party].name)}</div></div>
      ${m ? `<b style="color:var(--primary);font-size:20px">${m[c.id]}%</b>` : ""}</div>
      <div class="small">${esc(c.role)}</div>
      <div class="small muted">Отвечает на ${c.responseRate}% вопросов</div></a>`).join("")}</div>`;
  };
  binders.candidates = () => $$("[data-ct]").forEach((b) => b.addEventListener("click", () => { candTopic = b.dataset.ct; render(); }));

  const QA = {
    lebedeva: [["Что вы сделаете для маршрута до Тарки?", "Выделенная полоса на проспекте Акушинского и открытый GPS-мониторинг маршрута."]],
    vorontsov: [["Почему развязку исключили из бюджета?", "Бюджет 2026 года сокращён на 12%. Проект готов, добиваемся включения в 2027 год."]],
    sokolova: [["Кто будет содержать новый парк?", "Попечительский совет жителей и отдельная строка в бюджете района."]],
    orlov: [["Не будет ли дыры в бюджете?", "Выпадающие доходы компенсирует рост числа предприятий за два года."]],
    kuznetsov: [["Где взять врачей на вечерние приёмы?", "Часть смен готовы взять ординаторы медуниверситета."]]
  };
  const CAND_COVER = { lebedeva: "1714931773030-5d57ca092d77", vorontsov: "1683144651287-f00e40a97199", sokolova: "1789062665477-b58eb89a22b6", orlov: "1780866701554-254dcf3fac8e", kuznetsov: "1777529178036-18e4a92ec0b6" };
  views.candidate = (id) => {
    const c = cand(id); if (!c) return views.candidates();
    const pr = D.promises.filter((p) => p.who === id), ev = D.events.filter((e) => e.org === c.name), my = compassDone() ? matches().find((x) => x.c.id === id) : null;
    return `<div class="layout"><div class="stack">
      <div class="card pad0"><div class="cover"><img src="${photo(CAND_COVER[id], 1200)}" alt=""></div>
        <div class="card-in"><div class="row" style="align-items:flex-end">${ava(c.name, "xl ring", c.id)}<span class="spacer"></span>
          <button class="btn ${S.going["f-" + id] ? "ghost" : ""} small" id="followBtn">${S.going["f-" + id] ? "Вы подписаны" : "Подписаться"}</button></div>
          <h1 style="margin:12px 0 2px">${esc(c.name)} ${c.verified ? `<span class="vmark" title="Личность подтверждена">${ic("check")}</span>` : ""}</h1>
          <div class="muted"><i class="party-dot" style="background:${esc(D.parties[c.party].color)}"></i>${esc(D.parties[c.party].name)} · ${esc(c.role)}</div>
          <p style="margin:12px 0 0">${esc(c.bio)}</p>
          <div class="row" style="margin-top:12px">${my ? `<span class="chip on">Совпадение ${my.pct}%</span>` : ""}<span class="chip">Отвечает на ${c.responseRate}% вопросов</span></div></div></div>
      <div class="card"><h3>Вопросы жителей</h3>
        ${(QA[id] || []).map(([q, a]) => `<div class="arg"><b>${esc(q)}</b><div style="margin-top:6px">${esc(a)}</div></div>`).join("")}
        <div class="ask"><input id="qText" placeholder="Ваш вопрос кандидату"><button class="btn" id="askBtn">Спросить</button></div></div>
      <div class="card"><h3>Позиции</h3><div style="overflow-x:auto"><table class="diff-table"><tbody>
        ${D.compass.map((st, i) => `<tr><td>${esc(st.text)}</td><td>${posChip(c.positions[i])}</td></tr>`).join("")}</tbody></table></div></div>
    </div>
    <aside class="rail">
      <div class="card"><h3>Обещания</h3>${pr.length ? pr.map(promiseRow).join("") : `<p class="small muted">Первые выборы — обещаний прошлых созывов нет.</p>`}</div>
      <div class="card"><h3>События</h3>${ev.length ? ev.map(eventRow).join("") : `<p class="small muted">Пока нет.</p>`}</div>
    </aside></div>`;
  };
  binders.candidate = (id) => {
    if (!cand(id)) return binders.candidates();   // неизвестный кандидат: показан список, нужны его обработчики
    $("#followBtn").addEventListener("click", () => { S.going["f-" + id] = !S.going["f-" + id]; save(); render(); });
    $("#askBtn").addEventListener("click", () => {
      const q = $("#qText").value.trim(); if (q.length < 8) return toast("Сформулируйте вопрос подробнее");
      if (isRude(q)) return toast("Похоже на оскорбление — переформулируйте");
      $("#qText").value = ""; addXP(5); toast("Вопрос отправлен. Жители могут его поддержать");
    });
    bindEventButtons();
  };

  /* ================= ОБЕЩАНИЯ ================= */
  const ST = { done: ["Выполнено", "ok"], progress: ["В процессе", "warn"], broken: ["Не выполнено", "bad"] };
  function promiseRow(p) {
    const c = cand(p.who);
    return `<div class="promise"><div><b>${esc(p.text)}</b><div class="small muted">${esc(c.name)} · ${esc(p.date)} · ${esc(p.source)}</div></div>
      <span class="chip ${ST[p.status][1]}">${ST[p.status][0]}</span>
      <div class="bar" style="grid-column:1/-1"><span style="width:${p.progress}%;background:var(--${ST[p.status][1]})"></span></div></div>`;
  }
  views.promises = () => {
    const cnt = (s) => D.promises.filter((p) => p.status === s).length;
    return pageHead("Обещания", "Статус меняется только со ссылкой на документ") + `
      <div class="grid three" style="margin-bottom:14px;max-width:760px">${[["done", "Выполнено"], ["progress", "В процессе"], ["broken", "Не выполнено"]].map(([k, l]) => `<div class="card kpi"><div class="lbl">${l}</div><div class="kpi-val" style="color:var(--${ST[k][1]})">${cnt(k)}</div></div>`).join("")}</div>
      <div class="card" style="max-width:760px">${D.promises.map(promiseRow).join("")}</div>`;
  };

  /* ================= СОБЫТИЯ ================= */
  const TODAY = new Date(), pad = (n) => String(n).padStart(2, "0");
  const todayISO = `${TODAY.getFullYear()}-${pad(TODAY.getMonth() + 1)}-${pad(TODAY.getDate())}`;
  // Месяц календаря — порядковый номер «год × 12 + месяц»: события демо могут переходить через Новый год.
  const monthNo = (iso) => { const [y, m] = iso.split("-").map(Number); return y * 12 + m - 1; };
  const EV_MONTHS = D.events.map((e) => monthNo(e.date)), CAL_MIN = Math.min(...EV_MONTHS), CAL_MAX = Math.max(...EV_MONTHS);
  let calMonth = Math.min(CAL_MAX, Math.max(CAL_MIN, monthNo(todayISO)));
  function eventRow(e) {
    const d = new Date(e.date + "T00:00:00"), i = D.events.indexOf(e);
    return `<div class="event-item"><div class="event-date"><b>${d.getDate()}</b><small>${MONTHS[d.getMonth()].slice(0, 3)}</small></div>
      <div><b>${esc(e.title)}</b><div class="small muted">${esc(e.time)} · ${esc(e.place)}</div></div>
      <div class="row" style="gap:4px;flex-wrap:nowrap"><button class="btn small ${S.going["e" + i] ? "" : "ghost"}" data-go-ev="${i}">${S.going["e" + i] ? "Иду" : "Пойду"}</button><button class="icon-btn" data-ics="${i}" title="В календарь">${ic("download")}</button></div></div>`;
  }
  function upcoming(n) {
    const events = D.events.filter(e => e.date >= todayISO)
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)).slice(0, n);
    return `${events.length ? `<ul>${events.map((e) => `<li><b>${esc(e.title)}</b>
      <span class="feed-detail">${dShort(e.date)}, ${esc(e.time)}</span></li>`).join("")}</ul>` : ""}
      <a class="rail-link" href="#/calendar">Все события и поиск участка</a>`;
  }
  views.calendar = () => {
    const y = Math.floor(calMonth / 12), mo = calMonth % 12, first = new Date(y, mo, 1), days = new Date(y, mo + 1, 0).getDate(), off = (first.getDay() + 6) % 7, cells = [];
    for (let i = 0; i < off; i++) cells.push(`<div class="day empty"></div>`);
    for (let d = 1; d <= days; d++) {
      const iso = `${y}-${pad(mo + 1)}-${pad(d)}`, evs = D.events.filter((e) => e.date === iso);
      cells.push(`<div class="day ${iso === todayISO ? "today" : ""}"><span class="n">${d}</span>${evs.map((e) => `<button class="ev ev-${esc(e.type)}" data-ev="${D.events.indexOf(e)}" title="${esc(e.title)}">${esc(e.title)}</button>`).join("")}</div>`);
    }
    const monthEvents = D.events.filter((e) => monthNo(e.date) === calMonth);
    return pageHead("События", "Встречи, дебаты и важные даты") + `
    <div class="layout wide"><div class="stack">
      <div class="card"><div class="row" style="margin-bottom:12px"><button class="icon-btn" id="calPrev" ${calMonth <= CAL_MIN ? "disabled" : ""} aria-label="Назад" style="transform:scaleX(-1)">${ic("chevron")}</button>
        <h3 style="margin:0;min-width:120px;text-align:center">${MONTHS_NOM[mo]}${y !== TODAY.getFullYear() ? " " + y : ""}</h3><button class="icon-btn" id="calNext" ${calMonth >= CAL_MAX ? "disabled" : ""} aria-label="Вперёд">${ic("chevron")}</button>
        <span class="spacer"></span><div class="legend">${["Важно", "Дебаты", "Встреча", "Обучение", "Акция"].map((t) => `<span><i class="ev-${t}"></i>${t}</span>`).join("")}</div></div>
        <div class="cal">${["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((d) => `<div class="dow">${d}</div>`).join("")}${cells.join("")}</div></div>
      <div class="card">${monthEvents.map(eventRow).join("") || `<p class="muted">Нет событий.</p>`}</div>
    </div>
    <aside class="rail"><div class="card"><h3>Где мой участок?</h3>
      <div class="ask" style="margin:0"><input id="street" placeholder="Улица" value="${esc((S.profile && S.profile.street) || "")}"><button class="btn" id="findBtn">Найти</button></div>
      <div id="station" class="small" style="margin-top:10px"></div></div></aside></div>`;
  };
  // Участки в демо вымышлены. Ответ всегда помечен как демо и ведёт к официальному сервису ЦИК,
  // чтобы реальный человек, введя свою улицу, не принял выдуманный адрес за настоящий.
  const CIK_URL = "https://www.cikrf.ru/";
  function stationFor(s) { return { num: 700 + (s.length * 7) % 40, school: (s.length % 20) + 1, house: (s.length * 3) % 50 + 1 }; }
  // Календарь в формате iCalendar (RFC 5545): DTSTAMP обязателен, запятые и точки с запятой в тексте экранируются.
  const icsText = (v) => String(v).replace(/[\\;,]/g, (c) => "\\" + c).replace(/\r?\n/g, "\\n");
  function downloadICS(e) {
    const dt = e.date.replace(/-/g, "") + "T" + e.time.replace(":", "") + "00", stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//VoteConnect//RU", "BEGIN:VEVENT", `UID:${dt}-${Math.random().toString(36).slice(2)}@voteconnect`, `DTSTAMP:${stamp}`,
      `DTSTART:${dt}`, `SUMMARY:${icsText(e.title)}`, `LOCATION:${icsText(e.place)}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" })); a.download = "voteconnect-event.ics"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000); award("planner");
  }
  function bindEventButtons() {
    $$("[data-go-ev]").forEach((b) => b.addEventListener("click", () => { const k = "e" + b.dataset.goEv; S.going[k] = !S.going[k]; save(); if (S.going[k]) toast("Напомним за день"); render(); }));
    $$("[data-ics]").forEach((b) => b.addEventListener("click", () => downloadICS(D.events[b.dataset.ics])));
  }
  binders.calendar = () => {
    $("#calPrev").addEventListener("click", () => { calMonth = Math.max(CAL_MIN, calMonth - 1); render(); });
    $("#calNext").addEventListener("click", () => { calMonth = Math.min(CAL_MAX, calMonth + 1); render(); });
    $$("[data-ev]").forEach((b) => b.addEventListener("click", () => { const e = D.events[b.dataset.ev]; toast(`${e.title} · ${e.time}, ${e.place}`); }));
    const find = () => { const s = $("#street").value.trim(); if (!s) return; const st = stationFor(s);
      $("#station").innerHTML = `<div class="arg"><span class="chip warn">Демо</span><br><b>Участок № ${st.num}</b> · школа № ${st.school}<br>
        <span class="muted">Город и участки в демо вымышлены. Настоящий участок — в сервисе «Найди свой избирательный участок» на <a href="${CIK_URL}" target="_blank" rel="noopener noreferrer">сайте ЦИК России</a>.</span></div>`; };
    $("#findBtn").addEventListener("click", find); $("#street").addEventListener("keydown", (e) => { if (e.key === "Enter") find(); });
    bindEventButtons();
  };

  /* ================= ГРУППЫ И ДЕБАТЫ ================= */
  const GROUP_PHOTO = { eco: "1789062665477-b58eb89a22b6", transport: "1632276536839-84cad7fd03b0", "eco-n": "1683144651287-f00e40a97199", edu: "1608487583634-0f31766e4cb1", health: "1777529178036-18e4a92ec0b6", digital: "1714931773030-5d57ca092d77" };
  views.groups = () => pageHead("Группы и дебаты", "Чтобы возразить, сначала перескажите позицию другой стороны") + `
    <div class="grid three">${D.groups.map((g) => `<a class="card init-card" href="#/group/${esc(g.id)}" style="color:inherit;text-decoration:none">
      <img src="${photo(GROUP_PHOTO[g.topic], 600)}" alt="" loading="lazy"><div class="in"><h3>${esc(g.name)}</h3><div class="small muted">${esc(g.desc)}</div>
      <div class="row"><span class="chip">${fmt(g.members)} участников</span>${g.id === D.debate.group ? `<span class="chip on">Идут дебаты</span>` : ""}</div></div></a>`).join("")}</div>`;
  views.group = (id) => {
    const g = D.groups.find((x) => x.id === id); if (!g) return views.groups();
    const db = D.debate, mine = S.args.filter((a) => a.group === id), isDeb = g.id === db.group;
    const argHTML = (a) => `<div class="arg fade-in"><div class="row"><b>${esc(a.author)}</b><span class="spacer"></span><span class="small muted">${ic("thumb")} ${a.score}</span></div>
      <div style="margin-top:6px">${esc(a.text)}</div><div class="understood">Понял(а) другую сторону так: ${esc(a.understood)}</div></div>`;
    return pageHead(esc(g.name), `${fmt(g.members)} участников`, `<a class="btn ghost small" href="#/groups">Все группы</a>`) + `
    <div class="card" style="margin-bottom:14px"><div class="small muted">Дебаты недели</div><h2 style="margin:4px 0 14px">${esc(isDeb ? db.thesis : "Какие три проблемы решить в первую очередь?")}</h2>
      <div class="debate"><div class="col-pro"><h3>За</h3>${(isDeb ? db.pro : []).concat(mine.filter((a) => a.side === "pro")).map(argHTML).join("") || `<p class="small muted">Будьте первым.</p>`}</div>
      <div class="col-contra"><h3>Против</h3>${(isDeb ? db.contra : []).concat(mine.filter((a) => a.side === "contra")).map(argHTML).join("") || `<p class="small muted">Будьте первым.</p>`}</div></div></div>
    <div class="card" style="max-width:720px"><h3>Ваш аргумент</h3><div class="stack" style="gap:12px">
      <label class="field">Сторона<select id="side"><option value="pro">За</option><option value="contra">Против</option></select></label>
      <label class="field">Как вы понимаете позицию другой стороны?<textarea id="und" placeholder="Они считают, что…"></textarea></label>
      <label class="field">Ваш аргумент<textarea id="argt" placeholder="Факты, опыт, источники"></textarea></label>
      <div class="row"><span class="small muted" id="argHint"></span><span class="spacer"></span><button class="btn" id="argBtn" disabled>Опубликовать</button></div></div></div>`;
  };
  binders.group = (id) => {
    if (!D.groups.find((x) => x.id === id)) return;
    const und = $("#und"), argt = $("#argt"), btn = $("#argBtn"), hint = $("#argHint");
    const check = () => {
      const rude = isRude(und.value + " " + argt.value), n = und.value.trim().length;
      btn.disabled = n < 20 || argt.value.trim().length < 10 || rude;
      hint.textContent = rude ? "Обсуждаем идеи, а не людей" : n < 20 ? `Сначала позиция другой стороны: ${n}/20` : "Готово";
    };
    und.addEventListener("input", check); argt.addEventListener("input", check); check();
    btn.addEventListener("click", () => { S.args.push({ group: id, side: $("#side").value, author: myName(), text: argt.value.trim(), understood: und.value.trim(), score: 1 }); save(); addXP(10); award("bridge"); render(); });
  };

  /* ================= ИНИЦИАТИВЫ (редактор Yoopta) ================= */
  let initForm = false, editorHandle = null;
  const TEMPLATE = "<h3>Проблема</h3><p></p><h3>Решение</h3><p></p><h3>Кто должен сделать</h3><p></p>";
  function loadEditor() {
    if (window.VCEditor) return Promise.resolve(window.VCEditor);
    return new Promise((ok, fail) => { const s = document.createElement("script"); s.src = "assets/js/editor.bundle.js"; s.onload = () => ok(window.VCEditor); s.onerror = fail; document.head.appendChild(s); });
  }
  views.initiatives = () => {
    const all = [...S.myInitiatives, ...D.initiatives];
    return pageHead("Инициативы", "Набрали порог — кандидаты отвечают публично за 14 дней", initForm ? "" : `<button class="btn" id="newInit">${ic("plus")} Предложить</button>`) + `
    ${initForm ? `<div class="card" style="max-width:760px;margin-bottom:14px"><h3>Новая инициатива</h3><div class="stack" style="gap:12px">
      <label class="field">Название<input id="inTitle" maxlength="80" placeholder="Коротко и конкретно"></label>
      <label class="field">Тема<select id="inTopic">${D.topics.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select></label>
      <div><div class="editor-box" id="editorBox"><p class="muted small">Загружаем редактор…</p></div>
        <div class="editor-hint">Редактор Yoopta: выделите текст для форматирования, <kbd>/</kbd> — вставить блок.</div></div>
      <div class="row"><span class="spacer"></span><button class="btn ghost" id="inCancel">Отмена</button><button class="btn" id="inBtn">Опубликовать</button></div></div></div>` : ""}
    <div class="grid three">${all.map((i) => {
      const sup = i.support + (S.supported[i.id] ? 1 : 0), reached = sup >= i.goal;
      return `<div class="card init-card fade-in ${reached ? "reached" : ""}">${i.photo ? `<img src="${photo(i.photo, 700)}" alt="" loading="lazy">` : ""}
        <div class="in"><div class="row"><span class="chip">${esc(topicName(i.topic))}</span>${reached ? `<span class="chip on">Порог достигнут</span>` : ""}</div>
        <h3>${esc(i.title)}</h3>${i.html ? `<div class="body small">${cleanHTML(i.html)}</div>` : `<div class="small">${esc(i.text)}</div>`}
        <div class="small muted">${esc(i.author)} · ответов кандидатов: ${i.responses}</div>
        <span class="spacer"></span><div class="bar"><span style="width:${Math.min(100, sup / i.goal * 100)}%"></span></div>
        <div class="row"><b>${fmt(sup)}</b><span class="small muted">из ${fmt(i.goal)}</span><span class="spacer"></span>
          <button class="btn small ${S.supported[i.id] ? "ghost" : ""}" data-sup="${esc(i.id)}">${S.supported[i.id] ? "Вы поддержали" : "Поддержать"}</button></div></div></div>`;
    }).join("")}</div>`;
  };
  binders.initiatives = () => {
    $$("[data-sup]").forEach((b) => b.addEventListener("click", () => { const id = b.dataset.sup; S.supported[id] = !S.supported[id]; save(); if (S.supported[id]) { award("voice"); addXP(2); } render(); }));
    const nb = $("#newInit"); if (nb) nb.addEventListener("click", () => { initForm = true; render(); });
    if (!initForm) return;
    const box = $("#editorBox");
    loadEditor().then((E) => { box.innerHTML = ""; editorHandle = E.mount(box, { template: TEMPLATE }); })
      .catch(() => { box.innerHTML = `<textarea id="inText" style="width:100%;min-height:140px;border:none;outline:none;resize:vertical;background:transparent" placeholder="Проблема, решение, кто должен сделать"></textarea>`; editorHandle = null; });
    $("#inCancel").addEventListener("click", () => { initForm = false; if (editorHandle) editorHandle.destroy(); editorHandle = null; render(); });
    $("#inBtn").addEventListener("click", () => {
      const title = $("#inTitle").value.trim();
      const text = editorHandle ? editorHandle.getText() : ($("#inText") ? $("#inText").value.trim() : "");
      const body = editorHandle ? cleanHTML(editorHandle.getHTML()) : `<p>${esc(text)}</p>`;
      const meaningful = text.replace(/Проблема|Решение|Кто должен сделать/g, "").trim();
      if (title.length < 5 || meaningful.length < 15) return toast("Добавьте название и опишите проблему и решение");
      if (isRude(title + text)) return toast("Уберите оскорбления");
      S.myInitiatives.unshift({ id: "my" + Date.now(), title, html: body, text, topic: $("#inTopic").value, author: myName(), support: 0, goal: 1000, responses: 0 });
      if (editorHandle) editorHandle.destroy(); editorHandle = null; initForm = false;
      save(); addXP(15); render(); toast("Инициатива опубликована");
    });
  };

  /* ================= АКАДЕМИЯ ================= */
  views.academy = () => {
    const done = Object.keys(S.academy).length;
    return pageHead("Академия", `Пройдено ${done} из ${D.academy.length} · уровень ${level()}`) + `
    <div class="grid two">${D.academy.map((m, i) => `<a class="card module" href="#/lesson/${esc(m.id)}" style="color:inherit;text-decoration:none">
      <div class="row"><div class="num">${i + 1}</div><span class="spacer"></span>${S.academy[m.id] ? `<span class="chip ok">${ic("check")} Пройдено</span>` : `<span class="chip">3 минуты</span>`}</div>
      <h3 style="margin:4px 0 0">${esc(m.title)}</h3><div class="small muted">${m.cards.length} ${plural(m.cards.length, "карточка", "карточки", "карточек")} и ${m.quiz.length} ${plural(m.quiz.length, "вопрос", "вопроса", "вопросов")}</div></a>`).join("")}</div>`;
  };
  let lesson = { id: null, step: 0, answered: null, score: 0 };
  views.lesson = (id) => {
    const m = D.academy.find((x) => x.id === id); if (!m) return views.academy();
    if (lesson.id !== id) lesson = { id, step: 0, answered: null, score: 0 };
    const total = m.cards.length + m.quiz.length, s = lesson.step;
    let body;
    if (s < m.cards.length) body = `<div class="small muted">${s + 1} / ${m.cards.length}</div><div class="lesson-card" style="margin:12px 0 20px">${esc(m.cards[s])}</div>
      <div class="row">${s > 0 ? `<button class="btn ghost" data-step="-1">Назад</button>` : ""}<span class="spacer"></span><button class="btn" data-step="1">Дальше</button></div>`;
    else if (s < total) {
      const q = m.quiz[s - m.cards.length], ans = lesson.answered;
      body = `<div class="small muted">Вопрос ${s - m.cards.length + 1} из ${m.quiz.length}</div><h2 style="margin:10px 0 16px">${esc(q.q)}</h2>
        ${q.a.map((a, i) => `<button class="answer ${ans !== null ? (i === q.correct ? "right" : i === ans ? "wrong" : "") : ""}" data-qa="${i}" ${ans !== null ? "disabled" : ""}>${esc(a)}</button>`).join("")}
        ${ans !== null ? `<div class="row" style="margin-top:10px"><b>${ans === q.correct ? "Верно" : "Не совсем — правильный ответ отмечен"}</b><span class="spacer"></span><button class="btn" data-step="1">Дальше</button></div>` : ""}`;
    } else body = `<div style="text-align:center;padding:16px 0"><div class="ob-done">${ic("check")}</div><h2>Урок пройден</h2><p class="muted">Правильно: ${lesson.score} из ${m.quiz.length}</p><a class="btn" href="#/academy">К урокам</a></div>`;
    return pageHead(esc(m.title), "Академия", `<a class="btn ghost small" href="#/academy">Все уроки</a>`) + `
      <div class="progress"><span style="width:${Math.min(s, total) / total * 100}%"></span></div><div class="card fade-in" style="max-width:640px">${body}</div>`;
  };
  binders.lesson = (id) => {
    const m = D.academy.find((x) => x.id === id); if (!m) return;
    $$("[data-step]").forEach((b) => b.addEventListener("click", () => {
      lesson.step += Number(b.dataset.step); lesson.answered = null;
      if (lesson.step >= m.cards.length + m.quiz.length && !S.academy[id]) { S.academy[id] = true; addXP(m.xp); save(); if (Object.keys(S.academy).length >= 2) award("scholar"); }
      render();
    }));
    $$("[data-qa]").forEach((b) => b.addEventListener("click", () => { const q = m.quiz[lesson.step - m.cards.length]; lesson.answered = Number(b.dataset.qa); if (lesson.answered === q.correct) lesson.score++; render(); }));
  };

  /* ================= ПОМОЩНИК С ПАМЯТЬЮ (модель ai-memory-service) ================= */
  const STATEMENT_KEYS = ["bus_lanes", "small_business_tax", "parks_budget", "participatory_budget", "center_highrise", "council_streams", "large_families", "waste_plant", "school_finance", "face_cameras", "paid_parking", "farm_markets"];
  function memories() {
    const P = S.profile || {}, list = [];
    list.push({ type: "fact", key: "location.district", value: P.district || D.district, conf: 1 });
    const streets = [...(P.street ? [P.street] : []), ...S.memory.filter((m) => m.key === "location.street").map((m) => m.value)];
    if (streets.length) list.push({ type: "fact", key: "location.street", value: streets[streets.length - 1], conf: 0.98, old: streets.length > 1 ? streets[streets.length - 2] : null });
    (P.interests || []).forEach((t) => list.push({ type: "preference", key: `interest.${t}`, value: topicName(t), conf: 0.9 }));
    S.memory.filter((m) => m.key !== "location.street").forEach((m) => list.push(m));
    D.compass.forEach((st, i) => { const v = S.compass[i]; if (v === 2 || v === -2) list.push({ type: "opinion", key: `opinion.${STATEMENT_KEYS[i]}`, value: v > 0 ? "за" : "против", conf: 0.85 }); });
    D.events.forEach((e, i) => { if (S.going["e" + i]) list.push({ type: "event", key: "event.going", value: `${e.title}, ${e.date.split("-").reverse().slice(0, 2).join(".")}`, conf: 0.95 }); });
    return list.filter((m) => !S.forget[m.key]);   // то, что житель попросил забыть, помощник не видит и не использует
  }
  const TYPE_RU = { fact: "факт", preference: "интерес", opinion: "мнение", event: "событие" };
  function answer(q) {
    const t = q.toLowerCase(), mem = memories(), P = S.profile || {}, used = [];
    const short = mem.some((m) => m.key === "comms.style");
    const street = (mem.find((m) => m.key === "location.street") || {}).value;
    const ints = (P.interests || []).filter((i) => !S.forget["interest." + i]);
    const moved = t.match(/(живу|переехал[аи]?)\s+(на|по)\s+(улиц[еу]\s+)?([а-яё-]+)/i);
    if (moved) {
      const val = moved[4][0].toUpperCase() + moved[4].slice(1);
      S.memory.push({ type: "fact", key: "location.street", value: val, conf: 0.98 }); delete S.forget["location.street"]; save();
      return { text: `Запомнил: вы живёте на улице ${val}. Прежний адрес больше не используется — участок и события пересчитаю.`, used: ["location.street"] };
    }
    if (/коротк|проще|без воды/.test(t)) {
      if (!short) { S.memory.push({ type: "preference", key: "comms.style", value: "коротко и простым языком", conf: 0.9 }); delete S.forget["comms.style"]; save(); }
      return { text: "Хорошо, буду отвечать коротко.", used: ["comms.style"] };
    }
    if (/встреч|событ|когда|дебат/.test(t)) {
      const future = D.events.filter((e) => e.date >= todayISO);
      const byInterest = future.find((e) => ints.some((i) => e.title.toLowerCase().includes(topicName(i).toLowerCase().slice(0, 6))));
      const ev = byInterest || future.find((e) => e.type === "Дебаты") || future[0];
      if (!ev) return { text: "Ближайших событий пока нет — загляните в раздел «События».", used: [] };
      if (byInterest) ints.forEach((i) => used.push(`interest.${i}`));
      const d = new Date(ev.date + "T00:00:00");
      return { text: short ? `${ev.title}: ${d.getDate()} ${MONTHS[d.getMonth()]}, ${ev.time}, ${ev.place}.` : `Вам подойдёт «${ev.title}» — ${d.getDate()} ${MONTHS[d.getMonth()]} в ${ev.time}, ${ev.place}. Отметить «Пойду» можно в разделе «События».`, used };
    }
    if (/участ|где голос|куда идти/.test(t)) {
      if (!street) return { text: "Подскажите вашу улицу — например, «я живу на проспекте Акушинского».", used: [] };
      const st = stationFor(street);
      return { text: `В демо ваш участок — № ${st.num}, школа № ${st.school} (город и участки вымышлены). Настоящий участок можно найти на сайте ЦИК России: cikrf.ru, сервис «Найди свой избирательный участок». Голосование ${D.election.label} с 8:00 до 20:00.`, used: ["location.street", "location.district"] };
    }
    if (/кандидат|за кого|совпад|голосовать|ближе|позици/.test(t)) {
      if (Object.keys(S.forget).some((k) => k.startsWith("opinion."))) return { text: "Вы попросили не учитывать ваши взгляды, поэтому совпадения с кандидатами я не называю. Они есть в разделе «Компас».", used: [] };
      if (!compassDone()) return { text: "Сначала пройдите Компас — 12 вопросов. Тогда покажу, чьи позиции ближе к вашим.", used: [] };
      const top = matches()[0]; mem.filter((x) => x.type === "opinion").slice(0, 2).forEach((x) => used.push(x.key));
      return { text: `Ближе всего к вам ${top.c.name} — ${top.pct}%. Это подсказка, а не агитация: сравните обещания в разделе «Обещания».`, used };
    }
    if (/инициатив|подпис/.test(t)) {
      const i = D.initiatives.find((x) => ints.includes(x.topic)) || D.initiatives[0]; ints.forEach((x) => used.push(`interest.${x}`));
      return { text: `По вашим темам собирает подписи «${i.title}» — ${fmt(i.support)} из ${fmt(i.goal)}.`, used };
    }
    return { text: "Могу подсказать участок, ближайшие события, кандидатов по Компасу и инициативы по вашим темам. Ещё скажите, где живёте — запомню.", used: [] };
  }
  const greet = () => ({ me: false, text: `Здравствуйте, ${myName().split(" ")[0]}! Я помню ваш район и интересы. Спросите что-нибудь.` });
  views.assistant = () => {
    const mem = memories(), chat = S.chat.length ? S.chat : [greet()];
    return pageHead("Помощник", "Отвечает с учётом того, что знает о вас") + `
    <div class="asst"><div class="card">
      <div class="chat" id="chat">${chat.map((m) => `<div class="msg ${m.me ? "me" : ""}">${esc(m.text)}${m.used && m.used.length ? `<div class="used">Учёл: ${m.used.map((k) => `<code>${esc(k)}</code>`).join(" ")}</div>` : ""}</div>`).join("")}</div>
      <div class="sugg" style="margin-top:10px">${["Где мой участок?", "Когда ближайшая встреча?", "Чьи позиции мне ближе?", "Я живу на Расула Гамзатова", "Отвечай короче"].map((s) => `<button class="chip" data-sugg="${esc(s)}">${esc(s)}</button>`).join("")}</div>
      <div class="ask"><input id="askInput" placeholder="Спросите помощника"><button class="btn" id="askSend" aria-label="Отправить">${ic("send")}</button></div></div>
    <aside class="card" id="memList"><h3>Что помнит помощник</h3>
      ${mem.map((m) => `<div class="mem"><button class="mem-x" data-forget="${esc(m.key)}" title="Забыть" aria-label="Забыть: ${esc(m.value)}">${ic("close")}</button><span class="t">${TYPE_RU[m.type]}</span><code>${esc(m.key)}</code><span class="conf">${m.conf.toFixed(2)}</span><div>${esc(m.value)}</div>${m.old ? `<div class="old">было: ${esc(m.old)}</div>` : ""}</div>`).join("") || `<p class="small muted">Помощник ничего о вас не помнит.</p>`}
      ${Object.keys(S.forget).length ? `<p class="small muted" style="margin:10px 0 0">Скрыто от помощника: ${Object.keys(S.forget).length}. <button class="link-btn" id="memRestore">Вернуть</button></p>` : ""}
      <p class="small muted" style="margin:12px 0 0">Модель памяти — как в открытом <a href="https://github.com/Darginec05/ai-memory-service" target="_blank" rel="noopener noreferrer">ai-memory-service</a>: новое значение заменяет старое, история сохраняется. В демо всё хранится только в браузере.</p>
      <button class="btn ghost small" id="memWipe" style="margin-top:10px">Забыть всё</button></aside></div>`;
  };
  binders.assistant = () => {
    const chatEl = $("#chat"); chatEl.scrollTop = chatEl.scrollHeight;
    const ask = (q) => {
      q = q.trim(); if (!q) return;
      if (!S.chat.length) S.chat.push(greet());
      S.chat.push({ me: true, text: q }); const a = answer(q); S.chat.push({ me: false, text: a.text, used: a.used });
      S.chat = S.chat.slice(-30); save(); render(); const i = $("#askInput"); if (i) i.focus();
    };
    $("#askSend").addEventListener("click", () => ask($("#askInput").value));
    $("#askInput").addEventListener("keydown", (e) => { if (e.key === "Enter") ask(e.target.value); });
    $$("[data-sugg]").forEach((b) => b.addEventListener("click", () => ask(b.dataset.sugg)));
    const forget = (key) => { S.forget[key] = true; S.memory = S.memory.filter((m) => m.key !== key); };
    $$("[data-forget]").forEach((b) => b.addEventListener("click", () => { forget(b.dataset.forget); save(); render(); toast("Помощник больше не использует эти данные"); }));
    $("#memWipe").addEventListener("click", () => {
      memories().forEach((m) => forget(m.key)); S.memory = []; S.chat = []; save(); render();
      toast("Помощник всё забыл. Ответы Компаса и профиль остаются в своих разделах");
    });
    const restore = $("#memRestore"); if (restore) restore.addEventListener("click", () => { S.forget = {}; save(); render(); });
  };

  /* ================= ПРОФИЛЬ ================= */
  const BADGE_ICO = { compass: "compass", bridge: "bridge", voice: "megaphone", scholar: "book", consensus: "consensus", planner: "calendar" };
  const dmy = (iso) => iso.split("-").reverse().join(".");
  views.profile = () => {
    const m = compassDone() ? matches().slice(0, 3) : null, P = S.profile || {};
    const opt = (k, v, l) => `<option value="${v}" ${S.privacy[k] === v ? "selected" : ""}>${l}</option>`;
    const sel = (k) => `<select data-priv="${k}">${opt(k, "me", "Только я")}${opt(k, "friends", "Соседи")}${opt(k, "all", "Все")}</select>`;
    return `<div class="layout"><div class="stack">
      <div class="card"><div class="row">${ava(myName(), "xl")}<div style="flex:1"><h1 style="margin:0">${esc(myName())}</h1>
        <div class="muted">${esc(D.city)} · ${esc(P.district || D.district)}${P.street ? ` · ${esc(P.street)}` : ""}</div>
        <div class="row" style="margin-top:8px">${(P.interests || []).map((t) => `<span class="chip">${esc(topicName(t))}</span>`).join("")}</div></div></div>
        <div class="row" style="margin-top:16px"><b>Уровень ${level()}</b><span class="small muted">${S.xp} очков</span></div>
        <div class="bar" style="margin-top:6px"><span style="width:${S.xp % 100}%"></span></div></div>
      <div class="card"><h3>Значки</h3><div class="grid two" style="gap:0 14px">${D.badges.map((b) => `<div class="badge ${S.badges[b.id] ? "got" : ""}"><span class="b-ico">${ic(BADGE_ICO[b.id] || "check")}</span><div><b class="small">${esc(b.name)}</b><div class="small muted">${esc(b.desc)}</div></div></div>`).join("")}</div></div>
      <div class="card"><h3>Совпадения по Компасу</h3>${m ? m.map((x) => `<div class="row" style="padding:6px 0">${ava(x.c.name, "sm", x.c.id)}<span>${esc(x.c.name)}</span><span class="spacer"></span><b>${x.pct}%</b></div>`).join("") : `<a class="btn small" href="#/compass">Пройти Компас</a>`}</div>
    </div>
    <aside class="rail"><div class="card" id="privacyCard"><h3>Кто видит</h3>
      <div class="switch"><span class="small">Мои взгляды</span>${sel("views")}</div>
      <div class="switch"><span class="small">Результаты Компаса</span>${sel("matches")}</div>
      <div class="switch"><span class="small">Активность</span>${sel("activity")}</div>
      <div class="switch"><span class="small">Согласие на обработку взглядов</span>${S.consents.views
        ? `<span class="small nowrap">дано ${esc(dmy(String(S.consents.views)))} · <button class="link-btn" id="revokeViews">Отозвать</button></span>` : `<span class="small muted nowrap">не дано</span>`}</div>
      <p class="small muted" style="margin:10px 0">Мы не продаём данные и не показываем политическую рекламу. <a href="privacy.html" target="_blank" rel="noopener">Как мы обращаемся с данными</a></p>
      <div class="row"><button class="btn ghost small" id="exportBtn">${ic("download")} Мои данные</button><button class="btn ghost small" id="wipeBtn" style="color:var(--bad)">Удалить всё</button></div></div>
      <div class="card"><h3>Удобство</h3>
        <div class="switch"><span class="small">Крупный шрифт</span><button class="btn ghost small" data-font-toggle aria-pressed="${bigFont()}">${bigFont() ? "Включён" : "Выключен"}</button></div>
        <div class="switch"><span class="small">Тема</span><button class="btn ghost small" data-theme-toggle>${ic("theme")} Сменить</button></div></div>
      <div class="card"><h3>Демо-приложение</h3><div class="row"><button class="btn ghost small" type="button" data-tour-start>${ic("play")} Демо-тур</button>
        <button class="btn ghost small" type="button" data-qr>${ic("phone")} Открыть на телефоне</button></div></div></aside></div>`;
  };
  binders.profile = () => {
    $$("[data-priv]").forEach((s) => s.addEventListener("change", () => { S.privacy[s.dataset.priv] = s.value; save(); toast("Сохранено"); }));
    $("#exportBtn").addEventListener("click", () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: "application/json" })); a.download = "voteconnect-my-data.json"; a.click(); });
    const rv = $("#revokeViews");
    if (rv) rv.addEventListener("click", () => {
      if (!confirm("Отозвать согласие? Ответы Компаса будут удалены с этого устройства.")) return;
      S.compass = {}; S.weights = {}; delete S.consents.views; cq = 0; save(); render(); toast("Согласие отозвано, ответы Компаса удалены");
    });
    // «Удалить всё» стирает и состояние, и настройки, и кэш service worker (там могла остаться страница с адресом).
    $("#wipeBtn").addEventListener("click", () => {
      if (!confirm("Удалить все данные на этом устройстве?")) return;
      S = defaults(); save(); cq = 0; ob = { step: 0, interests: [] };
      try { localStorage.removeItem("vc-theme"); localStorage.removeItem("vc-font"); sessionStorage.clear(); } catch (e) { /* ignore */ }
      delete document.documentElement.dataset.theme; delete document.documentElement.dataset.size;
      if (window.caches) caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))).catch(() => {});
      location.hash = "#/feed"; render();
    });
  };

  /* ================= КАБИНЕТ КАНДИДАТА ================= */
  const DRAFTS = {
    cq1: "Проект выделенной полосы на проспекте Акушинского готов. Если меня изберут, внесу его на первое заседание — цель запустить до весны 2027 года.",
    cq2: "Да. Предлагаю начать с 1% городского бюджета и расширять долю, если жители активно участвуют.",
    cq3: "За пешеходную улицу по выходным — но с пропусками для жителей проспекта Расула Гамзатова и объездом для автобуса. Сначала пилот на 2 месяца.",
    cq4: "Раз в месяц — отчёт здесь, раз в квартал — открытая встреча. Все мои голосования будут в трекере обещаний."
  };
  const CW = 640, CH = 220, PL = 44, PR = 16, PT = 16, PB = 30;
  function lineChart(labels, values, unit = "подписчиков") {
    const max = Math.ceil(Math.max(...values) / 500) * 500, last = values.length - 1;
    const x = (i) => PL + i * (CW - PL - PR) / last, y = (v) => PT + (1 - v / max) * (CH - PT - PB);
    const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    return `<div class="chart" data-chart='${JSON.stringify({ labels, values, unit })}'><svg viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${unit} по неделям: с ${fmt(values[0])} до ${fmt(values[last])}">
      ${[0, max / 2, max].map((t) => `<line x1="${PL}" x2="${CW - PR}" y1="${y(t)}" y2="${y(t)}" stroke="var(--border)"/><text class="ya" x="${PL - 8}" y="${y(t) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(t)}</text>`).join("")}
      ${labels.map((l, i) => (i % 2 === 1 || i === last) ? `<text x="${x(i)}" y="${CH - 8}" text-anchor="middle" font-size="11" fill="var(--muted)">${l}</text>` : "").join("")}
      <path d="M${pts.join("L")}L${x(last)},${y(0)}L${x(0)},${y(0)}Z" fill="var(--primary)" opacity=".1"/>
      <polyline points="${pts.join(" ")}" fill="none" stroke="var(--primary)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${x(last)}" cy="${y(values[last])}" r="4.5" fill="var(--primary)" stroke="var(--surface)" stroke-width="2"/>
      <text x="${x(last) - 8}" y="${y(values[last]) - 10}" text-anchor="end" font-size="12" font-weight="700" fill="var(--text)">${fmt(values[last])}</text>
      <line class="xh" x1="0" x2="0" y1="${PT}" y2="${CH - PB}" stroke="var(--muted)" stroke-dasharray="3 3" opacity="0"/>
      <circle class="xh-dot" r="5" fill="var(--primary)" stroke="var(--surface)" stroke-width="2" opacity="0"/>
      <rect class="hit" x="${PL}" y="${PT}" width="${CW - PL - PR}" height="${CH - PT - PB}" fill="transparent"/></svg><div class="tip" hidden></div></div>`;
  }
  function bindCharts() {
    $$(".chart").forEach((wrap) => {
      const { labels, values, unit } = JSON.parse(wrap.dataset.chart), svg = $("svg", wrap), tip = $(".tip", wrap);
      const max = Math.ceil(Math.max(...values) / 500) * 500, last = values.length - 1;
      const move = (e) => {
        const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * CW;
        const i = Math.max(0, Math.min(last, Math.round((px - PL) / ((CW - PL - PR) / last))));
        const cx = PL + i * (CW - PL - PR) / last, cy = PT + (1 - values[i] / max) * (CH - PT - PB);
        $(".xh", svg).setAttribute("x1", cx); $(".xh", svg).setAttribute("x2", cx); $(".xh", svg).setAttribute("opacity", ".6");
        $(".xh-dot", svg).setAttribute("cx", cx); $(".xh-dot", svg).setAttribute("cy", cy); $(".xh-dot", svg).setAttribute("opacity", "1");
        tip.hidden = false; tip.innerHTML = `<span class="muted">${labels[i]}</span><br><b>${fmt(values[i])}</b> ${unit}${i ? ` <span class="muted">+${fmt(values[i] - values[i - 1])}</span>` : ""}`;
        tip.style.left = Math.min(r.width - 170, Math.max(0, cx / CW * r.width - 85)) + "px"; tip.style.top = (cy / CH * r.height - 64) + "px";
      };
      const leave = () => { tip.hidden = true; $(".xh", svg).setAttribute("opacity", "0"); $(".xh-dot", svg).setAttribute("opacity", "0"); };
      $(".hit", svg).addEventListener("pointermove", move); $(".hit", svg).addEventListener("pointerleave", leave);
    });
  }
  views.cabinet = () => {
    const K = D.cabinet, c = cand(K.candidate), open = K.questions.filter((q) => !S.answered[q.id]), done = K.questions.filter((q) => S.answered[q.id]);
    const rate = Math.round((K.answerRate * 50 + done.length * 100) / (50 + done.length)), maxC = Math.max(...K.concerns.map((x) => x[1]));
    const kpi = (l, v, d, h) => `<div class="card kpi"><div class="lbl">${l}</div><div class="kpi-val">${v}</div><div class="small ${d ? "up" : "muted"}">${d || h || ""}</div></div>`;
    return pageHead("Кабинет кандидата", `${esc(c.name)} · ${esc(D.parties[c.party].name)}`, `<button class="btn ghost small" data-print>${ic("print")} Отчёт</button>`) + `
    <div class="grid kpis" id="kpis">${kpi("Подписчики", fmt(K.followers), `+${K.followersDelta}% за неделю`)}${kpi("Охват за 7 дней", fmt(K.reach), `+${K.reachDelta}% за неделю`)}
      ${kpi("Ответы на вопросы", rate + "%", null, `место ${K.rank} в округе`)}${kpi("Ждут ответа", open.length + K.pendingInitiatives.filter((i) => i.daysLeft !== null && !S.answered[i.id]).length, null, "вопросы и инициативы")}</div>
    <div class="layout wide" style="margin-top:14px"><div class="stack">
      <div class="card"><div class="row"><h3 style="margin:0">Подписчики</h3><span class="spacer"></span><span class="small muted">по неделям</span></div>${lineChart(K.weeks, K.followersByWeek)}</div>
      <div class="card" id="qqueue"><h3>Вопросы жителей</h3>
        ${open.map((q) => `<div class="q-item"><div class="row" style="flex-wrap:nowrap;align-items:flex-start"><div class="q-sup">${ic("thumb")}<b>${q.support}</b></div>
          <div style="flex:1"><b>${esc(q.text)}</b><div class="small muted">${esc(q.author)} · ${esc(topicName(q.topic))}</div>
          <textarea class="q-ans" data-qa-text="${esc(q.id)}" placeholder="Ваш публичный ответ"></textarea>
          <div class="row" style="margin-top:8px"><button class="btn ghost small" data-draft="${esc(q.id)}">${ic("spark")} Черновик ИИ</button><span class="spacer"></span><button class="btn small" data-answer="${esc(q.id)}">Ответить</button></div></div></div></div>`).join("") || `<p class="muted">Все вопросы отвечены.</p>`}
        ${done.length ? `<details style="margin-top:10px"><summary class="small" style="cursor:pointer;font-weight:600">Отвечено: ${done.length}</summary>${done.map((q) => `<div class="arg" style="margin-top:8px"><b>${esc(q.text)}</b><div class="small" style="margin-top:6px">${esc(S.answered[q.id])}</div></div>`).join("")}</details>` : ""}</div>
    </div>
    <aside class="rail">
      <div class="card"><h3>Что волнует округ</h3>${K.concerns.map(([n, v]) => `<div class="hbar" title="${esc(n)}: ${v}%"><div class="row" style="justify-content:space-between"><span class="small">${esc(n)}</span><b class="small">${v}%</b></div><div class="bar"><span style="width:${v / maxC * 100}%"></span></div></div>`).join("")}</div>
      <div class="card"><h3>Инициативы</h3>${K.pendingInitiatives.map((i) => `<div class="q-item"><b class="small">${esc(i.title)}</b><div class="small muted">${fmt(i.support)} подписей</div>
        ${S.answered[i.id] ? `<span class="chip ok">Ответ опубликован</span>` : i.daysLeft !== null ? `<div class="row" style="margin-top:6px"><span class="chip warn">${i.daysLeft} дн. на ответ</span><span class="spacer"></span><button class="btn small" data-init-ans="${esc(i.id)}">Ответить</button></div>` : `<span class="chip">Порог не достигнут</span>`}</div>`).join("")}</div>
      <p class="small muted">Кабинет бесплатен для всех кандидатов — равные условия.</p>
    </aside></div>`;
  };
  binders.cabinet = () => {
    bindCharts();
    $$("[data-draft]").forEach((b) => b.addEventListener("click", () => {
      const ta = $(`[data-qa-text="${b.dataset.draft}"]`), text = DRAFTS[b.dataset.draft]; let i = 0; ta.value = ""; b.disabled = true;
      const t = setInterval(() => { ta.value = text.slice(0, i += 3); if (i >= text.length) { clearInterval(t); b.disabled = false; } }, 16); timers.push(t);
    }));
    $$("[data-answer]").forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.answer, text = $(`[data-qa-text="${id}"]`).value.trim(); if (text.length < 20) return toast("Слишком коротко — жители ценят конкретику");
      S.answered[id] = text; save(); toast("Ответ опубликован"); render();
    }));
    $$("[data-init-ans]").forEach((b) => b.addEventListener("click", () => { S.answered[b.dataset.initAns] = "ok"; save(); toast("Ответ опубликован"); render(); }));
    $$("[data-print]").forEach((b) => b.addEventListener("click", () => window.print()));
  };

  /* ================= БЮДЖЕТ РАЙОНА (инициативное бюджетирование) ================= */
  // Квитанция голоса: SHA-256 от случайной соли и выбора. Соль не сохраняется, поэтому по квитанции нельзя
  // восстановить, за что голосовал житель, но можно проверить, что голос есть в журнале.
  async function makeReceipt(picks) {
    const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    const msg = salt + ":" + [...picks].sort().join(",");
    let hex;
    try { hex = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(msg))), (b) => b.toString(16).padStart(2, "0")).join(""); }
    catch (e) { hex = [hash(msg), hash(msg + "1"), hash(msg + "2")].map((n) => n.toString(16).padStart(8, "0")).join(""); }   // без HTTPS crypto.subtle недоступен
    return hex.slice(0, 12).toUpperCase().replace(/(.{4})(?!$)/g, "$1-");
  }
  const B = D.budget, A = D.admin;
  const mln = (n) => (n / 1e6).toLocaleString("ru-RU", { maximumFractionDigits: 1 });
  const rub = (n) => mln(n) + " млн ₽";
  const budgetSpent = () => B.projects.reduce((sum, p) => sum + (S.pb.picks.includes(p.id) ? p.cost : 0), 0);
  const dShort = (iso) => { const d = new Date(iso + "T00:00:00"); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const stageIdx = () => { const i = B.stages.findIndex((s) => todayISO >= s.from && todayISO <= s.to); return i < 0 ? 2 : i; };
  const pbVotes = (p) => p.votes + (S.pb.submitted && S.pb.picks.includes(p.id) ? 1 : 0);
  const pbVoters = () => B.voters + (S.pb.submitted ? 1 : 0);
  function pbWinners() {          // правило отбора: по убыванию голосов, пока проект помещается в остаток бюджета
    let left = B.total; const win = [];
    [...B.projects].sort((a, b) => pbVotes(b) - pbVotes(a)).forEach((p) => { if (p.cost <= left) { win.push(p.id); left -= p.cost; } });
    return { win, left };
  }
  const LAST_ST = { done: ["Готово", "ok"], progress: ["Работы идут", "warn"], contract: ["Заключён контракт", ""] };
  let pbTab = "vote", pbSubmitting = false;
  function stagesHTML() {
    const cur = stageIdx();
    return `<div class="stages">${B.stages.map((s, i) => `<div class="stage ${i < cur ? "done" : i === cur ? "cur" : ""}"><i></i><b>${esc(s.name)}</b><span>${dShort(s.from)} — ${dShort(s.to)}</span></div>`).join("")}</div>`;
  }
  views.budget = () => {
    const picks = S.pb.picks, spent = budgetSpent(), remaining = B.total - spent;
    const { win, left } = pbWinners(), maxV = Math.max(...B.projects.map(pbVotes));
    const tabs = `<div class="seg budget-tabs" role="group" aria-label="Виды бюджета">${[["vote", "Голосование"], ["results", "Итоги сейчас"], ["last", "Прошлый год"]].map(([id, title]) =>
      `<button data-pbtab="${id}" aria-pressed="${pbTab === id}" class="${pbTab === id ? "active" : ""}">${title}</button>`).join("")}</div>`;
    let body = "";
    if (pbTab === "vote") {
      body = `<div class="budget-layout">
        <div class="budget-map-card"><div id="budget-map-slot" class="budget-map-slot" role="region" aria-label="Карта проектов Махачкалы"></div>
          <div class="map-credit"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap (ODbL)</a> · Высоты: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Mapzen/AWS</a>, USGS</div>
        </div>
        <section class="budget-panel" aria-label="Выбор проектов">
          ${tabs}
          <div class="purse" id="pbMeter" aria-live="polite">
          ${S.pb.submitted ? `<div class="row"><span class="chip ok">${ic("check")} Ваш голос учтён</span><span class="small muted">Выбрано проектов: ${picks.length} на ${rub(spent)}</span></div>
          ${S.pb.receipt ? `<div class="receipt"><span class="small muted">Квитанция</span><code id="receiptCode">${esc(S.pb.receipt)}</code><button class="btn ghost small" id="receiptCopy">Скопировать</button></div>
          <div class="small muted">По квитанции можно проверить, что голос попал в журнал, — она не раскрывает, за что вы голосовали.</div>` : ""}`
          : `<p class="purse-left"><span class="purse-value">${mln(remaining)}</span> <span>млн ₽ осталось</span></p>
            <p class="purse-sub">Из ${rub(B.total)}. ${picks.length ? `Выбрано ${picks.length} ${plural(picks.length, "проект", "проекта", "проектов")} на ${rub(spent)}.` : "Выберите один или несколько проектов."}</p>`}
          <div class="purse-segments" aria-hidden="true">${B.projects.filter(p => picks.includes(p.id)).map(p =>
            `<span title="${esc(p.title)}" style="flex:${p.cost}"><span>${esc(p.short)}</span></span>`).join("")}
            ${remaining > 0 ? `<span class="purse-rest" style="flex:${remaining}"></span>` : ""}</div>
          </div>
          <ul class="budget-projects">${B.projects.map(p => {
            const on = picks.includes(p.id), missing = !on && !S.pb.submitted ? p.cost - remaining : 0;
            const row = `<span class="budget-check" aria-hidden="true">${on ? ic("check") : ""}</span>
              <span class="budget-project-text"><b>${esc(p.title)}</b><span class="budget-meta">${esc(p.place)} · ${fmt(pbVotes(p))} голосов</span>
              ${missing > 0 ? `<span class="budget-missing">Не хватает ${rub(missing)}. Снимите другой проект.</span>` : ""}</span>
              <span class="budget-price">${mln(p.cost)} <small>млн ₽</small></span>`;
            return `<li>${S.pb.submitted ? `<div class="budget-project ${on ? "picked" : ""}">${row}</div>`
              : `<button type="button" class="budget-project ${on ? "picked" : ""} ${missing > 0 ? "over" : ""}" data-pick-pb="${esc(p.id)}" aria-pressed="${on}" ${missing > 0 || pbSubmitting ? "disabled" : ""}>${row}</button>`}</li>`;
          }).join("")}</ul>
        </section></div>
        ${!S.pb.submitted ? `<div class="budget-submit">
          <div class="budget-submit-summary"><span>${picks.length ? `${picks.length} ${plural(picks.length, "проект", "проекта", "проектов")}, ${mln(spent)} из ${rub(B.total)}` : "Ничего не выбрано"}</span>
            <div class="bar" aria-hidden="true"><span style="width:${spent / B.total * 100}%"></span></div></div>
          <button type="button" class="btn" id="pbSubmit" ${picks.length && !pbSubmitting ? "" : "disabled"}>Отдать голос</button></div>` : ""}`;
    } else if (pbTab === "results") {
      body = `<div class="card pad0">${[...B.projects].sort((a, b) => pbVotes(b) - pbVotes(a)).map((p, i) => `<div class="rank-row ${win.includes(p.id) ? "win" : ""}">
        <span class="rank-n">${i + 1}</span><div style="flex:1;min-width:0"><div class="row" style="justify-content:space-between"><b>${esc(p.title)}</b><span class="small">${rub(p.cost)}</span></div>
        <div class="bar" style="margin-top:6px"><span style="width:${pbVotes(p) / maxV * 100}%"></span></div>
        <div class="row small muted" style="margin-top:4px"><span>${fmt(pbVotes(p))} голосов</span><span class="spacer"></span>${win.includes(p.id) ? `<span class="chip on">Проходит</span>` : `<span class="chip">Не помещается в бюджет</span>`}</div></div></div>`).join("")}
        <div class="rank-row"><span class="small muted">Остаток бюджета: <b>${rub(left)}</b> · проголосовали ${fmt(pbVoters())} человек</span></div></div>
        <div class="info" style="margin-top:12px">${ic("info")}<span>Правило отбора: проекты идут по числу голосов и проходят, пока хватает бюджета.</span></div>
        <div class="card" style="margin-top:14px" id="verifyCard"><h3>Проверить свой голос</h3>
          <p class="small muted" style="margin-top:-4px">Каждый голос записан в открытый журнал под номером квитанции. Записи связаны цепочкой хешей: подменить или удалить голос незаметно нельзя. В журнале нет имён и выбора — только квитанции.</p>
          <div class="ask" style="margin:0"><input id="receiptIn" placeholder="Например, 3F9A-21C7-0B4E" value="${esc(S.pb.receipt)}" aria-label="Номер квитанции"><button class="btn" id="receiptCheck">Проверить</button></div>
          <div id="receiptOut" class="small" style="margin-top:10px" aria-live="polite"></div>
          <div class="small muted" style="margin-top:10px">Журнал: ${fmt(pbVoters())} записей · последняя проверка цепочки — сегодня, расхождений нет · демо</div></div>`;
    } else {
      body = `<div class="card">${B.lastYear.map((p) => `<div class="promise"><div><b>${esc(p.title)}</b><div class="small muted">${rub(p.cost)}</div></div>
        <span class="chip ${LAST_ST[p.status][1]}">${LAST_ST[p.status][0]}</span><div class="bar" style="grid-column:1/-1"><span style="width:${p.progress}%"></span></div></div>`).join("")}</div>`;
    }
    return pageHead("Бюджет района", `${esc(B.title)} · ${rub(B.total)} решают жители`) +
      (pbTab === "vote" ? "" : tabs) + body +
      `<details class="budget-stages"><summary>Этапы голосования</summary>${stagesHTML()}</details>`;
  };
  /* Карта переезжает в новый слот после render(), сохраняя камеру и контекст WebGL. */
  const mapPhone = matchMedia("(max-width: 860px)");
  const budgetMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const budgetMaps = new Map();
  const projectPreviews = {
    b1: { place: "Проспект Акушинского · школа № 34", title: "Светофор у школы", text: "Зебра и светофоры для перехода через проспект" },
    b2: { place: "Тарки", title: "Вечерний автобус", text: "Предпросмотр вечернего рейса" },
    b3: { place: "Берег Ак-Гёля", title: "Освещение у Ак-Гёля", text: "Предпросмотр дорожки с фонарями" },
    b4: { place: "Проспект Расула Гамзатова", title: "Навесы и табло", text: "Остановки с навесами и временем прибытия" },
    b5: { place: "Редукторный посёлок", title: "Площадка для собак", text: "Огороженная площадка со снарядами и скамейкой" },
    b6: { place: "Школы Махачкалы", title: "Робототехника", text: "Школьные кружки на карте города" },
    b7: { place: "Проспект Петра I", title: "Обновление двора", text: "Новое покрытие, игровая площадка и озеленение" },
    b8: { place: "Берег Каспия", title: "Велодорожка", text: "Веломаршрут вдоль прибрежной улицы" }
  };
  let budgetPreview = null;
  let districtDrawing, districtView;
  const localDrawing = () => import("../relief/svg-map.js");
  function mountDistrictMap() {
    const slot = $("#district-map");
    if (districtDrawing) {
      slot.append(districtDrawing);
      districtView?.setSelected(S.pb.picks);
      return;
    }
    const drawing = document.createElement("div");
    drawing.className = "district-drawing";
    slot.append(drawing);
    districtDrawing = drawing;
    localDrawing().then(({ svgMap }) => svgMap(drawing)).then(view => {
      districtView = view;
      view.setSelected(S.pb.picks);
    }).catch(() => { districtDrawing = null; });
  }

  function toggleBudgetProject(id, control) {
    if (S.pb.submitted || pbSubmitting) return;
    const project = B.projects.find(p => p.id === id);
    if (!project) return;
    const index = S.pb.picks.indexOf(id);
    if (index < 0 && budgetSpent() + project.cost > B.total) {
      toast("Не хватает " + rub(budgetSpent() + project.cost - B.total));
      return;
    }
    if (index < 0) S.pb.picks.push(id);
    else S.pb.picks.splice(index, 1);
    budgetPreview = index < 0 && Object.hasOwn(projectPreviews, id) ? id : null;
    save();
    const y = scrollY, fromMap = control?.closest("#budget-map");
    render();
    scrollTo(0, y);
    const focus = (budgetPreview && fromMap ? $(".budget-preview-back", fromMap) : control?.isConnected && control)
      || $("[data-pick-pb='" + CSS.escape(id) + "']");
    focus?.focus({ preventScroll: true });
  }

  function canUseWebGL() {
    try {
      const probe = document.createElement("canvas").getContext("webgl2");
      if (!probe) return false;
      probe.getExtension("WEBGL_lose_context")?.loseContext();
      return true;
    } catch (error) { return false; }
  }

  async function loadBudgetMap(view, mobile) {
    const { frame } = view;
    const onPick = (id, control) => {
      if (frame.isConnected) toggleBudgetProject(id, control ?? (frame.contains(document.activeElement) ? document.activeElement : null));
    };
    if (canUseWebGL()) {
      try {
        const [{ createRelief }, { loadTerrain }] = await Promise.all([
          import("../relief/relief.js"), import("../relief/terrain.js")
        ]);
        view.map = await loadTerrain(mobile);
        view.scene = createRelief(frame, { projects: B.projects, map: view.map, mobile, maxLabels: mobile ? 3 : 6, onPick });
        view.scene.setMode("budget");
        view.scene.setView(view.overview, { x: 5, y: 2, z: 7 }, true);
      } catch (error) {
        view.map = null;
        view.scene = null;
        frame.replaceChildren();
      }
    }
    if (!view.scene) {
      try {
        const { svgMap } = await localDrawing();
        const layer = document.createElement("div");
        layer.className = "budget-svg";
        view.scene = await svgMap(layer, { projects: B.projects, onPick });
        frame.append(layer);
        frame.dataset.reliefSource = "svg";
      } catch (error) {
        frame.textContent = "Карта недоступна. Проекты можно выбрать в списке.";
      }
    }
    syncBudgetMap(view);
  }

  function closeBudgetPreview(restoreFocus = false) {
    if (!budgetPreview) return;
    const activeMap = $("#budget-map[data-preview]");
    budgetPreview = null;
    budgetMaps.forEach(syncBudgetPreview);
    if (restoreFocus) activeMap?.focus({ preventScroll: true });
  }

  function syncBudgetPreview(view) {
    const { frame, scene } = view;
    const id = frame.isConnected ? budgetPreview : null;
    if (!view.map || view.previewId === id) return;
    // Keep an asynchronous preview from opening after the resident has moved on.
    const call = ++view.previewCall;
    view.previewId = id;
    const wasOpen = Boolean(frame.dataset.preview);
    const mapWasFocused = frame.contains(document.activeElement);
    $(".budget-preview", frame)?.remove();
    delete frame.dataset.preview;
    if (wasOpen) scene.setPreview(null);
    if (!id) {
      if (wasOpen) scene.setView(view.overview, { x: 5, y: 2, z: 7 });
      return;
    }

    import("../relief/project-preview.js").then(({ createProjectPreview }) => {
      if (view.previewCall !== call || !frame.isConnected || budgetPreview !== id) return;
      const effect = createProjectPreview(id, view.map, view.mobile);
      if (!effect) return;
      scene.setPreview(effect);
      const info = projectPreviews[id];
      const caption = document.createElement("div");
      caption.className = "budget-preview";
      caption.innerHTML = `<button type="button" class="btn small budget-preview-back">${ic("close")} Общий план</button>
        <div class="budget-preview-copy" role="status">
          <p class="budget-preview-place">${esc(info.place)}</p>
          <p class="budget-preview-title">${esc(info.title)}</p>
          <p class="budget-preview-text">${esc(info.text)}</p>
        </div>`;
      const back = $(".budget-preview-back", caption);
      back.addEventListener("click", () => closeBudgetPreview(true));
      frame.append(caption);
      frame.dataset.preview = id;
      if (mapWasFocused) back.focus({ preventScroll: true });
      if (view.mobile) frame.parentElement.scrollIntoView({ block: "start", behavior: budgetMotion.matches ? "instant" : "smooth" });
    }).catch(error => {
      if (view.previewCall !== call || !frame.isConnected) return;
      console.error("Не удалось открыть предпросмотр проекта", error);
      scene.setPreview(null);
      scene.setView(view.overview, { x: 5, y: 2, z: 7 });
    });
  }

  function syncBudgetMap(view) {
    view.scene?.setTheme?.(theme());
    view.scene?.setSelected(S.pb.picks);
    const locked = S.pb.submitted || pbSubmitting;
    for (const pin of $$(".tag[data-id], .fb-pin[role=button]", view.frame)) {
      pin.setAttribute("aria-disabled", String(locked));
      pin.setAttribute("aria-pressed", String(S.pb.picks.includes(pin.dataset.id)));
      pin.tabIndex = locked ? -1 : 0;
    }
    syncBudgetPreview(view);
  }

  function mountBudgetMap() {
    const slot = $("#budget-map-slot");
    if (!slot) return;
    const mobile = mapPhone.matches;
    let view = budgetMaps.get(mobile);
    if (!view) {
      const frame = document.createElement("div");
      frame.className = "relief-map budget-map";
      frame.id = "budget-map";
      frame.tabIndex = -1;
      const overview = mobile ? { x: 129, y: 121, z: -30 } : { x: 114, y: 104, z: -59 };
      view = { frame, scene: null, map: null, mobile, overview, previewId: null, previewCall: 0 };
      budgetMaps.set(mobile, view);
      void loadBudgetMap(view, mobile);
    }
    if (view.frame.parentElement !== slot) slot.replaceChildren(view.frame);
    for (const other of budgetMaps.values()) if (other !== view) syncBudgetPreview(other);
    syncBudgetMap(view);
  }
  mapPhone.addEventListener("change", mountBudgetMap);
  budgetMotion.addEventListener("change", () => budgetMaps.forEach(view => view.scene?.kick?.()));

  binders.budget = () => {
    mountBudgetMap();
    $$("[data-pbtab]").forEach(b => b.addEventListener("click", () => {
      pbTab = b.dataset.pbtab;
      render();
      $("[data-pbtab='" + pbTab + "']").focus({ preventScroll: true });
    }));
    $$("[data-pick-pb]").forEach(b => b.addEventListener("click", () => toggleBudgetProject(b.dataset.pickPb, b)));
    const sub = $("#pbSubmit");
    if (sub) sub.addEventListener("click", async () => {
      sub.disabled = true;
      pbSubmitting = true;
      S.pb.receipt = await makeReceipt(S.pb.picks);
      pbSubmitting = false;
      S.pb.submitted = true; save(); addXP(10); award("voice"); pbTab = "vote"; render();
      $("#receiptCopy")?.focus({ preventScroll: true });
      toast("Голос учтён. Сохраните квитанцию");
    });
    const cp = $("#receiptCopy");
    if (cp) cp.addEventListener("click", async () => { try { await navigator.clipboard.writeText(S.pb.receipt); toast("Квитанция скопирована"); } catch (e) { toast(S.pb.receipt); } });
    const chk = $("#receiptCheck");
    if (chk) {
      const run = () => {
        const v = $("#receiptIn").value.trim().toUpperCase(), out = $("#receiptOut");
        if (!/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(v)) { out.textContent = "Квитанция — 12 символов вида 3F9A-21C7-0B4E."; return; }
        out.innerHTML = v === S.pb.receipt && S.pb.submitted
          ? `<span class="chip ok">${ic("check")} Найдена</span> Запись № ${fmt(pbVoters())} из ${fmt(pbVoters())}: голос учтён в итогах.`
          : `<span class="chip warn">Не найдена</span> Такой квитанции нет в журнале этого устройства. В демо журнал хранится только в браузере.`;
      };
      chk.addEventListener("click", run); $("#receiptIn").addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
    }
  };

  /* ================= КАБИНЕТ АДМИНИСТРАЦИИ ================= */
  function consensusSplit() {
    const C = D.consensus;
    const common = C.statements.filter((s) => G.every((c) => c.agree[s.id] >= 0.7));
    const divisive = C.statements.map((s) => { const v = G.map((c) => c.agree[s.id]); return { s, gap: Math.max(...v) - Math.min(...v) }; }).filter((x) => x.gap >= 0.6).sort((a, b) => b.gap - a.gap).map((x) => x.s);
    return { common, divisive };
  }
  const agreeCells = (s) => G.map((c, i) => `<span class="pct-cell" style="--c:var(--c${i + 1})">${Math.round(c.agree[s.id] * 100)}%</span>`).join("");
  // Социальный эффект цикла: то, что спрашивают грантовые фонды в отчёте (охват, инклюзивность, новые участники).
  const impactRows = () => {
    const I = A.impact, done = B.lastYear.filter((p) => p.status === "done").length;
    return [
      [`${I.youth}%`, "участников — молодёжь 18–35 лет"],
      [`${I.older}%`, "участников — старше 60 лет"],
      [`${I.firstTime}%`, "впервые участвуют в решениях района"],
      [fmt(I.offline), `бумажных анкет из ${I.offlinePoints} офлайн-пунктов: библиотека, поликлиника, ДК`],
      [`${done} из ${B.lastYear.length}`, "проектов прошлого цикла уже реализованы"]
    ];
  };
  views.admin = () => {
    const { win } = pbWinners(), { common } = consensusSplit(), winners = B.projects.filter((p) => win.includes(p.id));
    const skew = Math.max(...B.turnout.map((t, i) => Math.abs(t - B.population[i])));
    const funnel = [["Идей подано", B.ideas], ["Прошли проверку смет", B.checked], ["Вынесено на голосование", B.projects.length], ["Проходят по бюджету", winners.length]];
    const kpi = (l, v, h) => `<div class="card kpi"><div class="lbl">${l}</div><div class="kpi-val">${v}</div><div class="small muted">${h}</div></div>`;
    return pageHead("Кабинет администрации", `${esc(A.org)} · текущий цикл`, `<a class="btn" href="#/report">${ic("print")} Отчёт для совета</a><button class="btn ghost" id="csvBtn">${ic("download")} CSV</button>`) + `
    <div class="grid kpis" id="adminKpis">
      ${kpi("Активны за 30 дней", fmt(A.active30), `${(A.active30 / A.adults * 100).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}% взрослых жителей`)}
      ${kpi("Проголосовали за бюджет", fmt(pbVoters()), `${(pbVoters() / A.adults * 100).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}% взрослых · ${fmt(A.impact.offline)} на бумаге`)}
      ${kpi("Идей от жителей", fmt(B.ideas), `${B.checked} прошли проверку смет`)}
      ${kpi("Согласны все группы", common.length, `${plural(common.length, "утверждение", "утверждения", "утверждений")} на Карте согласия`)}
    </div>
    <div class="layout wide" style="margin-top:14px"><div class="stack">
      <div class="card"><div class="row"><h3 style="margin:0">Участники</h3><span class="spacer"></span><span class="small muted">по неделям</span></div>${lineChart(D.cabinet.weeks, A.participantsByWeek, "участников")}</div>
      <div class="card"><h3>С чем согласны все группы</h3><p class="small muted" style="margin-top:-4px">Можно включать в план — поддержка не менее 70% в каждой группе</p>
        <div class="legend" style="margin-bottom:4px">${G.map((c, i) => `<span><i style="background:var(--c${i + 1})"></i>${esc(c.short)}</span>`).join("")}</div>
        <table class="diff-table"><tbody>${common.map((s) => `<tr><td>${esc(s.text)}</td><td class="nowrap">${agreeCells(s)}</td></tr>`).join("")}</tbody></table></div>
      <div class="card"><h3>Бюджет: проходят по итогам голосования</h3>
        ${winners.map((p) => `<div class="promise"><div><b>${esc(p.title)}</b><div class="small muted">${fmt(pbVotes(p))} голосов</div></div><b>${rub(p.cost)}</b></div>`).join("")}</div>
    </div>
    <aside class="rail">
      <div class="card"><h3>Воронка бюджета</h3>${funnel.map(([l, v]) => `<div class="hbar"><div class="row" style="justify-content:space-between"><span class="small">${l}</span><b class="small">${v}</b></div><div class="bar"><span style="width:${v / B.ideas * 100}%"></span></div></div>`).join("")}</div>
      <div class="card"><h3>Кто голосует</h3><p class="small muted" style="margin-top:-4px">Доля групп среди голосующих и среди жителей</p>
        ${G.map((c, i) => `<div class="hbar"><div class="row" style="justify-content:space-between"><span class="small"><i class="party-dot" style="background:var(--c${i + 1})"></i>${esc(c.short)}</span><span class="small">${B.turnout[i]}% / ${B.population[i]}%</span></div><div class="bar"><span style="width:${B.turnout[i] * 2}%;background:var(--c${i + 1})"></span></div></div>`).join("")}
        <span class="chip ${skew <= 5 ? "ok" : "warn"}">${skew <= 5 ? "Представлены все группы" : `Перекос до ${skew} п.п.`}</span></div>
      <div class="card" id="impactCard"><h3>Социальный эффект</h3><p class="small muted" style="margin-top:-4px">Показатели для отчёта перед жителями и грантодателем</p>
        ${impactRows().map(([v, l]) => `<div class="impact"><b>${v}</b><span class="small">${l}</span></div>`).join("")}
        <span class="chip">демо-данные</span></div>
      <div class="card"><h3>Честность голосования</h3>
        <div class="impact"><b>${fmt(pbVoters())}</b><span class="small">записей в журнале голосов, цепочка хешей проверена</span></div>
        <div class="impact"><b>${fmt(B.duplicatesBlocked)}</b><span class="small">повторных голосов отсеяно: один номер — один голос</span></div>
        <div class="impact"><b>0</b><span class="small">аномальных всплесков за цикл</span></div></div>
      <div class="card"><h3>Прошлый цикл</h3>${B.lastYear.map((p) => `<div class="row" style="padding:6px 0;flex-wrap:nowrap"><span class="small" style="flex:1">${esc(p.title)}</span><span class="chip ${LAST_ST[p.status][1]}">${LAST_ST[p.status][0]}</span></div>`).join("")}</div>
    </aside></div>`;
  };
  binders.admin = () => {
    bindCharts();
    $("#csvBtn").addEventListener("click", () => {
      const rows = [["Проект", "Тема", "Стоимость, руб.", "Голосов", "Проходит"]];
      const { win } = pbWinners();
      B.projects.forEach((p) => rows.push([p.title, topicName(p.topic), p.cost, pbVotes(p), win.includes(p.id) ? "да" : "нет"]));
      const csv = "\ufeff" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = "voteconnect-budget.csv"; a.click();
    });
  };

  /* ================= ОТЧЁТ ДЛЯ СОВЕТА ================= */
  views.report = () => {
    const { win, left } = pbWinners(), { common, divisive } = consensusSplit(), winners = B.projects.filter((p) => win.includes(p.id));
    const reached = D.initiatives.filter((i) => i.support >= i.goal), today = dShort(todayISO) + " " + TODAY.getFullYear();
    return `<div class="page-head no-print"><a class="btn ghost small" href="#/admin">Кабинет администрации</a><span class="spacer"></span><button class="btn" id="printBtn">${ic("download")} Скачать PDF</button></div>
    <article class="card report">
      <div class="row" style="align-items:flex-start"><div class="logo">${LOGO}</div><span class="spacer"></span><div class="small muted" style="text-align:right">Подготовлено ${today}<br>${esc(A.org)}</div></div>
      <h1 style="margin:22px 0 4px">Что решили жители Махачкалы</h1>
      <p class="muted">Отчёт для совета депутатов · ${esc(B.title[0].toLowerCase() + B.title.slice(1))}</p>
      <div class="report-kpis">
        <div><b>${fmt(A.active30)}</b><span>активных жителей за 30 дней</span></div>
        <div><b>${fmt(pbVoters())}</b><span>проголосовали за бюджет</span></div>
        <div><b>${B.ideas}</b><span>идей от жителей</span></div>
        <div><b>${common.length}</b><span>${plural(common.length, "решение", "решения", "решений")}, которые поддерживают все группы</span></div>
      </div>
      <h2>1. С чем согласны все группы жителей</h2>
      <p class="small muted">Поддержка в каждой из трёх групп мнений: ${G.map((c) => c.short).join(", ")}.</p>
      <table class="diff-table"><tbody>${common.map((s) => `<tr><td>${esc(s.text)}</td><td class="nowrap">${agreeCells(s)}</td></tr>`).join("")}</tbody></table>
      <h2>2. Где мнения расходятся</h2>
      <p class="small muted">Перед решением нужно публичное обсуждение.</p>
      <table class="diff-table"><tbody>${divisive.map((s) => `<tr><td>${esc(s.text)}</td><td class="nowrap">${agreeCells(s)}</td></tr>`).join("")}</tbody></table>
      <h2>3. Итоги голосования по бюджету</h2>
      <table class="diff-table"><thead><tr><th>Проект</th><th>Голосов</th><th>Стоимость</th></tr></thead><tbody>
        ${winners.map((p) => `<tr><td>${esc(p.title)}</td><td>${fmt(pbVotes(p))}</td><td class="nowrap">${rub(p.cost)}</td></tr>`).join("")}
        <tr><td><b>Итого</b></td><td></td><td class="nowrap"><b>${rub(B.total - left)}</b> из ${rub(B.total)}</td></tr></tbody></table>
      <h2>4. Инициативы, набравшие порог подписей</h2>
      ${reached.map((i) => `<p><b>${esc(i.title)}</b> — ${fmt(i.support)} подписей. ${esc(i.text)}</p>`).join("") || `<p class="muted">Нет.</p>`}
      <h2>5. Социальный эффект цикла</h2>
      <table class="diff-table"><tbody>${impactRows().map(([v, l]) => `<tr><td class="nowrap"><b>${v}</b></td><td>${l}</td></tr>`).join("")}</tbody></table>
      <h2>6. Рекомендации</h2>
      <ol class="report-list">
        <li>Включить в план работ: ${common.slice(0, 2).map((s) => `«${esc(s.text.replace(/\.$/, ""))}»`).join(" и ")}.</li>
        <li>Утвердить ${winners.length} ${plural(winners.length, "проект-победитель", "проекта-победителя", "проектов-победителей")} бюджета на ${rub(B.total - left)}.</li>
        <li>Провести публичное обсуждение: «${esc(divisive[0].text.replace(/\.$/, ""))}».</li>
        ${reached.length ? `<li>Дать публичный ответ на инициативу «${esc(reached[0].title)}» в течение 14 дней.</li>` : ""}
      </ol>
      <p class="small muted report-foot">Методика: голоса анонимны и не связаны с личностью; каждый голос записан в журнал под квитанцией, которую житель может проверить. Группы мнений определены алгоритмом по ответам жителей на Карте согласия. Демо-данные: участники, проекты и результаты вымышлены.</p>
    </article>`;
  };
  binders.report = () => $("#printBtn").addEventListener("click", () => window.print());

  /* ================= РЕГИСТРАЦИЯ ================= */
  let ob = { step: 0, interests: [] };
  const DEMO_PROFILE = () => ({ name: "Алина Демо", district: D.district, street: DEMO_STREET, interests: ["transport", "eco"], demo: true });
  const isDemoProfile = (P) => !!P && (P.demo || P.name === "Алина Демо");
  // Адрес с главной страницы приходит через sessionStorage (так он не попадает в адрес запроса и логи сервера),
  // а без JavaScript — через ?addr=. Испорченный ?addr= не должен ронять приложение.
  let addrIn = (location.search.match(/[?&]addr=([^&]+)/) || [])[1] || "";
  try { addrIn = decodeURIComponent(addrIn.replace(/\+/g, " ")); } catch (e) { addrIn = ""; }
  try { const s = sessionStorage.getItem("vc-addr"); if (s) { addrIn = s; sessionStorage.removeItem("vc-addr"); } } catch (e) { /* ignore */ }
  addrIn = addrIn.trim().slice(0, 80);
  if (addrIn) {
    if (isDemoProfile(S.profile)) { S = defaults(); save(); }   // после демо-тура адрес с главной начинает настоящую регистрацию
    if (!S.profile) ob.street = addrIn;
    else { S.profile.street = addrIn.replace(/^ул(\.|ица)?\s*/i, "").split(",")[0]; save(); setTimeout(() => toast("Адрес обновлён"), 300); }
  }
  function renderOnboarding() {
    clearTimers(); document.body.classList.add("ob-mode");
    const box = $("#onboard"); box.hidden = false; const s = ob.step;
    let body = "";
    if (s === 0) body = `<div class="logo">${LOGO}</div><h1 class="ob-title">Что решают в вашем районе</h1>
      <p class="muted">Бюджет района, идеи соседей и то, что поддерживают все.</p>
      <label class="field">Ваш адрес<input id="obStreet" placeholder="Например, проспект Петра Первого" value="${esc(ob.street || "")}" autocomplete="street-address"></label>
      <button class="btn block" data-ob="addr">Продолжить</button><button class="btn ghost block" data-ob="demo">Демо без регистрации</button>`;
    else if (s === 1) body = `<h2>Подтвердите номер</h2><p class="muted small">Один человек — один голос. Номер нигде не показывается.</p>
      <label class="field">Телефон<input id="obPhone" inputmode="tel" autocomplete="off" placeholder="+7 900 000-00-00" value="${esc(ob.phone || "")}"></label>
      ${ob.codeSent ? `<div class="row" style="margin-top:14px"><b class="small">Код из SMS</b><span class="chip">в демо подойдёт любой</span></div><div class="code">${[0, 1, 2, 3].map((i) => `<input maxlength="1" inputmode="numeric" data-code="${i}" aria-label="Цифра ${i + 1}">`).join("")}</div>` : ""}
      <button class="btn block" data-ob="${ob.codeSent ? "verify" : "sendcode"}">${ob.codeSent ? "Подтвердить" : "Получить код"}</button>`;
    else if (s === 2) body = `<h2>Как вас зовут?</h2>
      <label class="field">Имя и фамилия<input id="obName" maxlength="40" value="${esc(ob.name || "")}"></label>
      <div class="info" style="margin-top:12px">${ic("pin")}<span>Ваш район в демо — <b>${esc(D.district)}</b>${ob.street ? `. Указанный адрес — «${esc(ob.street)}»` : ""}.</span></div>
      <button class="btn block" data-ob="profile">Дальше</button>`;
    else if (s === 3) body = `<h2>Что вам важно?</h2><p class="muted small">Выберите хотя бы две темы.</p>
      <div class="picks">${D.topics.map((t) => `<button class="pick ${ob.interests.includes(t.id) ? "on" : ""}" data-pick="${esc(t.id)}">${esc(t.name)}</button>`).join("")}</div>
      <button class="btn block" data-ob="interests" ${ob.interests.length < 2 ? "disabled" : ""}>Дальше</button>`;
    else if (s === 4) body = `<h2>Правила района</h2>
      <div class="ob-rule">${ic("lock")}<div><b>Ваши взгляды видны только вам</b></div></div>
      <div class="ob-rule">${ic("shield")}<div><b>Никакой политической рекламы</b></div></div>
      <div class="ob-rule">${ic("bridge")}<div><b>Спорим об идеях, а не о людях</b></div></div>
      <label class="row small" style="margin:10px 0;gap:10px;flex-wrap:nowrap"><input type="checkbox" id="obAgree" ${ob.agree ? "checked" : ""}> <span>Согласен с правилами и <a href="privacy.html" target="_blank" rel="noopener">условиями обработки данных</a></span></label>
      <button class="btn block" data-ob="finish" ${ob.agree ? "" : "disabled"}>Готово</button>`;
    else body = `<div style="text-align:center"><div class="ob-done">${ic("check")}</div><h2>Добро пожаловать, ${esc((ob.name || "").split(" ")[0])}!</h2><p class="muted">Начните с Компаса — 3 минуты.</p></div>
      <a class="btn block" href="#/compass" data-ob="enter">Пройти Компас</a><a class="btn ghost block" href="#/feed" data-ob="enter">В ленту района</a>`;
    box.innerHTML = `<img class="bgimg" src="${photo("1789062665477-b58eb89a22b6", 1200)}" alt="">
      <div class="ob-card fade-in">${s > 0 && s < 5 ? `<div class="row" style="margin-bottom:16px"><button class="icon-btn" data-ob="back" aria-label="Назад" style="transform:scaleX(-1)">${ic("chevron")}</button><div class="steps">${[1, 2, 3, 4].map((i) => `<i class="${i <= s ? "done" : ""}"></i>`).join("")}</div></div>` : ""}${body}</div>`;
    bindOnboarding();
  }
  function finishOnboarding(profile) { S.profile = profile; S.xp += 20; save(); $("#onboard").hidden = true; document.body.classList.remove("ob-mode"); }
  function bindOnboarding() {
    const go = (n) => { ob.step = n; renderOnboarding(); };
    $$("[data-ob]").forEach((b) => b.addEventListener("click", (e) => {
      const a = b.dataset.ob;
      if (a === "addr") { ob.street = $("#obStreet").value.trim().replace(/^ул(\.|ица)?\s*/i, ""); if (ob.street.length < 3) return toast("Введите улицу"); go(1); }
      else if (a === "back") go(ob.step - 1);
      else if (a === "demo") { finishOnboarding(DEMO_PROFILE()); render(); }
      else if (a === "sendcode") { ob.phone = $("#obPhone").value; if (ob.phone.replace(/\D/g, "").length < 10) return toast("Введите номер полностью"); ob.codeSent = true; renderOnboarding(); $("[data-code='0']").focus(); }
      else if (a === "verify") { if ($$("[data-code]").some((i) => !i.value)) return toast("Введите 4 цифры"); ob.phone = ""; go(2); }
      else if (a === "profile") { ob.name = $("#obName").value.trim(); if (ob.name.length < 2) return toast("Как к вам обращаться?"); go(3); }
      else if (a === "interests") go(4);
      else if (a === "finish") go(5);
      else if (a === "enter") { e.preventDefault(); finishOnboarding({ name: ob.name, district: D.district, street: (ob.street || "").split(",")[0], interests: ob.interests }); location.hash = b.getAttribute("href"); render(); }
    }));
    $$("[data-pick]").forEach((b) => b.addEventListener("click", () => { const t = b.dataset.pick; ob.interests = ob.interests.includes(t) ? ob.interests.filter((x) => x !== t) : [...ob.interests, t]; renderOnboarding(); }));
    const agree = $("#obAgree"); if (agree) agree.addEventListener("change", () => { ob.agree = agree.checked; renderOnboarding(); });
    $$("[data-code]").forEach((inp, i, all) => {
      inp.addEventListener("input", () => { inp.value = inp.value.replace(/\D/g, ""); if (inp.value && all[i + 1]) all[i + 1].focus(); if (all.every((x) => x.value)) $("[data-ob='verify']").click(); });
      inp.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !inp.value && all[i - 1]) all[i - 1].focus(); });
    });
    [["#obStreet", "addr"], ["#obPhone", "sendcode"], ["#obName", "profile"]].forEach(([sel, act]) => { const el = $(sel); if (el) el.addEventListener("keydown", (e) => { if (e.key === "Enter") $(`[data-ob='${act}']`).click(); }); });
  }

  /* ================= УВЕДОМЛЕНИЯ, ПОИСК, QR ================= */
  const closeLayers = () => $$(".layer").forEach((l) => l.remove());
  function openNotifs(anchor) {
    const had = $(".notif-panel"); closeLayers(); if (had) return;
    const r = anchor.getBoundingClientRect(), p = document.createElement("div");
    p.className = "layer notif-panel fade-in"; p.style.top = r.bottom + 8 + "px"; p.style.right = Math.max(8, innerWidth - r.right) + "px";
    p.innerHTML = `<div class="row"><b>Уведомления</b><span class="spacer"></span><button class="link-btn" data-readall>Прочитать все</button></div>
      ${D.notifications.map((n) => `<a class="notif ${S.readNotifs[n.id] ? "" : "unread"}" href="${esc(n.link)}" data-nid="${esc(n.id)}"><span class="n-ico"></span><span style="flex:1">${esc(n.text)}<br><span class="small muted">${esc(n.time)} назад</span></span></a>`).join("")}`;
    document.body.appendChild(p);
    $$("[data-nid]", p).forEach((a) => a.addEventListener("click", () => { S.readNotifs[a.dataset.nid] = true; save(); closeLayers(); refreshShell(); }));
    $("[data-readall]", p).addEventListener("click", () => { D.notifications.forEach((n) => (S.readNotifs[n.id] = true)); save(); closeLayers(); refreshShell(); });
  }
  function openSearch() {
    closeLayers();
    const idx = [
      ...D.candidates.map((c) => ({ g: "Кандидаты", t: c.name, s: c.role, l: "#/candidate/" + c.id, i: ava(c.name, "sm", c.id) })),
      ...D.groups.map((g) => ({ g: "Группы", t: g.name, s: g.desc, l: "#/group/" + g.id, i: "Г" })),
      ...D.initiatives.map((x) => ({ g: "Инициативы", t: x.title, s: x.text, l: "#/initiatives", i: "И" })),
      ...D.events.map((e) => ({ g: "События", t: e.title, s: `${e.date.split("-").reverse().slice(0, 2).join(".")} · ${e.place}`, l: "#/calendar", i: "С" })),
      ...D.academy.map((m) => ({ g: "Академия", t: m.title, s: m.cards[0], l: "#/lesson/" + m.id, i: "А" }))
    ];
    const m = document.createElement("div"); m.className = "layer modal-bg";
    m.innerHTML = `<div class="modal card fade-in" role="dialog" aria-modal="true" aria-label="Поиск"><div class="search-box">${ic("search")}<input id="q" placeholder="Кандидаты, события, инициативы" autocomplete="off"><kbd>Esc</kbd></div><div class="results" id="results"></div></div>`;
    document.body.appendChild(m);
    const q = $("#q", m), out = $("#results", m);
    const draw = () => {
      const v = q.value.trim().toLowerCase(); let last = "";
      const hits = v ? idx.filter((x) => (x.t + " " + x.s).toLowerCase().includes(v)).slice(0, 12) : idx.filter((x) => x.g === "Кандидаты");
      out.innerHTML = hits.map((x) => { const h = x.g !== last ? `<div class="res-g">${esc(x.g)}</div>` : ""; last = x.g; return h + `<a class="res" href="${esc(x.l)}"><span class="res-i">${x.i}</span><span><b>${esc(x.t)}</b><br><span class="small muted">${esc(x.s.slice(0, 80))}</span></span></a>`; }).join("") || `<p class="empty">Ничего не нашлось</p>`;
      $$(".res", out).forEach((a) => a.addEventListener("click", closeLayers));
    };
    q.addEventListener("input", draw); draw(); q.focus();
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") { const a = $(".res", out); if (a) { location.hash = a.getAttribute("href"); closeLayers(); } } });
    m.addEventListener("click", (e) => { if (e.target === m) closeLayers(); });
  }
  const PUBLIC_URL = "https://timojr3.github.io/voteconnect/app.html";
  function openQR() {
    closeLayers();
    const url = /^(localhost|127\.)/.test(location.hostname) || location.protocol === "file:" ? PUBLIC_URL : location.href.split("#")[0].split("?")[0];
    const m = document.createElement("div"); m.className = "layer modal-bg";
    m.innerHTML = `<div class="modal card fade-in" role="dialog" aria-modal="true" aria-label="Открыть на телефоне" style="max-width:360px;text-align:center"><h3>Откройте на телефоне</h3><p class="small muted">Наведите камеру на код.</p><div id="qr" class="qr">загрузка…</div><button class="btn ghost small" data-close>Закрыть</button></div>`;
    document.body.appendChild(m);
    m.addEventListener("click", (e) => { if (e.target === m || e.target.hasAttribute("data-close")) closeLayers(); });
    const draw = () => { const qr = window.qrcode(0, "M"); qr.addData(url); qr.make(); $("#qr", m).innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); };
    if (window.qrcode) return draw();
    const s = document.createElement("script"); s.src = "assets/js/qrcode.min.js";
    s.onload = draw; s.onerror = () => ($("#qr", m).textContent = url); document.head.appendChild(s);
  }

  /* ================= ДЕМО-ТУР ================= */
  const TOUR = [
    // Тур открывается 3D-моделью Махачкалы: на карте сразу играет предпросмотр фонарей у Ак-Гёля (бюллетень не меняется)
    { r: "#/budget", sel: ".budget-map-card", preview: "b3", t: "Махачкала в 3D", x: "Настоящий город из открытых данных: дома, улицы, берег Каспия. Столбики — проекты, на которые жители распределяют 15 млн ₽. Выберите проект, и карта покажет, как изменится район. Сейчас — фонари у озера Ак-Гёль." },
    { r: "#/feed", sel: ".feed .seg", t: "Лента района", x: "Наверху — то, что поддерживают все группы жителей, а не самое громкое." },
    { r: "#/feed", sel: ".post .support", t: "Кто поддерживает", x: "Полоска показывает одобрение в каждой группе мнений. Спорные темы видны сразу." },
    { r: "#/feed", sel: "[data-sort=blind]", t: "Слепое пятно", x: "То, что обсуждают другие группы, но почти не видит ваша. Лекарство от эхо-камер." },
    { r: "#/consensus", sel: ".cmap", t: "Карта согласия", x: "Жители голосуют по коротким утверждениям, алгоритм находит группы мнений и то, что их объединяет." },
    { r: "#/compass", sel: ".q-card, .match-row", t: "Компас взглядов", x: "Сезонный режим выборов: 12 вопросов и совпадение с кандидатами. Сначала — отдельное согласие: взгляды — особая категория данных, ответы не покидают телефон." },
    { r: "#/assistant", sel: "#memList", t: "Помощник с памятью", x: "Помнит район, интересы и мнения жителя — по модели открытого ai-memory-service." },
    { r: "#/admin", sel: "#adminKpis", t: "Кабинет администрации", x: "Платящий клиент — администрация: участие, воронка бюджета, представленность групп и социальный эффект для отчёта." },
    { r: "#/report", sel: ".report-kpis", t: "Отчёт для совета", x: "Готовый документ: с чем согласны все, что прошло по бюджету и рекомендации. Скачивается в PDF." },
    { r: "#/cabinet", sel: "#kpis", t: "Кабинет кандидата", x: "Депутаты и кандидаты видят вопросы жителей по важности и отвечают публично." },
    { r: "#/profile", sel: "#privacyCard", t: "Приватность", x: "Взгляды видны только владельцу, голоса анонимны. Согласие на обработку взглядов можно отозвать, данные — скачать или удалить." }
  ];
  let tourStep = -1;
  function startTour() { if (!S.profile) finishOnboarding(DEMO_PROFILE()); tourStep = 0; showTour(); }
  function endTour() { tourStep = -1; $$(".tour").forEach((e) => e.remove()); }
  function showTour() {
    const step = tourStep, st = TOUR[step];
    budgetPreview = st.preview || null;   // предпросмотр проекта на карте только для шага тура, выбор в бюллетене не трогаем
    if (location.hash !== st.r) location.hash = st.r; else render();
    setTimeout(() => {
      if (tourStep !== step) return;
      const el = $(st.sel.split(", ").map((s) => "#main " + s).join(", "));
      $$(".tour").forEach((e) => e.remove());
      const spot = document.createElement("div"); spot.className = "tour tour-spot";
      const tip = document.createElement("div"); tip.className = "tour tour-tip card";
      tip.innerHTML = `<div class="row"><span class="small muted">${tourStep + 1} из ${TOUR.length}</span><span class="spacer"></span><button class="link-btn" data-tour="end">Закрыть</button></div>
        <h3 style="margin:8px 0 6px">${esc(st.t)}</h3><p class="small" style="margin:0 0 14px">${esc(st.x)}</p>
        <div class="row">${tourStep > 0 ? `<button class="btn ghost small" data-tour="prev">Назад</button>` : ""}<span class="spacer"></span><button class="btn small" data-tour="next">${tourStep === TOUR.length - 1 ? "Готово" : "Дальше"}</button></div>`;
      document.body.append(spot, tip);
      if (el && innerWidth <= 860) { el.scrollIntoView({ block: "start", behavior: "instant" }); scrollBy(0, -70); }
      else if (el) el.scrollIntoView({ block: "center", behavior: "instant" });
      if (!el) { spot.style.display = "none"; tip.classList.add("center"); }
      else {
        const r = el.getBoundingClientRect(), p = 8, h = Math.min(r.height, innerHeight * 0.6);
        Object.assign(spot.style, { top: r.top - p + "px", left: r.left - p + "px", width: r.width + p * 2 + "px", height: h + p * 2 + "px" });
        if (innerWidth > 860) {
          const below = r.top + h + 20, tipHeight = tip.offsetHeight;
          tip.style.left = Math.max(16, Math.min(innerWidth - tip.offsetWidth - 16, r.left)) + "px";
          const limit = innerHeight - tipHeight - 12;
          // Под элементом → над ним → если высокий элемент (3D-карта) не оставляет места, внизу внутри него, чтобы верх был виден
          const above = r.top - tipHeight - 16;
          const top = below <= limit ? below : above >= 12 ? above : r.top + h - tipHeight - 16;
          tip.style.top = Math.max(12, Math.min(limit, top)) + "px";
        }
      }
      $$("[data-tour]", tip).forEach((b) => b.addEventListener("click", () => {
        const a = b.dataset.tour; if (a === "end") return endTour();
        if (a === "next" && tourStep === TOUR.length - 1) { endTour(); return; }
        tourStep += a === "next" ? 1 : -1; showTour();
      }));
    }, 150);
  }
  window.addEventListener("resize", () => { if (tourStep >= 0) showTour(); });

  document.addEventListener("click", (e) => {
    if (!headerMenu.contains(e.target) || e.target.closest("[data-qr], [data-tour-start]")) headerMenu.open = false;
    if (e.target.closest("[data-search]")) return openSearch();
    const bell = e.target.closest("[data-bell]"); if (bell) return openNotifs(bell);
    if (e.target.closest("[data-qr]")) return openQR();
    if (e.target.closest("[data-tour-start]")) return startTour();
    if (e.target.closest("[data-font-toggle]")) {
      const on = !bigFont(); if (on) document.documentElement.dataset.size = "lg"; else delete document.documentElement.dataset.size;
      try { localStorage.setItem("vc-font", on ? "lg" : ""); } catch (err) { /* ignore */ } render(); return;
    }
    if (e.target.closest("[data-theme-toggle]")) {
      const next = theme() === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      refreshShell();
      budgetMaps.forEach(view => view.scene?.setTheme(next));
      try { localStorage.setItem("vc-theme", next); } catch (err) { /* ignore */ } return;
    }
    if (e.target.closest("[data-skip]")) { $("#main").focus(); return; }
    const go = e.target.closest("[data-go]:not(a[href])"); if (go) { location.hash = go.dataset.go; return; }
    if (!e.target.closest(".notif-panel")) $$(".notif-panel").forEach((p) => p.remove());
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); }
    if (e.key === "Escape") {
      if (headerMenu.open) { headerMenu.open = false; $("summary", headerMenu).focus(); }
      else if (!$(".layer") && tourStep < 0) closeBudgetPreview(true);
      closeLayers(); if (tourStep >= 0) endTour();
    }
    const modal = $(".modal-bg .modal");   // фокус не уходит из открытого окна за его пределы
    if (modal && e.key === "Tab") {
      const f = $$("a[href], button, input, select, textarea", modal).filter((x) => !x.disabled);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
    }
    if (tourStep >= 0 && e.key === "ArrowRight") { const b = $("[data-tour='next']"); if (b) b.click(); }
    if (tourStep >= 0 && e.key === "ArrowLeft") { const b = $("[data-tour='prev']"); if (b) b.click(); }
  });

  /* ================= МАРШРУТИЗАЦИЯ ================= */
  const sections = [
    { title: "Район", icon: "home", tabs: [["feed", "Лента"], ["calendar", "События"]] },
    { title: "Решения", icon: "consensus", tabs: [["budget", "Бюджет"], ["consensus", "Карта согласия"], ["initiatives", "Инициативы"], ["polls", "Опросы"]] },
    { title: "Выборы", icon: "compass", tabs: [["compass", "Компас"], ["candidates", "Кандидаты"], ["promises", "Обещания"], ["groups", "Группы и дебаты"]] },
    { title: "Помощник", icon: "comment", tabs: [["assistant", "Помощник"], ["academy", "Академия"]] },
    { title: "Профиль", icon: "profile", tabs: [["profile", "Профиль"], ["admin", "Администрация"], ["report", "Отчёт для совета"], ["cabinet", "Кабинет кандидата"]] }
  ];
  const navOf = { candidate: "candidates", group: "groups", lesson: "academy" };
  const sectionLinks = sections.map(({ title, icon, tabs }) => `<a href="#/${tabs[0][0]}">${ic(icon)}<span>${title}</span></a>`).join("");
  $("#nav").innerHTML = sectionLinks;
  $("#tabbar").innerHTML = sectionLinks;
  function renderNavigation(route) {
    const activeTab = navOf[route] || route;
    const section = sections.find(s => s.tabs.some(([tab]) => tab === activeTab));
    const activeHref = "#/" + section.tabs[0][0];
    $$("#nav a, #tabbar a").forEach(a => {
      if (a.getAttribute("href") === activeHref) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    const tabs = $("#subnav");
    tabs.setAttribute("aria-label", `Подразделы «${section.title}»`);
    tabs.innerHTML = section.tabs.map(([tab, title]) =>
      `<a href="#/${tab}"${tab === activeTab ? ' aria-current="page"' : ""}>${title}</a>`).join("");
    const link = tabs.querySelector("[aria-current]");
    if (link.offsetLeft + link.offsetWidth > tabs.clientWidth) tabs.scrollLeft = link.offsetLeft - 8;
    else tabs.scrollLeft = 0;
  }
  let lastRoute = "";
  function render() {
    clearTimers();
    if (!S.profile) return renderOnboarding();
    $("#onboard").hidden = true; document.body.classList.remove("ob-mode"); closeLayers(); refreshShell();
    let [route, arg] = (location.hash.replace(/^#\/?/, "") || "feed").split("/");
    if (!Object.prototype.hasOwnProperty.call(views, route)) route = "feed";   // не пускаем «toString», «__proto__» и т. п.
    if (route !== "budget" || pbTab !== "vote" || S.pb.submitted) closeBudgetPreview();
    if (route === "compass" && arg === "retake" && lastRoute.indexOf("compass") !== 0) cq = 0;
    if (route !== "initiatives" && editorHandle) { editorHandle.destroy(); editorHandle = null; initForm = false; }
    const main = $("#main");
    main.dataset.route = route;
    main.innerHTML = views[route](arg);
    if (binders[route]) binders[route](arg);
    if (lastRoute !== route + (arg || "")) renderNavigation(route);
    if (lastRoute !== route + (arg || "")) {
      window.scrollTo(0, 0); headerMenu.open = false;
      if (lastRoute && tourStep < 0) $("#main").focus({ preventScroll: true });   // скринридер услышит новый экран
    }
    lastRoute = route + (arg || "");
  }
  window.addEventListener("hashchange", render);
  if (/[?&]demo=1/.test(location.search) && !S.profile) finishOnboarding(DEMO_PROFILE());
  // Корзина, собранная на 3D-макете главной страницы, переезжает в голосование (только известные проекты и в пределах бюджета)
  try {
    const raw = sessionStorage.getItem("vc-pb-picks");
    if (raw !== null) {
      sessionStorage.removeItem("vc-pb-picks");
      const ids = JSON.parse(raw), ok = []; let sum = 0;
      if (Array.isArray(ids) && !S.pb.submitted) {
        ids.forEach((id) => { const p = D.budget.projects.find((x) => x.id === id); if (p && !ok.includes(p.id) && sum + p.cost <= D.budget.total) { ok.push(p.id); sum += p.cost; } });
        if (ok.length) { S.pb.picks = ok; save(); setTimeout(() => toast("Корзина с главной страницы перенесена"), 400); }
      }
    }
  } catch (e) { /* испорченные данные — просто не переносим */ }
  render();
  if (/[?&]tour=1/.test(location.search)) setTimeout(startTour, 400);
  if (location.search) history.replaceState(null, "", location.pathname + location.hash);
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
