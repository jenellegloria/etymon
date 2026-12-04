#!/usr/bin/env node
// Etymon puzzle checker.
//
//   node tools/check.js                 check every puzzle (offline, fast)
//   node tools/check.js 26 27           check only these puzzle ids
//   node tools/check.js --online 26     also query Datamuse:
//                                         • flags listed words Datamuse doesn't know (possible typos)
//                                         • lists "leaks": real words the root's `forms` patterns would
//                                           accept for 1 pt that aren't in the word list — review these
//                                           for unrelated look-alikes to add to formExclude / exclude
//
// Exit code 1 if any ERROR is found. WARNINGs are worth a look but don't fail.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT_DIR = path.join(__dirname, '..');
const args = process.argv.slice(2);
const online = args.includes('--online');
const onlyIds = args.filter(a => /^\d+$/.test(a)).map(Number);

// ── Load the game data exactly as the browser does ───────────────
const ctx = vm.createContext({ console });
for (const f of ['roots.js', 'puzzles.js', 'schedule.js', 'submissions.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT_DIR, f), 'utf8'), ctx, { filename: f });
}
const { WORDS, ROOTS, puzzleDateStr } = vm.runInContext('({ WORDS, ROOTS, puzzleDateStr })', ctx);

let errors = 0, warnings = 0;
const err = (where, msg) => { errors++; console.log(`  ERROR   ${where}: ${msg}`); };
const warn = (where, msg) => { warnings++; console.log(`  warning ${where}: ${msg}`); };

const LEGACY_MAX_ID = 25; // puzzles after this need an explicit date
const MAX_ROOTS = 5;      // the game has 5 root colours

// ── Whole-schedule checks ────────────────────────────────────────
console.log('Schedule');
const seenIds = new Set(), seenDates = new Map();
WORDS.forEach((p, idx) => {
  const where = `puzzle #${p.id}`;
  if (seenIds.has(p.id)) err(where, 'duplicate id');
  seenIds.add(p.id);
  if (idx > 0 && p.id !== WORDS[idx - 1].id + 1) warn(where, `id doesn't follow #${WORDS[idx - 1].id}`);
  if (p.id > LEGACY_MAX_ID && !p.date) err(where, `needs a date: 'YYYY-MM-DD' field (only puzzles 1–${LEGACY_MAX_ID} use the automatic date)`);
  if (p.date && !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) err(where, `date "${p.date}" isn't YYYY-MM-DD`);
  const d = puzzleDateStr(p);
  if (seenDates.has(d)) err(where, `same date (${d}) as puzzle #${seenDates.get(d)}`);
  seenDates.set(d, p.id);
  if (idx > 0 && d <= puzzleDateStr(WORDS[idx - 1])) warn(where, `date ${d} isn't after the previous puzzle's`);
});

// ── Per-root checks (shared roots are checked once) ──────────────
const checkedRoots = new Set();
const SUSPICIOUS_NOTE = /\b(not from|NOT from|unrelated|see exclude|exclude —|not the greek|not the latin|disputed)\b/i;

function checkRoot(r, where) {
  if (checkedRoots.has(r)) return;
  checkedRoots.add(r);
  for (const k of ['name', 'meaning', 'origin']) if (!r[k]) err(where, `missing ${k}`);
  if (!Array.isArray(r.forms)) err(where, 'forms must be an array (use [] for list-only roots)');
  if (!Array.isArray(r.words) || !r.words.length) { err(where, 'no words'); return; }

  (r.forms || []).forEach(f => { try { new RegExp(f, 'i'); } catch (e) { err(where, `form /${f}/ is not a valid pattern`); } });

  const seen = new Map();
  const tiers = [0, 0, 0, 0, 0, 0];
  r.words.forEach(entry => {
    const [w, tier, note] = entry;
    if (typeof w !== 'string' || !w) { err(where, `bad word entry ${JSON.stringify(entry)}`); return; }
    if (w !== w.toLowerCase()) warn(where, `"${w}" has capitals — players' guesses are lowercased, so it can never match`);
    if (!Number.isInteger(tier) || tier < 1 || tier > 5) err(where, `"${w}" has tier ${tier} (must be 1–5)`);
    else tiers[tier]++;
    if (seen.has(w.toLowerCase())) warn(where, `"${w}" is listed twice${seen.get(w.toLowerCase()) !== tier ? ` (tiers ${seen.get(w.toLowerCase())} and ${tier} — the first one wins)` : ''}`);
    seen.set(w.toLowerCase(), tier);
    if (note && SUSPICIOUS_NOTE.test(note)) warn(where, `"${w}" note suggests it doesn't share the root: "${note.slice(0, 90)}…"`);
  });

  (r.exclude || []).forEach(x => {
    if (!x.word) { err(where, 'exclude entry without a word'); return; }
    if (x.word !== x.word.toLowerCase()) warn(where, `exclude "${x.word}" has capitals — it can never match a guess`);
    if (seen.has(x.word.toLowerCase())) warn(where, `"${x.word}" is in both words and exclude — words wins, so it's accepted. Remove whichever is wrong`);
    if (!x.explanation) warn(where, `exclude "${x.word}" has no explanation`);
  });

  // A formExclude entry that is itself a listed word blocks that word's other forms
  // (plurals, -ing, -ity…), which then get rejected as "doesn't share a root"
  (r.formExclude || []).forEach(fx => {
    if (seen.has(fx.toLowerCase())) warn(where, `formExclude "${fx}" is also a listed word, so its other forms (${fx}s, ${fx}ing…) are rejected`);
  });

  if (r.words.length < 15) warn(where, `only ${r.words.length} words — a thin list for players to explore`);
  if (tiers[3] + tiers[4] + tiers[5] === 0) warn(where, 'no tier 3–5 words, so there are no rare finds');
  console.log(`  ${r.name.padEnd(12)} ${String(r.words.length).padStart(3)} words  tiers 1–5: ${tiers.slice(1).join('/')}  forms: ${(r.forms || []).join(' ') || '(list only)'}`);
}

function checkPuzzle(p) {
  const word = p.segments.map(s => s.text).join('');
  console.log(`\nPuzzle #${p.id} ${word} (${puzzleDateStr(p)})`);
  const where = `#${p.id}`;
  if (!p.roots || !p.roots.length) { err(where, 'no roots'); return; }
  if (p.roots.some(r => !r)) { err(where, 'a root is undefined — check the ROOTS[\'…\'] key spelling'); return; }
  if (p.roots.length > MAX_ROOTS) err(where, `${p.roots.length} roots, but there are only ${MAX_ROOTS} colours`);

  p.segments.forEach(s => {
    if (s.ri !== -1 && !(s.ri >= 0 && s.ri < p.roots.length)) err(where, `segment "${s.text}" points to root ${s.ri}, which doesn't exist`);
    if (s.text !== s.text.toUpperCase()) warn(where, `segment "${s.text}" isn't uppercase`);
  });
  p.roots.forEach((_, i) => { if (!p.segments.some(s => s.ri === i)) warn(where, `root ${i} (${p.roots[i].name}) has no segment in the word`); });

  if (!p.prompt) warn(where, 'no coin-a-word prompt');
  else p.roots.forEach(r => {
    const bare = r.name.replace(/-/g, '').toUpperCase();
    if (!p.prompt.toUpperCase().includes(bare)) warn(where, `prompt doesn't mention ${r.name}`);
  });

  p.roots.forEach((r, i) => checkRoot(r, `#${p.id} ${r.name}`));
}

// Mirrors rootIndicesByForms() in index.html for a single root
function formsAccept(root, word) {
  if ((root.formExclude || []).some(ex => word.includes(ex.toLowerCase()))) return false;
  const test = w => root.forms.some(f => new RegExp(f, 'i').test(w));
  if (test(word)) return true;
  for (const pre of ['under', 'over', 'out', 'non', 'mis', 'dis', 'un', 'in', 'im'])
    if (word.startsWith(pre) && word.length > pre.length + 3 && test(word.slice(pre.length))) return true;
  for (const suf of ['ically', 'ical', 'ally', 'ness', 'ment', 'tion', 'sion', 'ity', 'ous', 'ive', 'ful', 'less', 'ing', 'ed', 'er', 'est', 'ly', 'al', 'ic', 'ise', 'ize', 'ist', 'ism'])
    if (word.endsWith(suf) && word.length > suf.length + 3 && test(word.slice(0, -suf.length))) return true;
  return false;
}

async function datamuse(query) {
  // Retry a few times — long runs make hundreds of requests and the odd one drops
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`https://api.datamuse.com/words?${query}`);
      return await res.json();
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise(r => setTimeout(r, 1000 * attempt));
    }
  }
}

