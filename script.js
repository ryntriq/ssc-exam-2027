// বিষয়ভিত্তিক নিয়ম: প্রশ্নসংখ্যা, উত্তর দিতে হবে, সময় (মিনিট) এখান থেকে বদলান
const RULE = { mcq: 25, mcqMin: 25, short: 7, shortAns: 5, cq: 7, cqAns: 4, writtenMin: 155 };
const DEFAULT_SUBJECTS = {
  physics: { name: 'পদার্থবিজ্ঞান', ...RULE },
  chemistry: { name: 'রসায়ন', ...RULE },
  biology: { name: 'জীববিজ্ঞান', ...RULE },
  hmath: { name: 'উচ্চতর গণিত', ...RULE },
  bangla: { name: 'বাংলা', ...RULE },
};
const REMOVED_SUBJECTS = new Set(['english']);
const SUBJECTS = { ...DEFAULT_SUBJECTS };
const SUBJECTS_FILE = 'subjects.json';
function applyExtraSubjects(extra) {
  if (!extra || typeof extra !== 'object') return;
  Object.entries(extra).forEach(([k, v]) => {
    if (!k || DEFAULT_SUBJECTS[k] || REMOVED_SUBJECTS.has(k)) return;
    const name = typeof v === 'string' ? v : v?.name;
    if (name) SUBJECTS[k] = { ...RULE, ...(typeof v === 'object' ? v : {}), name };
  });
}
function getExtraSubjects() {
  const extra = {};
  Object.entries(SUBJECTS).forEach(([k, v]) => {
    if (!DEFAULT_SUBJECTS[k]) extra[k] = { name: v.name, mcq: v.mcq, mcqMin: v.mcqMin, short: v.short, shortAns: v.shortAns, cq: v.cq, cqAns: v.cqAns, writtenMin: v.writtenMin };
  });
  return extra;
}
function loadCustomSubjects() {
  try {
    applyExtraSubjects(JSON.parse(localStorage.getItem('customSubjects') || '{}'));
  } catch {}
}
function saveCustomSubjects() {
  try { localStorage.setItem('customSubjects', JSON.stringify(getExtraSubjects())); } catch {}
}
async function syncSubjectsFromRepo() {
  try {
    const res = await fetch(`${SUBJECTS_FILE}?t=${Date.now()}`);
    if (!res.ok) return;
    const extra = await res.json();
    applyExtraSubjects(extra);
    saveCustomSubjects();
    refreshSubjectSelect();
    if (!exam || exam.paused) home();
  } catch {}
}
async function pushSubjectsToRepo(token) {
  const extra = getExtraSubjects();
  const meta = await gh(`contents/${SUBJECTS_FILE}?ref=${REPO.branch}`, token);
  const bytes = new TextEncoder().encode(JSON.stringify(extra, null, 2));
  let bin = '';
  bytes.forEach(b => bin += String.fromCharCode(b));
  await gh(`contents/${SUBJECTS_FILE}`, token, {
    method: 'PUT',
    body: JSON.stringify({
      message: 'Update custom subjects',
      content: btoa(bin),
      sha: meta?.sha,
      branch: REPO.branch
    })
  });
}
function slugKey(name) {
  const base = String(name || '').trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return base || ('sub_' + Date.now().toString(36));
}
function refreshSubjectSelect() {
  const sel = $('defSubject');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = Object.entries(SUBJECTS).map(([k, s]) => `<option value="${esc(k)}">${esc(s.name)}</option>`).join('');
  if (cur && SUBJECTS[cur]) sel.value = cur;
}
loadCustomSubjects();
// github.io ঠিকানা থেকে repo নিজে ধরে নেয়। custom domain হলে হাতে লিখে দিন।
const REPO = { owner: location.hostname.split('.')[0], repo: location.pathname.split('/')[1] || location.hostname, branch: 'main', file: 'bank.json' };
if (REPO.repo.endsWith('.html')) REPO.repo = location.hostname;

const $ = id => document.getElementById(id);
const app = $('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = s => esc(s).replace(/([_^])(\{([^}]*)\}|[0-9+\-]+|\w)/g, (m, t, a, b) => `<${t === '_' ? 'sub' : 'sup'}>${b ?? a}</${t === '_' ? 'sub' : 'sup'}>`).replace(/\n/g, '<br>');
const bn = n => Number(n).toLocaleString('bn-BD');
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; };

let bank = [], bankError = '', exam = read('exam'), pending = [];

/* ---------- প্রশ্নপত্র ---------- */
function pick(subject, type, n) {
  const seen = read('seen') || [], groups = {};
  shuffle(bank.filter(q => q.subject === subject && q.type === type))
    .sort((a, b) => seen.indexOf(a.id) - seen.indexOf(b.id)) // নতুন প্রশ্ন আগে
    .forEach(q => (groups[q.chapter] ||= []).push(q));
  const lists = shuffle(Object.values(groups)), out = [];
  while (out.length < n && lists.some(l => l.length)) lists.forEach(l => { if (out.length < n && l.length) out.push(l.shift()); });
  return shuffle(out);
}

