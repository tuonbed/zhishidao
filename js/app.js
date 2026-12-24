/* 知识岛大冒险 · 引擎（内容通过 packs/*.js 按需加载，存档按知识点 ID 记录） */
(function () {
  'use strict';

  /* ================= 常量 ================= */
  const CFG = window.KD_CONFIG || {};
  const MANIFEST = Array.isArray(window.KPACKS_MANIFEST) ? window.KPACKS_MANIFEST : [];
  const PACK_CACHE = (window.KPACKS = window.KPACKS || {});

  const SUBJECTS = {
    zh: { name: '语文', icon: '📖', color: '#12a37a', soft: '#e2f7f0' },
    math: { name: '数学', icon: '🔢', color: '#3b82f6', soft: '#e7f1ff' },
    en: { name: '英语', icon: '🔤', color: '#7c5cf0', soft: '#efeaff' },
  };
  const SUBJECT_ORDER = ['zh', 'math', 'en'];
  const GRADE_CN = ['', '一', '二', '三', '四', '五', '六'];
  const SESSION_LEN = 10;
  const UNLOCK_RATE = 0.6;

  const LS_PLAYER = 'kd.player.v1';
  const LS_STATE = 'kd.state.v1';

  /* ================= 小工具 ================= */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = (n) => (n < 10 ? '0' + n : '' + n);
  const fmtDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  function loadJSON(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }
  function saveJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* 存储满/无权限时静默 */ }
  }

  /** 本周起点（周一）的日期串，如 2026-12-21 */
  function weekKey(d) {
    const t = new Date((d || new Date()).getFullYear(), (d || new Date()).getMonth(), (d || new Date()).getDate());
    const day = (t.getDay() + 6) % 7; // 周一=0
    t.setDate(t.getDate() - day);
    return fmtDate(t);
  }
  function weekRangeText() {
    const start = new Date(weekKey() + 'T00:00:00');
    const end = new Date(start); end.setDate(end.getDate() + 6);
    return `${start.getMonth() + 1}/${start.getDate()} - ${end.getMonth() + 1}/${end.getDate()}`;
  }
  function greeting() {
    const h = new Date().getHours();
    if (h < 6) return '夜深了';
    if (h < 11) return '早上好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    return '晚上好';
  }

  /* ================= 存档 ================= */
  let player = null;
  let state = null;

  function defaultState() {
    return { v: 1, prefs: { grade: 4, term: '上', ver: {} }, packs: {} };
  }
  function loadAll() {
    player = loadJSON(LS_PLAYER);
    state = loadJSON(LS_STATE);
    if (!state || state.v !== 1) state = defaultState();
    if (!state.prefs) state.prefs = { grade: 4, term: '上', ver: {} };
    if (!state.prefs.ver) state.prefs.ver = {};
    if (!state.packs) state.packs = {};
  }
  function saveState() { saveJSON(LS_STATE, state); }
  function savePlayer() { saveJSON(LS_PLAYER, player); }

  function packState(packId) {
    if (!state.packs[packId]) state.packs[packId] = { atoms: {}, units: {}, week: {} };
    const ps = state.packs[packId];
    if (!ps.atoms) ps.atoms = {};
    if (!ps.units) ps.units = {};
    if (!ps.week) ps.week = {};
    return ps;
  }
  function weekStat(ps) {
    const wk = weekKey();
    if (!ps.week[wk]) ps.week[wk] = { newAtoms: 0, firstTotal: 0, firstOk: 0, sessions: 0 };
    return ps.week[wk];
  }

  /**
   * 记录一次作答（核心：掌握度挂在知识点 ID 上，换教材不丢）
   *  - t 作答次数 / c 答对次数 / w 答错次数 / first 首次是否答对(1/0/null) / last 时间戳
   */
  function recordAnswer(packId, atomId, correct) {
    const ps = packState(packId);
    const wk = weekStat(ps);
    let a = ps.atoms[atomId];
    if (!a) a = ps.atoms[atomId] = { t: 0, c: 0, w: 0, first: null, last: 0 };
    const isFirst = a.t === 0;
    a.t += 1;
    a.last = Date.now();
    if (isFirst) wk.firstTotal += 1;
    if (correct) {
      a.c += 1;
      if (isFirst) { a.first = 1; wk.firstOk += 1; }
      if (a.c === 1) wk.newAtoms += 1; // 第一次答对 = 新掌握一个知识点
    } else {
      a.w += 1;
      if (isFirst) a.first = 0;
    }
    saveState();
  }

  function atomMastered(packId, atomId) {
    const ps = state.packs[packId];
    return !!(ps && ps.atoms[atomId] && ps.atoms[atomId].c >= 1);
  }

  function packStats(pack) {
    const ps = packState(pack.id);
    const byUnit = {};
    let mastered = 0, total = 0;
    for (const u of pack.units) {
      let m = 0;
      for (const id of u.atoms) { const st = ps.atoms[id]; if (st && st.c >= 1) m++; }
      byUnit[u.id] = { mastered: m, total: u.atoms.length };
      mastered += m; total += u.atoms.length;
    }
    let fOk = 0, fTotal = 0;
    for (const st of Object.values(ps.atoms)) {
      if (st.first === 1) fOk++;
      if (st.first === 0 || st.first === 1) fTotal++;
    }
    const wk = weekStat(ps);
    return { mastered, total, byUnit, fOk, fTotal, accuracy: fTotal ? fOk / fTotal : null, weekNew: wk.newAtoms, weekSessions: wk.sessions };
  }

  /* ================= 内容包 ================= */
  const loadPromises = {};
  function loadPack(entry) {
    if (PACK_CACHE[entry.id]) return Promise.resolve(PACK_CACHE[entry.id]);
    if (loadPromises[entry.id]) return loadPromises[entry.id];
    loadPromises[entry.id] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = entry.file;
      s.onload = () => {
        if (PACK_CACHE[entry.id]) resolve(PACK_CACHE[entry.id]);
        else { delete loadPromises[entry.id]; reject(new Error('内容包格式错误: ' + entry.id)); }
      };
      s.onerror = () => { delete loadPromises[entry.id]; reject(new Error('内容包加载失败: ' + entry.file)); };
      document.head.appendChild(s);
    });
    return loadPromises[entry.id];
  }

  function entriesFor(subject, grade, term) {
    return MANIFEST.filter((m) => m.subject === subject && m.grade === grade && m.term === term);
  }
  function currentEntries() {
    return MANIFEST.filter((m) => m.grade === state.prefs.grade && m.term === state.prefs.term);
  }
  function entryForSubject(subject) {
    const list = entriesFor(subject, state.prefs.grade, state.prefs.term);
    if (!list.length) return null;
    const want = state.prefs.ver[subject];
    return list.find((m) => m.id === want) || list[0];
  }
  async function preloadCurrent() {
    const entries = currentEntries();
    await Promise.all(entries.map((m) => loadPack(m).catch((e) => { console.warn('[kd]', e.message); })));
  }

  function overallStats() {
    let mastered = 0, total = 0, weekNew = 0, fOk = 0, fTotal = 0, sessions = 0;
    for (const m of currentEntries()) {
      const pack = PACK_CACHE[m.id];
      if (!pack) continue;
      const s = packStats(pack);
      mastered += s.mastered; total += s.total; weekNew += s.weekNew;
      fOk += s.fOk; fTotal += s.fTotal; sessions += s.weekSessions;
    }
    return { mastered, total, weekNew, fOk, fTotal, accuracy: fTotal ? fOk / fTotal : null, sessions };
  }

  function myWeekStats() {
    const o = overallStats();
    return {
      weekKey: weekKey(),
      weekMastered: o.weekNew,
      mastered: o.mastered,
      total: o.total,
      completion: o.total ? +(o.mastered / o.total).toFixed(4) : 0,
      firstOk: o.fOk,
      firstTotal: o.fTotal,
      accuracy: o.fTotal ? +(o.fOk / o.fTotal).toFixed(4) : 0,
    };
  }

  /* ================= 音效 & 彩带 ================= */
  let audioCtx = null;
  function beep(ok) {
    if (CFG.sound === false) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t = audioCtx.currentTime;
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      if (ok) { o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(880, t + 0.09); }
      else { o.frequency.setValueAtTime(220, t); o.frequency.setValueAtTime(170, t + 0.1); }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.1, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t); o.stop(t + 0.32);
    } catch (e) { /* 忽略 */ }
  }
  function confetti(n) {
    const fx = $('#fx');
    if (!fx) return;
    const colors = ['#ff5d73', '#ffb020', '#3b82f6', '#12a37a', '#7c5cf0', '#5cc8ff'];
    for (let i = 0; i < n; i++) {
      const d = document.createElement('i');
      d.className = 'confetti';
      d.style.left = Math.random() * 100 + 'vw';
      d.style.background = colors[i % colors.length];
      d.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
      d.style.setProperty('--rot', (Math.random() * 720 - 360) + 'deg');
      d.style.animationDuration = (1.1 + Math.random() * 0.9) + 's';
      d.style.animationDelay = (Math.random() * 0.15) + 's';
      fx.appendChild(d);
      setTimeout(() => d.remove(), 2400);
    }
  }
  let toastTimer = null;
  function toast(msg) {
    let el = $('#toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  /* ================= 路由 ================= */
  let route = { name: 'home' };
  let quiz = null;
  let lastResult = null;
  let boardData = null; // { mode:'cloud'|'local'|'error', rows:[], error }
  let modalState = null; // 临时弹窗状态

  function setTheme(subject) {
    const view = $('#view');
    const meta = subject ? SUBJECTS[subject] : null;
    view.style.setProperty('--c', meta ? meta.color : '#3b82f6');
    view.style.setProperty('--cs', meta ? meta.soft : '#e7f1ff');
  }

  function render() {
    const app = $('#app');
    const view = $('#view');
    const name = route.name;
    const isQuiz = name === 'quiz';
    app.classList.toggle('no-tab', isQuiz);
    const tab = name === 'board' ? 'board' : name === 'report' ? 'report' : 'home';
    document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));

    let html = '';
    if (name === 'home') { setTheme(null); html = viewHome(); }
    else if (name === 'map') { html = viewMap(); }
    else if (name === 'quiz') { html = viewQuiz(); }
    else if (name === 'result') { html = viewResult(); }
    else if (name === 'board') { html = viewBoard(); }
    else if (name === 'report') { html = viewReport(); }
    view.innerHTML = html;

    if (name === 'quiz' && quiz && quiz.phase === 'ask') {
      const inp = $('#answerInput');
      if (inp) { try { inp.focus({ preventScroll: true }); } catch (e) { /* */ } }
    }
    window.scrollTo(0, 0);
  }

  /* ================= 页面：首页 ================= */
  function viewHome() {
    const grade = state.prefs.grade, term = state.prefs.term;
    const all = overallStats();
    const nickname = player ? player.nickname : '小勇士';
    const accText = all.accuracy == null ? '--' : Math.round(all.accuracy * 100) + '%';
    const cards = SUBJECT_ORDER.map((sub) => {
      const meta = SUBJECTS[sub];
      const entry = entryForSubject(sub);
      if (!entry) {
        return `<div class="subj-card off" style="--c:${meta.color};--cs:${meta.soft}">
          <div class="subj-ic">${meta.icon}</div>
          <div class="subj-main">
            <div class="subj-name">${meta.name}<span class="off-tag">内容制作中</span></div>
            <div class="subj-meta"><span>${GRADE_CN[grade]}年级${term}册暂未开放</span></div>
          </div>
          <div class="subj-go">·</div>
        </div>`;
      }
      const pack = PACK_CACHE[entry.id];
      const st = pack ? packStats(pack) : { mastered: 0, total: entry.atoms, weekNew: 0 };
      const p = pct(st.mastered, st.total);
      const verName = `${entry.version.name} · ${GRADE_CN[grade]}年级${term}册`;
      return `<button class="subj-card" data-act="open-subject" data-subject="${sub}" style="--c:${meta.color};--cs:${meta.soft}">
        <div class="subj-ic">${meta.icon}</div>
        <div class="subj-main">
          <div class="subj-name">${meta.name}<span class="subj-ver">${esc(verName)}</span></div>
          <div class="bar"><i style="width:${p}%"></i></div>
          <div class="subj-meta"><span>已掌握 ${st.mastered} / ${st.total} 个知识点</span><span>${p}%</span></div>
        </div>
        <div class="subj-go">›</div>
      </button>`;
    }).join('');

    const anyAvailable = SUBJECT_ORDER.some((s) => !!entryForSubject(s));
    const fallback = anyAvailable ? '' : `<div class="empty">${GRADE_CN[grade]}年级${term}册的内容正在制作中。<br>可以先回到四年级上册体验，或者换一个册次看看。</div>
      <button class="btn primary big" data-act="grade-quick" data-grade="4" data-term="上">去四年级上册</button>`;

    return `
      <header class="topbar">
        <div class="brand"><span class="logo">🏝️</span>知识岛大冒险</div>
        <button class="chip" data-act="open-profile">🐣 <span class="nm">${esc(nickname)}</span> ▾</button>
      </header>
      <section class="hero">
        <div class="hi">${greeting()}，${esc(nickname)}</div>
        <div class="name">今天也来闯关吧！</div>
        <div class="pills">
          <div class="pill"><b>${all.weekNew}</b><span>本周新掌握</span></div>
          <div class="pill"><b>${pct(all.mastered, all.total)}%</b><span>总掌握率</span></div>
          <div class="pill"><b>${accText}</b><span>首次正确率</span></div>
        </div>
      </section>
      <div class="grade-bar">
        <div class="cur">${GRADE_CN[grade]}年级${term}册 <small>${all.total ? `共 ${all.total} 个知识点` : '暂无内容'}</small></div>
        <button class="btn-mini" data-act="open-grade">切换年级/册</button>
      </div>
      <div class="sec-title">选择学科 <small>点一下开始闯关</small></div>
      ${cards}
      ${fallback}
    `;
  }

  /* ================= 页面：关卡地图 ================= */
  function unitUnlocked(pack, idx) {
    if (idx <= 0) return true;
    const prev = pack.units[idx - 1];
    const st = packStats(pack).byUnit[prev.id];
    return st.total > 0 && st.mastered / st.total >= UNLOCK_RATE;
  }

  function viewMap() {
    const sub = route.subject;
    const meta = SUBJECTS[sub];
    setTheme(sub);
    const pack = PACK_CACHE[route.packId];
    const entry = MANIFEST.find((m) => m.id === route.packId);
    if (!pack) return `<div class="empty">内容包还在路上，请返回重试。</div><button class="btn primary big" data-act="back-home">返回首页</button>`;

    const st = packStats(pack);
    const p = pct(st.mastered, st.total);
    const versions = entriesFor(sub, pack.grade, pack.term);
    const verSwitch = versions.length > 1
      ? `<div class="ver-switch">${versions.map((v) => `<button class="ver-chip ${v.id === pack.id ? 'on' : ''}" data-act="switch-version" data-pack="${v.id}">${esc(v.version.name)}</button>`).join('')}</div>`
      : '';

    const rows = pack.units.map((u, i) => {
      const ust = st.byUnit[u.id];
      const unlocked = route.previewAll ? true : unitUnlocked(pack, i);
      const done = ust.total > 0 && ust.mastered >= ust.total;
      const states = !unlocked ? 'locked' : done ? 'done' : 'open';
      const us = packState(pack.id).units[u.id] || { stars: 0, plays: 0 };
      const up = pct(ust.mastered, ust.total);
      const stars = us.stars ? `<span class="stars">${'★'.repeat(us.stars)}${'☆'.repeat(3 - us.stars)}</span>` : '';
      const stateHtml = !unlocked ? '🔒' : done ? '✓' : `开始 ›`;
      const lockTip = !unlocked ? `先完成上一单元 ${Math.round(UNLOCK_RATE * 100)}%` : '';
      return `<div class="unit-row ${states}">
        <div class="unit-rail"><div class="unit-dot">${i + 1}</div><div class="unit-line"></div></div>
        <button class="unit-card" data-act="open-unit" data-unit="${u.id}" ${unlocked ? '' : 'disabled'}>
          <div class="unit-main">
            <div class="unit-name">${esc(u.name)}</div>
            <div class="bar thin"><i style="width:${up}%"></i></div>
            <div class="unit-meta"><span>掌握 ${ust.mastered}/${ust.total}</span>${stars}</div>
          </div>
          <div class="unit-state">${lockTip ? `<div style="font-size:10px;font-weight:600;margin-bottom:2px">${lockTip}</div>` : ''}${stateHtml}</div>
        </button>
      </div>`;
    }).join('');

    return `
      <div class="subhead">
        <button class="icon-btn" data-act="back-home" aria-label="返回">‹</button>
        <div class="ttl"><b>${meta.icon} ${meta.name}</b><span>${esc(entry ? entry.title : pack.title)} · ${pack.stats.atoms} 个知识点</span></div>
        <button class="icon-btn" data-act="preview-toggle" title="预览全部关卡" aria-label="预览全部关卡">${route.previewAll ? '🔓' : '🔒'}</button>
      </div>
      ${verSwitch}
      <div class="pack-progress">
        <div class="ring" style="--p:${p}"><b>${p}%</b></div>
        <div class="info">
          <b>已掌握 ${st.mastered} / ${st.total} 个知识点</b>
          <p>本周新掌握 ${st.weekNew} 个${st.accuracy == null ? '' : ` · 首次正确率 ${Math.round(st.accuracy * 100)}%`}</p>
          <p style="margin-top:2px">每关掌握 ${Math.round(UNLOCK_RATE * 100)}% 解锁下一关</p>
        </div>
      </div>
      <div class="units">${rows}</div>
    `;
  }

  /* ================= 题目生成 ================= */
  function pickEnglishChoice(pack, atom) {
    const pool = Object.values(pack.atoms).filter((a) => a.id !== atom.id && a.hint && a.hint !== atom.hint);
    shuffle(pool);
    const opts = [atom.hint];
    const seen = new Set(opts);
    for (const a of pool) {
      if (opts.length >= 4) break;
      if (seen.has(a.hint)) continue;
      seen.add(a.hint); opts.push(a.hint);
    }
    if (opts.length < 4) return null; // 词太少无法出选择题时，改用拼写
    shuffle(opts);
    return {
      atomId: atom.id, kind: 'choice', topic: '看单词选意思', big: atom.w,
      sub: '下面哪个是它的中文意思？', opts, answerIdx: opts.indexOf(atom.hint),
      hint: atom.hint ? `“${atom.w}” 的意思是「${atom.hint}」` : '', ex: `${atom.w} = ${atom.hint}`,
    };
  }

  function makeQuestion(pack, atom) {
    if (atom.subject === 'en') {
      const spell = Math.random() < 0.6;
      if (spell || Object.keys(pack.atoms).length < 6) {
        return {
          atomId: atom.id, kind: 'spell', topic: '看中文拼单词', big: atom.hint,
          sub: '看中文，拼出英文单词', answer: atom.w, hint: `首字母是 ${atom.w[0]}，共 ${atom.w.length} 个字母`, ex: `${atom.hint} = ${atom.w}`,
        };
      }
      const q = pickEnglishChoice(pack, atom);
      if (q) return q;
      return { atomId: atom.id, kind: 'spell', topic: '看中文拼单词', big: atom.hint, sub: '看中文，拼出英文单词', answer: atom.w, hint: `首字母是 ${atom.w[0]}，共 ${atom.w.length} 个字母`, ex: `${atom.hint} = ${atom.w}` };
    }
    const item = atom.items[Math.floor(Math.random() * atom.items.length)];
    if (item.k === 'choice') {
      const pairs = item.opts.map((text, i) => ({ text, ok: i === item.a }));
      shuffle(pairs);
      return {
        atomId: atom.id, kind: 'choice', topic: atom.name,
        q: item.q, opts: pairs.map((p) => p.text), answerIdx: pairs.findIndex((p) => p.ok),
        hint: item.hint || '', ex: item.ex || '',
      };
    }
    const ans = String(item.a);
    return {
      atomId: atom.id, kind: 'input', topic: atom.name,
      q: item.q, answer: ans, numeric: /^-?\d+(\.\d+)?$/.test(ans),
      hint: item.hint || '', ex: item.ex || '',
    };
  }

  function buildQuestions(pack, unit) {
    const ps = packState(pack.id);
    const tiers = [[], [], []];
    for (const id of unit.atoms) {
      const atom = pack.atoms[id];
      if (!atom) continue;
      const st = ps.atoms[id];
      const c = st ? st.c : 0;
      tiers[c === 0 ? 0 : c === 1 ? 1 : 2].push(atom);
    }
    tiers.forEach(shuffle);
    const picked = [].concat(tiers[0], tiers[1], tiers[2]).slice(0, SESSION_LEN);
    shuffle(picked);
    return picked.map((a) => makeQuestion(pack, a));
  }

  /* ================= 答题 ================= */
  function startSession(packId, unitId) {
    const pack = PACK_CACHE[packId];
    if (!pack) return;
    const unit = pack.units.find((u) => u.id === unitId);
    if (!unit) return;
    const qs = buildQuestions(pack, unit);
    if (!qs.length) { toast('这一关还没有题目'); return; }
    quiz = { packId, unitId, qs, idx: 0, correct: 0, streak: 0, bestStreak: 0, phase: 'ask', chosen: null, draft: '', submitted: null, lastOk: null, hintShown: false, newMastered: 0, wrongAtoms: [] };
    route = { name: 'quiz' };
    render();
  }

  function normAnswer(s) {
    return String(s == null ? '' : s).trim().toLowerCase()
      .replace(/[\s,，]/g, '')
      .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  }

  function settle(ok) {
    const q = quiz.qs[quiz.idx];
    quiz.phase = 'done';
    quiz.lastOk = ok;
    if (ok) { quiz.correct += 1; quiz.streak += 1; quiz.bestStreak = Math.max(quiz.bestStreak, quiz.streak); }
    else { quiz.streak = 0; quiz.wrongAtoms.push(q.atomId); }
    const before = atomMastered(quiz.packId, q.atomId);
    recordAnswer(quiz.packId, q.atomId, ok);
    const after = atomMastered(quiz.packId, q.atomId);
    if (after && !before) quiz.newMastered += 1;
    render();
    if (ok) { confetti(8); beep(true); } else beep(false);
  }

  function answerChoice(idx) {
    if (!quiz || quiz.phase !== 'ask') return;
    const q = quiz.qs[quiz.idx];
    quiz.chosen = idx;
    settle(idx === q.answerIdx);
  }
  function answerInput() {
    if (!quiz || quiz.phase !== 'ask') return;
    const q = quiz.qs[quiz.idx];
    const raw = (quiz.draft || '').trim();
    if (!raw) { toast('先写下答案再确认哦'); return; }
    quiz.submitted = raw;
    settle(normAnswer(raw) === normAnswer(q.answer));
  }
  function nextQuestion() {
    if (!quiz) return;
    if (quiz.idx + 1 < quiz.qs.length) {
      quiz.idx += 1; quiz.phase = 'ask'; quiz.chosen = null; quiz.draft = ''; quiz.submitted = null; quiz.lastOk = null; quiz.hintShown = false;
      render();
    } else finishSession();
  }

  function finishSession() {
    const s = quiz;
    const total = s.qs.length;
    const acc = s.correct / total;
    const stars = acc >= 0.9 ? 3 : acc >= 0.7 ? 2 : acc >= 0.5 ? 1 : 0;
    const ps = packState(s.packId);
    const us = ps.units[s.unitId] || (ps.units[s.unitId] = { stars: 0, plays: 0 });
    us.plays += 1;
    us.stars = Math.max(us.stars, stars);
    weekStat(ps).sessions += 1;
    saveState();

    lastResult = {
      packId: s.packId, unitId: s.unitId, subject: PACK_CACHE[s.packId].subject,
      total, correct: s.correct, accuracy: acc, stars, newMastered: s.newMastered,
      wrongAtoms: s.wrongAtoms.slice(), bestStreak: s.bestStreak,
    };
    quiz = null;
    route = { name: 'result' };
    render();
    if (stars >= 2) confetti(28);
    submitScore(); // 异步上报，不阻塞
  }

  function viewQuiz() {
    const q = quiz.qs[quiz.idx];
    const pack = PACK_CACHE[quiz.packId];
    const unit = pack.units.find((u) => u.id === quiz.unitId);
    const meta = SUBJECTS[pack.subject];
    setTheme(pack.subject);
    const done = quiz.phase === 'done';
    const prog = Math.round(((quiz.idx + (done ? 1 : 0)) / quiz.qs.length) * 100);

    let qmain = '';
    if (q.kind === 'choice') {
      qmain = q.big
        ? `<div class="q-text en">${esc(q.big)}</div><div class="q-sub">${esc(q.sub)}</div>`
        : `<div class="q-text">${esc(q.q)}</div>`;
    } else if (q.kind === 'input') {
      qmain = `<div class="q-text">${esc(q.q)}</div>`;
    } else if (q.kind === 'spell') {
      const n = q.answer.length;
      const boxes = Array.from({ length: n }, (_, i) => {
        const showFirst = quiz.hintShown && i === 0;
        return `<span class="${showFirst ? 'fill' : ''}">${showFirst ? esc(q.answer[0]) : '·'}</span>`;
      }).join('');
      qmain = `<div class="q-text">${esc(q.big)}</div><div class="q-sub" style="text-align:center">${esc(q.sub)}</div><div class="letters">${boxes}</div>`;
    }

    let body = '';
    if (q.kind === 'choice') {
      body = `<div class="opts">${q.opts.map((o, i) => {
        let cls = '';
        if (done) {
          if (i === q.answerIdx) cls = 'correct';
          else if (i === quiz.chosen) cls = 'wrong';
          else cls = 'dim';
        }
        return `<button class="opt ${cls}" data-act="opt" data-idx="${i}" ${done ? 'disabled' : ''}><span class="k">${'ABCD'[i]}</span><span>${esc(o)}</span></button>`;
      }).join('')}</div>`;
    } else {
      const inputmode = q.kind === 'input' && q.numeric ? 'numeric' : 'text';
      const placeholder = q.kind === 'spell' ? '输入英文单词' : '在这里输入答案';
      body = `<div class="answer-box">
          <input id="answerInput" type="text" inputmode="${inputmode}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
                 placeholder="${placeholder}" value="${esc(done ? quiz.submitted || '' : quiz.draft || '')}" ${done ? 'disabled' : ''}>
          <button class="btn primary" data-act="submit-input" ${done ? 'disabled' : ''}>确认</button>
        </div>
        ${q.kind === 'spell' && !done ? `<button class="hint-btn" data-act="hint">💡 提示：首字母</button>` : ''}`;
    }

    let feedback = '';
    if (done) {
      const ok = quiz.lastOk;
      const correctText = q.kind === 'choice' ? q.opts[q.answerIdx] : q.answer;
      const bodyLines = [];
      if (!ok) bodyLines.push(`正确答案：<b>${esc(correctText)}</b>`);
      if (q.ex) bodyLines.push(esc(q.ex));
      if (q.hint && !q.ex) bodyLines.push(esc(q.hint));
      if (q.kind === 'spell' && ok) bodyLines.push(esc(q.ex));
      const isLast = quiz.idx + 1 >= quiz.qs.length;
      feedback = `<div class="feedback ${ok ? 'ok' : 'bad'}">
          <div class="fb-head">${ok ? '🎉 答对啦！' + (quiz.streak >= 3 ? ` 连对 ${quiz.streak} 题` : '') : '💪 没关系，记住它就好'}</div>
          ${bodyLines.length ? `<div class="fb-body">${bodyLines.join('<br>')}</div>` : ''}
          <button class="btn primary big" data-act="next">${isLast ? '看看成绩 🏁' : '下一题 →'}</button>
        </div>`;
    }

    return `
      <div class="quiz-top">
        <button class="icon-btn" data-act="quit-quiz" aria-label="退出本关">✕</button>
        <div class="quiz-prog"><i style="width:${prog}%"></i></div>
        <div class="quiz-count">${quiz.idx + 1}/${quiz.qs.length}</div>
      </div>
      <div class="quiz-card">
        <div class="q-topic">${meta.icon} ${esc(q.topic || unit.name)}</div>
        ${qmain}
        ${body}
      </div>
      ${feedback}
    `;
  }

  /* ================= 页面：结算 ================= */
  function viewResult() {
    const r = lastResult;
    if (!r) { route = { name: 'home' }; return viewHome(); }
    const pack = PACK_CACHE[r.packId];
    const meta = SUBJECTS[r.subject];
    setTheme(r.subject);
    const unit = pack.units.find((u) => u.id === r.unitId);
    const accPct = Math.round(r.accuracy * 100);
    const emoji = r.stars === 3 ? '🏆' : r.stars === 2 ? '🎉' : r.stars === 1 ? '👍' : '💪';
    const title = r.stars === 3 ? '完美通关！' : r.stars === 2 ? '漂亮过关！' : r.stars === 1 ? '完成一关！' : '再试一次会更好';
    const wrong = r.wrongAtoms.map((id) => {
      const a = pack.atoms[id];
      const label = a ? (a.subject === 'en' ? `${a.w}（${a.hint}）` : a.name) : id;
      return `<div class="li"><span>${esc(label)}</span><b>再看一眼</b></div>`;
    }).join('');

    return `
      <div class="result-hero">
        <div class="emoji">${emoji}</div>
        <h2>${title}</h2>
        <div class="big-stars">${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}</div>
        <div style="font-size:13px;color:var(--ink2);font-weight:700">${meta.icon} ${esc(unit.name)}</div>
        <div class="result-stats">
          <div class="rs"><b>${r.correct}/${r.total}</b><span>答对题数</span></div>
          <div class="rs"><b>${accPct}%</b><span>本关正确率</span></div>
          <div class="rs"><b>+${r.newMastered}</b><span>新掌握</span></div>
        </div>
      </div>
      ${wrong ? `<div class="result-list"><h4>这关需要多看一眼的知识点</h4>${wrong}</div>` : `<div class="note">这一关全部答对，没有错题 🎯</div>`}
      <button class="btn primary big" data-act="again">再来一组</button>
      <div style="display:flex;gap:10px">
        <button class="btn ghost" style="flex:1" data-act="back-map">返回关卡地图</button>
        <button class="btn ghost" style="flex:1" data-act="back-home">回到首页</button>
      </div>
    `;
  }

  /* ================= 排行榜 ================= */
  async function cloudCall(action, payload) {
    const url = CFG.cloudbase && CFG.cloudbase.leaderboardUrl;
    if (!url) throw new Error('未配置云端地址');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ action }, payload || {})),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || (data && data.code !== 0)) throw new Error((data && data.msg) || ('HTTP ' + res.status));
      return data.data;
    } finally {
      clearTimeout(timer);
    }
  }

  function submitScore() {
    const url = CFG.cloudbase && CFG.cloudbase.leaderboardUrl;
    if (!url || !player) return;
    const s = myWeekStats();
    if (!s.total) return;
    cloudCall('submit', Object.assign({ pid: player.pid, nickname: player.nickname }, s))
      .catch((e) => console.warn('[kd] 成绩上报失败:', e.message));
  }

  async function openBoard() {
    route = { name: 'board' };
    boardData = null;
    render();
    await refreshBoard();
  }
  async function refreshBoard() {
    const wk = weekKey();
    const url = CFG.cloudbase && CFG.cloudbase.leaderboardUrl;
    if (!url) { boardData = { mode: 'local', rows: [] }; if (route.name === 'board') render(); return; }
    try {
      const data = await cloudCall('top', { weekKey: wk });
      boardData = { mode: 'cloud', rows: (data && data.rows) || [] };
    } catch (e) {
      boardData = { mode: 'error', rows: [], error: e.message };
    }
    if (route.name === 'board') render();
  }

  function localRow() {
    const s = myWeekStats();
    return {
      pid: player ? player.pid : '', nickname: player ? player.nickname : '我',
      weekMastered: s.weekMastered, completion: s.completion, accuracy: s.accuracy,
      mastered: s.mastered, total: s.total,
    };
  }

  function boardRowHtml(r, i, isMe) {
    const rk = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : String(i + 1);
    const topCls = i < 3 ? `top${i + 1}` : '';
    const comp = Math.round((r.completion || 0) * 100);
    const acc = r.firstTotal || r.accuracy ? Math.round((r.accuracy || 0) * 100) + '%' : '--';
    return `<div class="board-row ${topCls} ${isMe ? 'me' : ''}">
      <div class="rk">${rk}</div>
      <div class="nm">${esc(r.nickname)}${isMe ? ' <small style="display:inline;color:var(--c)">（我）</small>' : ''}<small>已掌握 ${r.mastered || 0} 个知识点</small></div>
      <div class="v main">+${r.weekMastered || 0}</div>
      <div class="v">${comp}%</div>
      <div class="v">${acc}</div>
    </div>`;
  }

  function viewBoard() {
    setTheme(null);
    const mine = localRow();
    let inner = '';
    if (!boardData) {
      inner = `<div style="padding:14px"><div class="skeleton" style="height:52px;margin-bottom:10px"></div><div class="skeleton" style="height:52px;margin-bottom:10px"></div><div class="skeleton" style="height:52px"></div></div>`;
    } else {
      const rows = boardData.mode === 'cloud' ? boardData.rows : [mine];
      const list = rows.length
        ? rows.map((r, i) => boardRowHtml(r, i, r.pid === (player && player.pid))).join('')
        : `<div class="board-empty">本周还没有人上榜。<br>完成一关，成为第一个吧！</div>`;
      inner = `<div class="board-cols"><div>排名</div><div>小勇士</div><div style="text-align:right">本周掌握</div><div style="text-align:right">完成率</div><div style="text-align:right">正确率</div></div>${list}`;
    }
    const cloudOn = !!(CFG.cloudbase && CFG.cloudbase.leaderboardUrl);
    let note = '';
    if (!cloudOn) note = `云端排行榜还没连接，现在显示的是本机成绩（同一台设备有效）。连接后就能和同学比一比。`;
    else if (boardData && boardData.mode === 'error') note = `排行榜暂时连不上（${esc(boardData.error)}），已切换为本机成绩。稍后再试试。`;
    else note = `排行榜按「本周新掌握的知识点」排名；完成率和首次正确率作为参考，不刷题、不攀比。`;

    return `
      <header class="topbar">
        <div class="brand"><span class="logo">🏆</span>本周排行榜</div>
        <button class="chip" data-act="refresh-board">🔄 刷新</button>
      </header>
      <div class="board-card">
        <div class="board-head"><b>本周榜</b><span>${weekRangeText()}</span></div>
        ${inner}
      </div>
      ${cloudOn && boardData && boardData.mode === 'cloud' ? `<div class="note">我的本周成绩：+${mine.weekMastered} 个新掌握 · 完成率 ${Math.round(mine.completion * 100)}% · 首次正确率 ${Math.round(mine.accuracy * 100)}%</div>` : ''}
      <div class="note">${note}</div>
    `;
  }

  /* ================= 学习报告 ================= */
  function viewReport() {
    setTheme(null);
    const all = overallStats();
    const entries = currentEntries();
    const perSub = SUBJECT_ORDER.map((sub) => {
      const meta = SUBJECTS[sub];
      const entry = entryForSubject(sub);
      const pack = entry && PACK_CACHE[entry.id];
      if (!pack) return '';
      const s = packStats(pack);
      return `<button class="subj-card" data-act="open-subject" data-subject="${sub}" style="--c:${meta.color};--cs:${meta.soft}">
        <div class="subj-ic">${meta.icon}</div>
        <div class="subj-main">
          <div class="subj-name">${meta.name}<span class="subj-ver">${esc(GRADE_CN[state.prefs.grade])}年级${state.prefs.term}册</span></div>
          <div class="bar"><i style="width:${pct(s.mastered, s.total)}%"></i></div>
          <div class="subj-meta"><span>掌握 ${s.mastered}/${s.total}</span><span>${s.accuracy == null ? '正确率 --' : '首次正确率 ' + Math.round(s.accuracy * 100) + '%'}</span></div>
        </div>
        <div class="subj-go">›</div>
      </button>`;
    }).join('');

    // 错题本：按答错次数排序
    const wrongs = [];
    for (const m of entries) {
      const pack = PACK_CACHE[m.id];
      if (!pack) continue;
      const ps = packState(pack.id);
      for (const atom of Object.values(pack.atoms)) {
        const st = ps.atoms[atom.id];
        if (st && st.w > 0) {
          const label = atom.subject === 'en' ? `${atom.w}（${atom.hint}）` : atom.name;
          wrongs.push({ subject: atom.subject, label, w: st.w, ok: st.c >= 1 });
        }
      }
    }
    wrongs.sort((a, b) => b.w - a.w);
    const wrongHtml = wrongs.length
      ? wrongs.slice(0, 12).map((x) => `<div class="wrong-item"><span class="tag" style="--cs:${SUBJECTS[x.subject].soft};--c:${SUBJECTS[x.subject].color}">${SUBJECTS[x.subject].name}</span><span class="t">${esc(x.label)}</span><span class="w">错 ${x.w} 次${x.ok ? ' · 已会' : ''}</span></div>`).join('')
      : '<div class="board-empty">还没有错题记录，继续保持！</div>';

    const accText = all.accuracy == null ? '--' : Math.round(all.accuracy * 100) + '%';
    return `
      <header class="topbar">
        <div class="brand"><span class="logo">📊</span>学习报告</div>
        <button class="chip" data-act="open-profile">🐣 <span class="nm">${esc(player ? player.nickname : '小勇士')}</span> ▾</button>
      </header>
      <div class="report-grid">
        <div class="rc"><b>${all.mastered}/${all.total}</b><span>已掌握知识点</span><small>掌握率 ${pct(all.mastered, all.total)}%</small></div>
        <div class="rc"><b>+${all.weekNew}</b><span>本周新掌握</span><small>本周练习 ${all.sessions} 局</small></div>
        <div class="rc"><b>${accText}</b><span>首次正确率</span><small>第一次作答就对的比例</small></div>
        <div class="rc"><b>${wrongs.length}</b><span>错题本知识点</span><small>${GRADE_CN[state.prefs.grade]}年级${state.prefs.term}册</small></div>
      </div>
      <div class="sec-title">各学科掌握情况</div>
      ${perSub || `<div class="empty">这个册次的内容还在制作中。</div>`}
      <div class="sec-title">错题本 <small>错得最多的知识点</small></div>
      <div class="board-card" style="padding:6px 16px">${wrongHtml}</div>
      <div class="note">学习记录只保存在这台设备的浏览器里；换设备登录同一个昵称不会自动同步进度（排行榜数据除外）。家长可在这里查看掌握率、首次正确率与易错知识点。</div>
    `;
  }

  /* ================= 弹窗 ================= */
  function openModal(html, opts) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal">${html}</div>`;
    root.classList.add('show');
    root.dataset.dismissible = opts && opts.dismissible === false ? '0' : '1';
    modalState = (opts && opts.state) || null;
  }
  function closeModal() {
    const root = $('#modal-root');
    root.classList.remove('show');
    root.innerHTML = '';
    modalState = null;
  }

  function openNicknameModal(firstRun) {
    const cur = player ? player.nickname : '';
    const suggest = ['小海豚', '小橘猫', '小火箭', '小鲸鱼', '小企鹅', '小恐龙', '小蘑菇', '小星星'][Math.floor(Math.random() * 8)];
    openModal(`
      <h3>${firstRun ? '欢迎来到知识岛 🏝️' : '改个昵称'}</h3>
      <p class="sub">${firstRun ? '给自己取个昵称吧，排行榜上就用它。' : '昵称会显示在排行榜上，最多 8 个字。'}</p>
      <input class="text" id="nickInput" maxlength="8" placeholder="${suggest}" value="${esc(cur)}" autocomplete="off">
      <div id="nickErr" style="color:#e5484d;font-size:12px;font-weight:700;margin-top:8px;min-height:16px"></div>
      <div class="row">
        ${firstRun ? '' : '<button class="btn ghost" data-act="modal-close">取消</button>'}
        <button class="btn primary" data-act="save-nickname">${firstRun ? '开始冒险 →' : '保存'}</button>
      </div>
    `, { dismissible: !firstRun, state: { firstRun: !!firstRun } });
    setTimeout(() => { const el = $('#nickInput'); if (el) el.focus(); }, 60);
  }

  function saveNickname() {
    const el = $('#nickInput');
    const err = $('#nickErr');
    let name = (el ? el.value : '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
    if (Array.from(name).length < 2 || Array.from(name).length > 8) {
      if (err) err.textContent = '昵称要 2 ~ 8 个字哦';
      return;
    }
    const firstRun = modalState && modalState.firstRun;
    if (!player) {
      const pid = 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      player = { pid, nickname: name, createdAt: Date.now() };
    } else {
      player.nickname = name;
    }
    savePlayer();
    closeModal();
    if (firstRun) { confetti(30); toast('出发！先去闯第一关吧'); }
    render();
    if (firstRun) submitScore();
  }

  function openProfileModal() {
    const grade = state.prefs.grade, term = state.prefs.term;
    const all = overallStats();
    openModal(`
      <h3>我的档案</h3>
      <p class="sub">${esc(player ? player.nickname : '小勇士')} · 已掌握 ${all.mastered}/${all.total} 个知识点</p>
      <div class="menu-list">
        <button data-act="open-nickname">✏️ 修改昵称 <span>${esc(player ? player.nickname : '')}</span></button>
        <button data-act="open-grade">📚 切换年级 / 册 <span>${GRADE_CN[grade]}年级${term}册</span></button>
        <button class="danger" data-act="ask-reset">🗑️ 重置本机学习进度 <span>不可恢复</span></button>
      </div>
      <div class="row"><button class="btn ghost" style="flex:1" data-act="modal-close">关闭</button></div>
    `);
  }

  function openGradeModal() {
    const g = state.prefs.grade, t = state.prefs.term;
    modalState = { grade: g, term: t };
    renderGradeModal();
  }
  function renderGradeModal() {
    const { grade, term } = modalState;
    openModal(`
      <h3>选择年级和册次</h3>
      <p class="sub">不同版本 / 年级 / 册的内容会陆续上线，已上线的都可以直接切换。</p>
      <div class="grade-grid">${[1, 2, 3, 4, 5, 6].map((n) => `<button class="${n === grade ? 'on' : ''}" data-act="grade-pick" data-grade="${n}">${GRADE_CN[n]}年级</button>`).join('')}</div>
      <div class="seg" style="margin-bottom:14px">
        <button class="${term === '上' ? 'on' : ''}" data-act="term-pick" data-term="上">上册</button>
        <button class="${term === '下' ? 'on' : ''}" data-act="term-pick" data-term="下">下册</button>
      </div>
      <div class="note" style="margin-bottom:12px">${gradeAvailableText(grade, term)}</div>
      <div class="row">
        <button class="btn ghost" data-act="modal-close">取消</button>
        <button class="btn primary" data-act="grade-apply">确定切换</button>
      </div>
    `, { state: modalState });
  }
  function gradeAvailableText(grade, term) {
    const subs = SUBJECT_ORDER.filter((s) => entriesFor(s, grade, term).length);
    if (!subs.length) return `${GRADE_CN[grade]}年级${term}册：内容制作中，暂未开放。`;
    return `${GRADE_CN[grade]}年级${term}册：可玩 ${subs.map((s) => SUBJECTS[s].name).join('、')}。`;
  }
  async function applyGrade() {
    if (!modalState) return;
    state.prefs.grade = modalState.grade;
    state.prefs.term = modalState.term;
    saveState();
    const g = state.prefs.grade, t = state.prefs.term, term = t;
    closeModal();
    toast(`已切换到${GRADE_CN[g]}年级${term}册`);
    await preloadCurrent();
    route = { name: 'home' };
    render();
  }

  function askReset() {
    openModal(`
      <h3>重置学习进度？</h3>
      <p class="sub">会清空这台设备上的所有掌握记录、错题本和排行成绩（昵称保留），且无法恢复。</p>
      <div class="row">
        <button class="btn ghost" data-act="open-profile">再想想</button>
        <button class="btn" style="background:#ff5d73;color:#fff" data-act="do-reset">确定重置</button>
      </div>
    `);
  }
  function doReset() {
    state = defaultState();
    state.prefs.grade = 4; state.prefs.term = '上';
    saveState();
    closeModal();
    toast('已重置，从头开始冒险');
    route = { name: 'home' };
    render();
  }

  function confirmQuitQuiz() {
    if (!quiz || quiz.phase === 'done' || quiz.idx === 0 && quiz.correct === 0) { /* 直接退出 */ }
    openModal(`
      <h3>要退出这一关吗？</h3>
      <p class="sub">已经答过的题会保留掌握记录，没答完的题不算。</p>
      <div class="row">
        <button class="btn ghost" data-act="modal-close">继续答题</button>
        <button class="btn primary" data-act="do-quit-quiz">退出</button>
      </div>
    `);
  }

  /* ================= 交互 ================= */
  function switchTab(tab) {
    if (tab === 'home') { route = { name: 'home' }; render(); }
    else if (tab === 'board') { openBoard(); }
    else if (tab === 'report') { route = { name: 'report' }; render(); }
  }

  async function openSubject(subject) {
    const entry = entryForSubject(subject);
    if (!entry) { toast('这个册次的内容还在制作中'); return; }
    try {
      await loadPack(entry);
    } catch (e) {
      toast('内容加载失败，请检查网络后重试'); console.warn(e);
      return;
    }
    route = { name: 'map', subject, packId: entry.id, previewAll: false };
    render();
  }

  async function openUnit(unitId) {
    const pack = PACK_CACHE[route.packId];
    if (!pack) return;
    const idx = pack.units.findIndex((u) => u.id === unitId);
    if (idx < 0) return;
    if (!route.previewAll && !unitUnlocked(pack, idx)) { toast('先把上一关掌握到 60% 再解锁哦'); return; }
    startSession(pack.id, unitId);
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;
    switch (act) {
      case 'tab': switchTab(t.dataset.tab); break;
      case 'open-profile': openProfileModal(); break;
      case 'open-nickname': openNicknameModal(false); break;
      case 'save-nickname': saveNickname(); break;
      case 'modal-close': closeModal(); break;
      case 'open-grade': openGradeModal(); break;
      case 'grade-pick': if (modalState) { modalState.grade = +t.dataset.grade; renderGradeModal(); } break;
      case 'term-pick': if (modalState) { modalState.term = t.dataset.term; renderGradeModal(); } break;
      case 'grade-apply': applyGrade(); break;
      case 'grade-quick': state.prefs.grade = +t.dataset.grade; state.prefs.term = t.dataset.term; saveState(); preloadCurrent().then(() => { route = { name: 'home' }; render(); }); break;
      case 'ask-reset': askReset(); break;
      case 'do-reset': doReset(); break;
      case 'open-subject': openSubject(t.dataset.subject); break;
      case 'back-home': route = { name: 'home' }; render(); break;
      case 'back-map': route = { name: 'map', subject: lastResult.subject, packId: lastResult.packId, previewAll: false }; render(); break;
      case 'switch-version': loadPack(MANIFEST.find((m) => m.id === t.dataset.pack)).then(() => { route.packId = t.dataset.pack; state.prefs.ver[route.subject] = t.dataset.pack; saveState(); render(); }).catch(() => toast('切换失败')); break;
      case 'preview-toggle': route.previewAll = !route.previewAll; render(); break;
      case 'open-unit': openUnit(t.dataset.unit); break;
      case 'quit-quiz': confirmQuitQuiz(); break;
      case 'do-quit-quiz': {
        closeModal();
        const pid = quiz.packId, sub = PACK_CACHE[pid].subject;
        quiz = null;
        route = { name: 'map', subject: sub, packId: pid, previewAll: false };
        render();
        break;
      }
      case 'opt': answerChoice(+t.dataset.idx); break;
      case 'submit-input': answerInput(); break;
      case 'hint': if (quiz) { quiz.hintShown = true; render(); } break;
      case 'next': nextQuestion(); break;
      case 'again': if (lastResult) startSession(lastResult.packId, lastResult.unitId); break;
      case 'refresh-board': openBoard(); break;
      default: break;
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'answerInput' && quiz) quiz.draft = e.target.value;
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (route.name !== 'quiz' || !quiz) return;
    if (quiz.phase === 'ask') {
      const q = quiz.qs[quiz.idx];
      if (q.kind === 'choice') return;
      e.preventDefault();
      answerInput();
    } else if (quiz.phase === 'done') {
      e.preventDefault();
      nextQuestion();
    }
  });

  // 点遮罩关闭弹窗
  document.addEventListener('click', (e) => {
    const root = $('#modal-root');
    if (e.target === root && root.dataset.dismissible !== '0') closeModal();
  });

  // 切回页面时刷新首页（跨天 / 跨周后「本周」数据会变）
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && route.name === 'home') render();
  });

  /* ================= 启动 ================= */
  async function boot() {
    loadAll();
    await preloadCurrent();
    route = { name: 'home' };
    render();
    if (!player) openNicknameModal(true);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // 暴露给调试/自动化测试
  window.__KD__ = {
    get state() { return state; },
    get route() { return route; },
    get quiz() { return quiz; },
    get player() { return player; },
    version: '1.0.0',
  };
})();