async function onlineChecks(p) {
  console.log(`\nOnline checks for #${p.id}`);
  for (const r of p.roots) {
    const where = `#${p.id} ${r.name}`;
    // 1. Listed words Datamuse doesn't recognise — usually fine for rare words, but catches typos
    const unknown = [];
    for (const [w] of r.words) {
      const data = await datamuse(`sp=${encodeURIComponent(w)}&max=1`);
      if (!data.length || data[0].word.toLowerCase() !== w.toLowerCase()) unknown.push(w);
    }
    if (unknown.length) warn(where, `Datamuse doesn't know: ${unknown.join(', ')} (fine if rare — they still work, they're just matched from the list)`);

    // 2. Leaks: common real words the patterns accept that aren't listed or excluded
    const listed = new Set(r.words.map(([w]) => w.toLowerCase()));
    const excluded = new Set((r.exclude || []).map(x => x.word.toLowerCase()));
    const leaks = new Set();
    for (const f of r.forms) {
      const core = f.replace(/[\^$]/g, '');
      const pattern = f.startsWith('^') ? `${core}*` : f.endsWith('$') ? `*${core}` : `*${core}*`;
      const data = await datamuse(`sp=${encodeURIComponent(pattern)}&max=1000&md=f`);
      data
        .filter(d => /^[a-z]+$/.test(d.word) && !listed.has(d.word) && !excluded.has(d.word) && formsAccept(r, d.word))
        .filter(d => { const fr = parseFloat((d.tags || []).find(t => t.startsWith('f:'))?.slice(2) || '0'); return fr >= 0.5; })
        .forEach(d => leaks.add(d.word));
    }
    if (leaks.size) {
      console.log(`  leaks   ${where}: ${leaks.size} unlisted words the patterns accept for 1 pt. Check none are false cognates:`);
      console.log(`          ${[...leaks].sort().join(', ')}`);
    } else console.log(`  leaks   ${where}: none`);
  }
}

(async () => {
  const targets = onlyIds.length ? WORDS.filter(p => onlyIds.includes(p.id)) : WORDS;
  if (onlyIds.length && targets.length !== onlyIds.length) err('args', `no puzzle with id ${onlyIds.filter(id => !WORDS.some(p => p.id === id)).join(', ')}`);
  targets.forEach(checkPuzzle);
  if (online) for (const p of targets) await onlineChecks(p);
  console.log(`\n${errors} error(s), ${warnings} warning(s)`);
  process.exit(errors ? 1 : 0);
})();