function home() {
  $('timer').hidden = true; $('openUpload').hidden = false;
  const cards = Object.entries(SUBJECTS).map(([k, s]) => {
    const have = t => bank.filter(q => q.subject === k && q.type === t).length;
    const short = ['mcq', 'short', 'cq'].filter(t => have(t) < s[t]).map(t => `${t.toUpperCase()} আরও ${bn(s[t] - have(t))}টি`);
    const paused = exam && exam.paused && exam.key === k;
    return `<button class="glass" data-start="${k}" ${have('mcq') + have('short') + have('cq') || paused ? '' : 'disabled'}>
      <h3>${s.name}</h3>MCQ ${bn(have('mcq'))}, সংক্ষিপ্ত ${bn(have('short'))}, CQ ${bn(have('cq'))}
      <br><small class="soft">${paused ? 'চলমান পরীক্ষা চালিয়ে যান' : short.length ? 'পূর্ণ প্রশ্নপত্রের জন্য লাগবে: ' + short.join(', ') : 'পূর্ণ প্রশ্নপত্র তৈরি'}</small></button>`;
  }).join('');
  app.innerHTML = `<section><h1>বিষয় বেছে পরীক্ষা দিন</h1><p class="soft">শুরু করলে টাইমার থামানো যাবে না। ${esc(bankError)}</p></section><div class="grid">${cards}</div>`;
}

function start(key) {
  const s = SUBJECTS[key];
  const e = { key, phase: 'mcq', mcq: pick(key, 'mcq', s.mcq), short: pick(key, 'short', s.short), cq: pick(key, 'cq', s.cq), ans: {}, marks: {} };
  write('seen', [...(read('seen') || []), ...[...e.mcq, ...e.short, ...e.cq].map(q => q.id)].slice(-600));
  e.end = Date.now() + s.mcqMin * 60000;
  exam = e;
  if (!e.mcq.length) { e.phase = 'written'; e.end = Date.now() + s.writtenMin * 60000; }
  save(); render();
}
const save = () => write('exam', exam);

function advance(from) {
  const s = SUBJECTS[exam.key];
  if (exam.phase === 'mcq' && (exam.short.length || exam.cq.length)) { exam.phase = 'written'; exam.end = from + s.writtenMin * 60000; }
  else exam.phase = 'result';
  save(); render(); scrollTo(0, 0);
}

function box(id, label, rows = 3) {
  return `<label>${label}<textarea rows="${rows}" data-write="${esc(id)}">${esc(exam.ans[id])}</textarea></label>`;
}
const PARTS = [['ka', 'ক', 1], ['kha', 'খ', 2], ['ga', 'গ', 3], ['gha', 'ঘ', 4]];

function render() {
  if (!exam || exam.paused) return home();
  const s = SUBJECTS[exam.key], p = exam.phase, done = p === 'result';
  $('openUpload').hidden = !done; $('timer').hidden = done;
  const showPassage = passage => passage
    ? `<details class="passage" open><summary>Passage দেখুন / লুকান</summary><p>${fmt(passage)}</p></details>`
    : '';
  let html = '';
  if (p === 'mcq' || done) {
    let lastPassage = '';
    html += exam.mcq.map((q, i) => {
      const a = exam.ans[q.id];
      const psg = q.passage && q.passage !== lastPassage ? (lastPassage = q.passage, showPassage(q.passage)) : '';
      return `<section class="glass">${psg}<h3>${bn(i + 1)}. ${fmt(q.question)}</h3>` + q.options.map((o, j) => {
        const cls = done ? (j === q.answer ? 'right' : j === a ? 'wrong picked' : '') : j === a ? 'picked' : '';
        return `<button class="option ${cls}" data-q="${esc(q.id)}" data-o="${j}" ${done || a !== undefined ? 'disabled' : ''}>${'কখগঘ'[j]}) ${fmt(o)}</button>`;
      }).join('') + (done && q.explanation ? `<p class="soft">${fmt(q.explanation)}</p>` : '') + '</section>';
    }).join('');
  }
  if (p !== 'mcq') {
    const mark = (id, max) => done ? `<label>নিজের নম্বর (সর্বোচ্চ ${bn(max)})<input type="number" min="0" max="${max}" step="0.5" data-mark="${esc(id)}" value="${esc(exam.marks[id])}"></label>` : '';
    const model = t => done ? `<p class="right">আদর্শ উত্তর: ${fmt(t || 'দেওয়া নেই')}</p>` : '';
    const field = (id, label, rows = 3) => done ? `<p><b>${label}</b><br>${fmt(exam.ans[id] || 'টাইপ করা উত্তর নেই')}</p>` : box(id, label, rows);
    if (exam.short.length) {
      let lastShortPassage = '';
      html += `<section><h2>সংক্ষিপ্ত প্রশ্ন: যেকোনো ${bn(s.shortAns)}টি</h2></section>` + exam.short.map((q, i) => {
        const psg = q.passage && q.passage !== lastShortPassage ? (lastShortPassage = q.passage, showPassage(q.passage)) : '';
        return `<section class="glass">${psg}${field(q.id, `${bn(i + 1)}. ${fmt(q.question)}`)}${model(q.answerText)}${mark(q.id, 2)}</section>`;
      }).join('');
    }
    if (exam.cq.length) html += `<section><h2>সৃজনশীল: যেকোনো ${bn(s.cqAns)}টি</h2></section>` + exam.cq.map((q, i) => {
      const singleBox = Boolean(q.singleBox);
      const combinedModel = [q.kaAns, q.khaAns, q.gaAns, q.ghaAns].filter(Boolean).join(' | ');
      const body = singleBox
        ? field(q.id + 'full', 'উত্তর লিখুন', 8) + model(combinedModel)
        : PARTS.map(([k, l]) => field(q.id + k, `${l}) ${fmt(q[k])}`) + model(q[k + 'Ans'])).join('');
      return `<section class="glass">${showPassage(q.passage)}<h3>উদ্দীপক ${bn(i + 1)}</h3><p>${fmt(q.stem)}</p>${body}${mark(q.id, 10)}</section>`;
    }).join('');
  }
  if (done) html = `<section class="glass"><h1>${s.name}: ফলাফল</h1><h2 id="score"></h2><p class="soft">লিখিত অংশে আদর্শ উত্তর দেখে নিজে নম্বর দিন। খাতায় লিখে থাকলেও নম্বর বসাতে পারবেন।</p><button class="primary" data-home>নতুন পরীক্ষা</button></section>` + html;
  else html += `<button class="primary" data-next>${p === 'mcq' ? 'MCQ জমা দিন' : 'খাতা জমা দিন'}</button>`;
  app.innerHTML = html;
  if (done) score(); else tick();
}

function score() {
  const s = SUBJECTS[exam.key];
  const mcq = exam.mcq.filter(q => exam.ans[q.id] === q.answer).length;
  const best = (list, n, max) => list.map(q => Math.min(max, Math.max(0, Number(exam.marks[q.id]) || 0))).sort((a, b) => b - a).slice(0, n).reduce((a, b) => a + b, 0);
  const sh = best(exam.short, s.shortAns, 2), cq = best(exam.cq, s.cqAns, 10);
  const full = exam.mcq.length + Math.min(exam.short.length, s.shortAns) * 2 + Math.min(exam.cq.length, s.cqAns) * 10;
  $('score').textContent = `মোট ${bn(mcq + sh + cq)} / ${bn(full)} (MCQ ${bn(mcq)}, সংক্ষিপ্ত ${bn(sh)}, CQ ${bn(cq)})`;
}

function tick() {
  if (!exam || exam.paused || exam.phase === 'result' || !exam.end) return;
  const left = Math.ceil((exam.end - Date.now()) / 1000);
  if (left <= 0) return advance(exam.end);
  const t = $('timer');
  t.textContent = [left / 3600, left / 60 % 60, left % 60].map(v => String(Math.floor(v)).padStart(2, '0')).join(':');
  t.classList.toggle('low', left < 300);
}

const startDraft = key => {
  if (REMOVED_SUBJECTS.has(key)) return false;
  if (exam && exam.paused && exam.key === key) {
    const s = SUBJECTS[exam.key];
    exam.end = Date.now() + (exam.phase === 'written' ? s.writtenMin : s.mcqMin) * 60000;
    delete exam.pausedAt;
    exam.paused = false; save(); render(); history.pushState({}, ''); return true;
  }
  return false;
};

app.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.start) { if (!startDraft(b.dataset.start)) start(b.dataset.start); }
  else if (b.dataset.q) { if (Date.now() < exam.end) { exam.ans[b.dataset.q] = +b.dataset.o; save(); render(); } else tick(); }
  else if ('next' in b.dataset) { if (confirm('জমা দিলে আর ফেরা যাবে না। জমা দেবেন?')) advance(Date.now()); }
  else if ('home' in b.dataset) { exam = null; localStorage.removeItem('exam'); home(); }
});
app.addEventListener('input', e => {
  const d = e.target.dataset;
  if (d.write) exam.ans[d.write] = e.target.value;
  else if (d.mark) { exam.marks[d.mark] = e.target.value; score(); }
  else return;
  save();
});

/* ---------- upload ---------- */
function parseCSV(text) {
  const rows = [[]]; let cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '').replace(/\r/g, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') { rows.at(-1).push(cell.trim()); cell = ''; if (c === '\n') rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell.trim());
  return rows.filter(r => r.some(Boolean));
}
const subjectKey = v => { const k = Object.keys(SUBJECTS).find(k => [k, SUBJECTS[k].name].includes(v.toLowerCase().trim())); return k && !REMOVED_SUBJECTS.has(k) ? k : undefined; };
const norm = s => String(s).normalize('NFC').toLowerCase().replace(/[\s,;:!?।'"“”‘’]+/g, '').replace(/\.+$/, '');
const text = q => q.type === 'cq' ? [q.stem, q.ka, q.kha, q.ga, q.gha].join(' ') : [q.question, ...[...(q.options || [])].sort()].join(' ');
const key = q => q.type + q.subject + norm(text(q));
const words = q => new Set(text(q).toLowerCase().split(/[\s,;:!?।]+/).filter(Boolean));

function toQuestions(csv, fallback) {
  const [head, ...rows] = parseCSV(csv), isCQ = head?.some(h => h.toLowerCase() === 'stem'), good = [], bad = [], passagePool = {};
  rows.forEach((r, i) => {
    let q, sub, chapter, passage;
    if (isCQ) {
      const [, stem, ka, kha, ga, gha, kaAns, khaAns, gaAns, ghaAns] = r;
      [sub, chapter, passage] = r.slice(10);
      q = stem && ka && kha && ga && gha && { type: 'cq', stem, ka, kha, ga, gha, kaAns, khaAns, gaAns, ghaAns, ...(passage ? { passage } : {}) };
    } else {
      const [, question, opts = '', answer = '', explanation = ''] = r;
      [sub, chapter, passage] = r.slice(5);
      const subject = sub ? subjectKey(sub) : fallback;
      const pKey = `${subject || ''}::${chapter || 'অন্যান্য'}`;
      if (!question && passage) { passagePool[pKey] = passage; return; }
      const effectivePassage = passage || passagePool[pKey] || '';
      const options = opts.split(opts.includes('|') ? '|' : opts.includes(';') ? ';' : ',').map(o => o.trim()).filter(Boolean);
      if (!options.length) q = question && { type: 'short', question, answerText: answer || explanation, ...(effectivePassage ? { passage: effectivePassage } : {}) };
      else {
        const a = answer.toUpperCase();
        let n = 'ABCD'.indexOf(a); if (n < 0) n = 'কখগঘ'.indexOf(a); if (a.length !== 1) n = options.indexOf(answer);
        q = question && options.length > 1 && n >= 0 && n < options.length && { type: 'mcq', question, options, answer: n, explanation, ...(effectivePassage ? { passage: effectivePassage } : {}) };
      }
      if (q && subject) { good.push({ ...q, subject, chapter: chapter || 'অন্যান্য', id: Date.now().toString(36) + '-' + i }); return; }
      bad.push(i + 2);
      return;
    }
    const subject = sub ? subjectKey(sub) : fallback;
    if (q && subject) good.push({ ...q, subject, chapter: chapter || 'অন্যান্য', id: Date.now().toString(36) + '-' + i });
    else bad.push(i + 2);
  });
  return { good, bad };
}

function review(list, existing) {
  const keys = new Set(existing.map(key)), fresh = [], same = [];
  const pool = existing.map(q => [q, words(q)]);
  list.forEach(q => {
    if (keys.has(key(q))) return same.push(q);
    const w = words(q);
    const near = pool.find(([o, v]) => { if (o.type !== q.type || o.subject !== q.subject) return false; let c = 0; w.forEach(x => v.has(x) && c++); return c / (w.size + v.size - c) > .8; });
    keys.add(key(q)); pool.push([q, w]); fresh.push({ q, near: near?.[0] });
  });
  return { fresh, same };
}

const title = q => fmt(q.question || q.stem);
$('file').onchange = async () => {
  const f = $('file').files[0]; if (!f) return;
  const { good, bad } = toQuestions(await f.text(), $('defSubject').value);
  const { fresh, same } = review(good, bank);
  pending = fresh;
  $('report').innerHTML = `<p>নতুন ${bn(fresh.length)}টি, হুবহু duplicate ${bn(same.length)}টি (বাদ যাবে)${bad.length ? `, ভুল row: ${bad.join(', ')}` : ''}</p>`
    + (same.length ? `<details><summary>duplicate গুলো দেখুন</summary>${same.map(q => `<p>${title(q)}</p>`).join('')}</details>` : '')
    + fresh.map((x, i) => x.near ? `<p><input type="checkbox" checked data-keep="${i}" id="k${i}"> <label for="k${i}" style="display:inline">প্রায় একই, রাখব<br>নতুন: ${title(x.q)}<br><span class="soft">আগের: ${title(x.near)}</span></label></p>` : '').join('');
  $('publish').disabled = !fresh.length;
};

async function gh(path, token, opts = {}, raw) {
  const res = await fetch(`https://api.github.com/repos/${REPO.owner}/${REPO.repo}${path && "/" + path}`, { cache: 'no-store', ...opts, headers: { Authorization: `Bearer ${token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' } });
  if (res.status === 404 && !opts.method) return null;
  if (!res.ok) throw new Error(`GitHub error ${res.status}। token-এর permission ও repo দেখুন।`);
  return res.json();
}

$('publish').onclick = async () => {
  const token = $('token').value.trim(), out = $('report');
  if (!token) return alert('GitHub token দিন');
  $('publish').disabled = true;
  try {
    if (!await gh('', token)) throw new Error('Repo পাওয়া যায়নি। app.js-এর REPO দেখুন।');
    const meta = await gh(`contents/${REPO.file}?ref=${REPO.branch}`, token);
    const current = meta ? await gh(`git/blobs/${meta.sha}`, token, {}, true) : [];
    const chosen = pending.filter((_, i) => document.querySelector(`[data-keep="${i}"]`)?.checked ?? true).map(x => x.q);
    const have = new Set(current.map(key)), add = chosen.filter(q => !have.has(key(q)));
    const all = [...current, ...add];
    if (add.length) {
      const bytes = new TextEncoder().encode(JSON.stringify(all)); let bin = '';
      bytes.forEach(b => bin += String.fromCharCode(b));
      await gh(`contents/${REPO.file}`, token, { method: 'PUT', body: JSON.stringify({ message: `Add ${add.length} questions`, content: btoa(bin), sha: meta?.sha, branch: REPO.branch }) });
    }
    if (Object.keys(getExtraSubjects()).length) {
      try { await pushSubjectsToRepo(token); } catch {}
    }
    bank = all; bankError = ''; pending = [];
    out.innerHTML = `<p class="right">${bn(add.length)}টি যোগ হয়েছে। মোট ${bn(all.length)}টি। অন্যদের কাছে দেখাতে ১-২ মিনিট লাগতে পারে।</p>`;
    $('file').value = '';
    if (!exam || exam.paused) home();
  } catch (err) { out.textContent = err.message; $('publish').disabled = false; }
};

function sample(name, rows) {
  const csv = '\uFEFF' + rows.map(r => r.map(v => `"${v}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = name; a.click();
}
const SUBJECT_SAMPLES = {
  english: {
    mcq: [
      ['SL', 'Question', 'Options', 'Answer', 'Explanation', 'Subject', 'Chapter', 'Passage'],
      [1, 'What did Meherjan lose due to river erosion?', 'Land and family|Books|Cars|Houses in Dhaka', 'A', 'River erosion destroyed her land and family.', 'english', 'Meherjan', 'Meherjan lives in a slum on the Sirajganj town protection embankment.']
    ],
    cq: [
      ['SL', 'Stem', 'Ka', 'Kha', 'Ga', 'Gha', 'KaAns', 'KhaAns', 'GaAns', 'GhaAns', 'Subject', 'Chapter'],
      [1, 'Hakaluki Haor is a major wetland in Bangladesh with an area of 18,386 hectares.', 'Area?', 'Districts?', 'Migratory bird?', 'Summary?', '18,386 hectares', 'Maulovibazar & Sylhet', 'Barheaded Goose', 'Write a short summary.', 'english', 'Hakaluki Haor']
    ]
  },
  bangla: {
    mcq: [
      ['SL', 'Question', 'Options', 'Answer', 'Explanation', 'Subject', 'Chapter', 'Passage'],
      [1, '“অপরিচিতা” গল্পের কথক কে?', 'অনুপম|শম্ভুনাথ|হরিশ|বিনুদা', 'A', 'গল্পের কথক অনুপম।', 'bangla', 'অপরিচিতা', '']
    ],
    cq: [
      ['SL', 'Stem', 'Ka', 'Kha', 'Ga', 'Gha', 'KaAns', 'KhaAns', 'GaAns', 'GhaAns', 'Subject', 'Chapter'],
      [1, 'যৌতুক প্রথার বিরুদ্ধে শম্ভুনাথ সেনের দৃঢ় অবস্থান।', 'যৌতুক কী?', 'অনুপমের চরিত্র।', 'উদ্দীপকের ভাব।', 'মূল গল্পের সাথে তুলনা।', 'বিয়ের পণ', 'ভীরু ও পরনির্ভর', 'আত্মসম্মানবোধ', 'বিশ্লেষণমূলক উত্তর', 'bangla', 'অপরিচিতা']
    ]
  }
};
function getSampleRows(type) {
  const sub = $('defSubject')?.value || 'physics';
  const name = SUBJECTS[sub]?.name || sub;
  const preset = SUBJECT_SAMPLES[sub]?.[type];
  if (preset) return preset;
  if (type === 'mcq') {
    return [
      ['SL', 'Question', 'Options', 'Answer', 'Explanation', 'Subject', 'Chapter', 'Passage'],
      [1, `${name} বিষয়ের নমুনা MCQ প্রশ্ন?`, 'বিকল্প ১|বিকল্প ২|বিকল্প ৩|বিকল্প ৪', 'A', `${name} নমুনা ব্যাখ্যা`, sub, 'অধ্যায় ১', ''],
      [2, `${name} বিষয়ের নমুনা সংক্ষিপ্ত প্রশ্ন?`, '', 'নমুনা সংক্ষিপ্ত উত্তর', '', sub, 'অধ্যায় ২', '']
    ];
  }
  return [
    ['SL', 'Stem', 'Ka', 'Kha', 'Ga', 'Gha', 'KaAns', 'KhaAns', 'GaAns', 'GhaAns', 'Subject', 'Chapter'],
    [1, `${name} বিষয়ের নমুনা উদ্দীপক।`, 'ক প্রশ্ন?', 'খ প্রশ্ন?', 'গ প্রশ্ন?', 'ঘ প্রশ্ন?', 'ক উত্তর', 'খ উত্তর', 'গ উত্তর', 'ঘ উত্তর', sub, 'অধ্যায় ১']
  ];
}
$('sampleQ').onclick = () => {
  const sub = $('defSubject')?.value || 'physics';
  sample(`${sub}-mcq-short.csv`, getSampleRows('mcq'));
};
$('sampleC').onclick = () => {
  const sub = $('defSubject')?.value || 'physics';
  sample(`${sub}-cq.csv`, getSampleRows('cq'));
};

// Inject "নতুন Subject যোগ করুন" box inside upload dialog
(function mountAddSubjectUI() {
  const sel = $('defSubject');
  if (!sel || $('addSubjectWrap')) return;
  const wrap = document.createElement('div');
  wrap.id = 'addSubjectWrap';
  wrap.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center';
  wrap.innerHTML = '<input id="newSubName" placeholder="নতুন Subject-এর নাম (যেমন: ICT / হিসাববিজ্ঞান)" style="flex:1;min-width:200px">'
    + '<button type="button" id="addSubBtn">+ Subject যোগ করুন</button>';
  sel.parentElement.after(wrap);
  $('addSubBtn').onclick = async () => {
    const rawName = $('newSubName').value.trim();
    const token = $('token').value.trim();
    if (!rawName) return alert('নতুন Subject-এর নাম লিখুন');
    let key = slugKey(rawName);
    if (SUBJECTS[key] && SUBJECTS[key].name !== rawName) key = key + '_' + Math.random().toString(36).slice(2, 5);
    SUBJECTS[key] = { name: rawName, ...RULE };
    saveCustomSubjects();
    refreshSubjectSelect();
    $('defSubject').value = key;
    $('newSubName').value = '';
    if (!exam || exam.paused) home();
    if (token) {
      try {
        await pushSubjectsToRepo(token);
        $('report').innerHTML = `<p class="right">নতুন Subject "${esc(rawName)}" GitHub-এর ${SUBJECTS_FILE}-এ সেভ হয়েছে।</p>`;
      } catch (err) {
        $('report').textContent = `Subject লোকালি যুক্ত হয়েছে, কিন্তু GitHub-এ সেভ হয়নি: ${err.message}`;
      }
    } else {
      $('report').innerHTML = `<p class="soft">Subject লোকালি যুক্ত হয়েছে। GitHub-এ স্থায়ীভাবে সেভ করতে GitHub token দিয়ে আবার চাপুন বা প্রশ্ন Upload করুন।</p>`;
    }
  };
})();
refreshSubjectSelect();
$('openUpload').onclick = () => $('upload').showModal();
$('closeUpload').onclick = () => $('upload').close();
$('theme').onclick = () => write('day', document.documentElement.classList.toggle('day'));
document.documentElement.classList.toggle('day', !!read('day'));

setInterval(tick, 500);
(async () => {
  render();
  try {
    const res = await fetch(`bank.json?t=${Date.now()}`);
    if (res.ok) bank = await res.json();
    else if (res.status !== 404) throw 0;
  } catch { bankError = 'প্রশ্নভাণ্ডার লোড হয়নি, পেজ refresh দিন।'; }
  await syncSubjectsFromRepo();
  if (!exam || exam.paused) home();
})();

const tools = document.createElement('div');
tools.id = 'tools'; tools.className = 'glass'; app.before(tools);
let lastView = '';
const flags = () => (exam.flags ||= {});

function enhance() {
  const view = exam && !exam.paused ? exam.phase : 'home';
  const changed = view !== lastView; lastView = view;
  app.classList.toggle('enter', changed);
  app.querySelectorAll(':scope>section, .grid>button').forEach((el, i) => el.style.setProperty('--i', Math.min(i, 8)));
  if (changed) app.classList.remove('onlywrong');
  tools.hidden = !exam || exam.paused || view === 'result';
  if (!exam || exam.paused) return;
  if (view === 'result') return result();
  const cards = [...app.querySelectorAll(':scope>section.glass')];
  const list = view === 'mcq' ? exam.mcq : [...exam.short, ...exam.cq];
  cards.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = 'flagbtn' + (flags()[list[i].id] ? ' flag' : '');
    b.textContent = 'পরে দেখব';
    b.onclick = () => { flags()[list[i].id] = !flags()[list[i].id]; b.classList.toggle('flag'); save(); palette(cards, list); };
    c.prepend(b);
  });
  palette(cards, list);
}

function palette(cards, list) {
  const done = q => q.type === 'cq' ? Boolean(exam.ans[q.id + 'full'] || ['ka', 'kha', 'ga', 'gha'].some(k => exam.ans[q.id + k])) : exam.ans[q.id] !== undefined && exam.ans[q.id] !== '';
  const old = tools.querySelector('.nums')?.scrollLeft || 0;
  const n = list.filter(done).length;
  if (!tools.querySelector('.bar')) tools.innerHTML = '<div class="status"></div><div class="bar"><i></i></div><div class="nums"></div>';
  tools.querySelector('.status').textContent = `উত্তর দিয়েছেন ${bn(n)} / ${bn(list.length)}`;
  tools.querySelector('.bar i').style.width = (n / list.length * 100) + '%';
  const nums = tools.querySelector('.nums');
  nums.replaceChildren(...list.map((q, i) => {
    const b = document.createElement('button');
    b.textContent = bn(i + 1);
    b.className = (done(q) ? 'done ' : '') + (flags()[q.id] ? 'flag' : '');
    b.onclick = () => scrollTo({ top: cards[i].getBoundingClientRect().top + scrollY - 200, behavior: 'smooth' });
    return b;
  }));
  nums.scrollLeft = old;
}

function result() {
  const head = app.querySelector('section');
  const cards = [...app.querySelectorAll(':scope>section.glass')].slice(1);
  const chapters = {};
  exam.mcq.forEach((q, i) => {
    const ok = exam.ans[q.id] === q.answer, c = (chapters[q.chapter] ||= [0, 0]);
    c[1]++; if (ok) { c[0]++; cards[i].classList.add('ok'); }
  });
  const right = exam.mcq.filter(q => exam.ans[q.id] === q.answer).length;
  const pct = exam.mcq.length ? Math.round(right / exam.mcq.length * 100) : 0;
  head.insertAdjacentHTML('beforeend', `<div class="ring" style="--p:0"><b></b></div><p>MCQ সঠিকতার হার</p>` +
    Object.entries(chapters).map(([name, [a, b]]) => `<div>${esc(name)}: ${bn(a)}/${bn(b)}<div class="bar"><i style="width:${a / b * 100}%"></i></div></div>`).join('') +
    '<p><button id="wrongOnly">শুধু ভুল MCQ দেখুন</button></p>');
  const ring = head.querySelector('.ring'), t0 = performance.now();
  const step = t => {
    const v = Math.round(pct * Math.max(0, Math.min(1, (t - t0) / 1200)));
    ring.style.setProperty('--p', v); ring.firstChild.textContent = bn(v) + '%';
    if (v < pct) requestAnimationFrame(step);
  };
  step(t0); requestAnimationFrame(step);
  head.querySelector('#wrongOnly').onclick = e => { e.target.textContent = app.classList.toggle('onlywrong') ? 'সব MCQ দেখুন' : 'শুধু ভুল MCQ দেখুন'; };
}

new MutationObserver(enhance).observe(app, { childList: true });
app.addEventListener('input', () => {
  if (!exam || exam.paused || exam.phase !== 'written') return;
  palette([...app.querySelectorAll(':scope>section.glass')], [...exam.short, ...exam.cq]);
});
addEventListener('pointermove', e => {
  const el = e.target.closest?.('.glass'); if (!el) return;
  const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  el.style.setProperty('--x', x + 'px'); el.style.setProperty('--y', y + 'px');
  if (el.matches('.grid button')) { el.style.setProperty('--ry', (x / r.width - .5) * 10 + 'deg'); el.style.setProperty('--rx', (.5 - y / r.height) * 10 + 'deg'); }
});
addEventListener('pointerdown', e => {
  const b = e.target.closest('button'); if (!b) return;
  const r = b.getBoundingClientRect(), s = document.createElement('span');
  s.className = 'ripple'; s.style.left = e.clientX - r.left + 'px'; s.style.top = e.clientY - r.top + 'px';
  b.append(s); setTimeout(() => s.remove(), 600);
});
enhance();

/* ---------- back, ছবি, GPA, print, email ---------- */
const MAIL_URL = 'https://script.google.com/macros/s/AKfycbyWVM_E41nvcAMtMXR14msf7vOUy8mTlzZs0RTKg5vwBTT0e-F0F7m2dEat7s0zdRV44A/exec';

const photoDB = new Promise((ok, no) => { const r = indexedDB.open('ssc-photos', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const idb = async (mode, fn) => { const store = (await photoDB).transaction('p', mode).objectStore('p'); return new Promise((ok, no) => { const r = fn(store); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const photos = async id => (await idb('readonly', s => s.get(id))) || [];
async function shrink(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 1300 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .65);
}
async function gallery(el, id) {
  const list = await photos(id), editable = exam && !exam.paused && exam.phase === 'written';
  el.replaceChildren(...list.map((src, i) => {
    const wrap = document.createElement('figure'), img = new Image(); img.src = src; wrap.append(img);
    if (editable) { const x = document.createElement('button'); x.textContent = 'ছবি মুছুন'; x.onclick = async () => { list.splice(i, 1); await idb('readwrite', s => s.put(list, id)); gallery(el, id); }; wrap.append(x); }
    return wrap;
  }));
}

const grade = p => p >= 80 ? ['A+', 5] : p >= 70 ? ['A', 4] : p >= 60 ? ['A-', 3.5] : p >= 50 ? ['B', 3] : p >= 40 ? ['C', 2] : p >= 33 ? ['D', 1] : ['F', 0];
function sheet() {
  const s = SUBJECTS[exam.key];
  const mcq = exam.mcq.filter(q => exam.ans[q.id] === q.answer).length;
  const best = (l, n, max) => l.map(q => Math.min(max, Math.max(0, +exam.marks[q.id] || 0))).sort((a, b) => b - a).slice(0, n).reduce((a, b) => a + b, 0);
  const wr = best(exam.short, s.shortAns, 2) + best(exam.cq, s.cqAns, 10);
  const wrFull = Math.min(exam.short.length, s.shortAns) * 2 + Math.min(exam.cq.length, s.cqAns) * 10;
  const pct = (mcq + wr) / (exam.mcq.length + wrFull || 1) * 100;
  const failed = (exam.mcq.length && mcq / exam.mcq.length < .33) || (wrFull && wr / wrFull < .33);
  const marked = [...exam.short, ...exam.cq].some(q => exam.marks[q.id]);
  return { mcq, wr, pct, marked, g: failed ? ['F', 0] : grade(pct) };
}
const score0 = score;
score = () => {
  score0(); const r = sheet();
  const own = exam.mcq.length ? grade(r.mcq / exam.mcq.length * 100) : ['F', 0];
  $('score').insertAdjacentHTML('beforeend', r.marked
    ? `<br>মোট গ্রেড ${r.g[0]}, GPA ${r.g[1].toFixed(2)}`
    : `<br>MCQ গ্রেড ${own[0]}, GPA ${own[1].toFixed(2)}<br><small class="soft">লিখিত অংশে নম্বর বসালে মোট GPA দেখাবে</small>`);
};

async function sendMail() {
  const status = $('mailStatus'); if (!status) return;
  exam.sent = true; save(); status.textContent = 'Email পাঠানো হচ্ছে...';
  try {
    const r = sheet(), images = [], name = exam.name || 'নাম নেই', subject = SUBJECTS[exam.key].name;
    const own = grade(r.mcq / (exam.mcq.length || 1) * 100), g = r.marked ? r.g : own;
    const card = 'border:1px solid #d5e2e6;border-radius:10px;padding:12px 14px;margin:10px 0';
    const head = t => `<h3 style="color:#087462;border-bottom:2px solid #087462;padding-bottom:4px;margin-top:26px">${t}</h3>`;
    const typed = v => `<div style="background:#f3f7f8;border-radius:8px;padding:8px 10px;margin:6px 0">${v ? fmt(v) : '<span style="color:#888">টাইপ করেনি</span>'}</div>`;
    const shots = async (id, tag) => (await photos(id)).map((src, i) => {
      const cid = `${tag}_${i}`; images.push({ cid, data: src.split(',')[1] });
      return `<p><img src="cid:${cid}" style="max-width:100%;border-radius:8px;border:1px solid #ccc"></p>`;
    }).join('');
    let html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#10242e;max-width:640px;margin:auto">
      <div style="background:#0b3b44;color:#fff;border-radius:12px;padding:18px"><div style="font-size:22px;font-weight:bold">${esc(name)}</div>${subject}<br>${new Date().toLocaleString('bn-BD')}</div>
      <div style="${card}"><b>MCQ:</b> ${bn(r.mcq)} / ${bn(exam.mcq.length)}<br>${r.marked ? `<b>লিখিত (শিক্ষার্থীর দেওয়া নম্বর):</b> ${bn(r.wr)}<br>` : ''}<b>${r.marked ? 'মোট' : 'MCQ'} গ্রেড:</b> ${g[0]}, GPA ${g[1].toFixed(2)}</div>`;
    html += head('MCQ') + exam.mcq.map((q, i) => {
      const a = exam.ans[q.id], ok = a === q.answer;
      return `<div style="${card};border-left:5px solid ${ok ? '#1a9d6c' : '#c93a3a'}"><b>${bn(i + 1)}. ${fmt(q.question)}</b><br>দিয়েছে: ${a === undefined ? 'উত্তর দেয়নি' : fmt(q.options[a])} ${ok ? '✔' : '✘'}${ok ? '' : `<br>সঠিক: ${fmt(q.options[q.answer])}`}</div>`;
    }).join('');
    html += head('সংক্ষিপ্ত প্রশ্ন');
    for (const [i, q] of exam.short.entries()) html += `<div style="${card}"><b>${bn(i + 1)}. ${fmt(q.question)}</b>${typed(exam.ans[q.id])}${await shots(q.id, 'short' + i)}</div>`;
    html += head('সৃজনশীল');
    for (const [i, q] of exam.cq.entries()) { const fullAns = exam.ans[q.id + 'full']; const partsHtml = fullAns !== undefined ? typed(fullAns) : PARTS.map(([k, l]) => `<p style="margin:10px 0 0"><b>${l})</b> ${fmt(q[k])}</p>${typed(exam.ans[q.id + k])}`).join(''); html += `<div style="${card}"><b>উদ্দীপক ${bn(i + 1)}:</b> ${fmt(q.stem)}${partsHtml}` + await shots(q.id, 'cq' + i) + '</div>'; }
    await fetch(MAIL_URL, { method: 'POST', mode: 'no-cors', body: JSON.stringify({ subject: `${name} | ${subject} | GPA ${g[1].toFixed(2)}`, html: html + '</div>', images }) });
    status.textContent = 'উত্তরপত্র শিক্ষকের email-এ পাঠানো হয়েছে।';
  } catch { exam.sent = false; save(); status.textContent = 'Email যায়নি। Internet দেখে আবার পাঠান।'; }
}

const start0 = start;
const who = document.createElement('dialog');
who.className = 'glass';
who.innerHTML = '<form method="dialog"><h2>পরীক্ষার্থীর নাম</h2><label>আপনার পুরো নাম<input id="whoName" required maxlength="60"></label><p class="soft">জমা দিলে আপনার উত্তর শিক্ষকের email-এ যাবে।</p><button class="primary" value="go">পরীক্ষা শুরু করুন</button> <button value="no" formnovalidate>বাতিল</button></form>';
document.body.append(who);
let chosen = '';
start = key => { chosen = key; who.returnValue = ''; who.showModal(); };
who.onclose = () => {
  const name = $('whoName').value.trim();
  if (who.returnValue !== 'go' || !name) return;
  idb('readwrite', s => s.clear()).catch(() => { });
  start0(chosen); exam.name = name; save(); history.pushState({}, '');
};

const backBtn = document.createElement('button'); backBtn.textContent = 'ফিরে যান';
const sizeBtn = document.createElement('button'); sizeBtn.textContent = 'লেখা বড় / ছোট';
$('theme').before(backBtn, sizeBtn);
sizeBtn.onclick = () => write('big', document.body.classList.toggle('big'));
document.body.classList.toggle('big', !!read('big'));
const quit = () => {
  if (!exam || exam.phase === 'result') return true;
  exam.paused = true; delete exam.end; delete exam.pausedAt; save(); home(); return true;
};
backBtn.onclick = quit;
addEventListener('popstate', () => { if (exam && exam.phase !== 'result' && !exam.paused) quit(); });
if (exam && exam.phase !== 'result' && !exam.paused) history.pushState({}, '');

function extra() {
  backBtn.hidden = !exam || exam.paused || exam.phase === 'result';
  if (!exam || exam.paused || exam.phase === 'mcq') return;
  const done = exam.phase === 'result';
  const cards = [...app.querySelectorAll(':scope>section.glass')].slice(done ? 1 + exam.mcq.length : 0);
  [...exam.short, ...exam.cq].forEach((q, i) => {
    const card = cards[i]; if (!card) return;
    const box = document.createElement('div'); box.className = 'shots';
    if (!done) {
      const label = document.createElement('label'); label.textContent = 'খাতার ছবি বা screenshot দিন';
      const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*'; input.multiple = true;
      input.onchange = async () => {
        try { const list = await photos(q.id); for (const f of input.files) list.push(await shrink(f)); await idb('readwrite', s => s.put(list, q.id)); gallery(box, q.id); }
        catch { alert('ছবিটা নেওয়া গেল না। JPG বা PNG দিন।'); }
        input.value = '';
      };
      label.append(input); card.append(label);
    }
    card.append(box); gallery(box, q.id);
  });
  if (done) {
    app.querySelector('section').insertAdjacentHTML('beforeend', '<p><button id="printBtn" class="primary">Print / PDF</button> <button id="mailBtn">নম্বরসহ আবার email করুন</button></p><p id="mailStatus"></p>');
    $('printBtn').onclick = () => { app.classList.remove('onlywrong'); print(); };
    $('mailBtn').onclick = sendMail;
    score();
    if (!exam.sent) sendMail();
  }
}
new MutationObserver(extra).observe(app, { childList: true });
extra();

let warned = '';
setInterval(() => {
  if (!exam || exam.paused || exam.phase === 'result' || !exam.end) return;
  const m = Math.ceil((exam.end - Date.now()) / 60000), id = exam.phase + m;
  if ((m === 5 || m === 1) && warned !== id) {
    warned = id; const t = document.createElement('div'); t.className = 'toast'; t.textContent = `আর ${bn(m)} মিনিট বাকি`;
    document.body.append(t); setTimeout(() => t.remove(), 6000);
  }
}, 1000);