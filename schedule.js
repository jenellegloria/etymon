// schedule.js — which puzzle is live on which day.
// Load order: roots.js → puzzles.js → schedule.js
//
// Puzzles 1–25 ran daily from LAUNCH with no gaps, so their date is LAUNCH + (id − 1).
// Every puzzle after that MUST have an explicit `date: 'YYYY-MM-DD'` field.
// Days with no puzzle show the "taking a break" screen instead of replaying old puzzles.
// Puzzles flip at midnight America/New_York.

const LAUNCH = '2026-03-09'; // Day 1 = Monday March 9

// Today's date (YYYY-MM-DD) in New York, regardless of the player's location.
// Preview: on localhost only, add ?date=YYYY-MM-DD to see the site as it will look on that day,
// e.g. http://localhost:3000/?date=2026-12-07 (has no effect on the live site).
function getESTDateStr() {
  try {
    const preview = new URLSearchParams(location.search).get('date');
    if (preview && /^\d{4}-\d{2}-\d{2}$/.test(preview) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return preview;
  } catch (e) { /* not in a browser */ }
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

// Add n days to a YYYY-MM-DD string (noon UTC avoids DST off-by-one errors).
function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function puzzleDateStr(p) {
  return p.date || addDays(LAUNCH, p.id - 1);
}

// Format a YYYY-MM-DD string for display, e.g. { month: 'long', day: 'numeric' }.
function formatDateStr(dateStr, opts) {
  return new Date(dateStr + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
}

function formatPuzzleDate(p, opts) {
  return formatDateStr(puzzleDateStr(p), opts);
}

function isReleased(p, todayStr = getESTDateStr()) {
  return puzzleDateStr(p) <= todayStr;
}

function puzzleForDate(dateStr) {
  return WORDS.find(p => puzzleDateStr(p) === dateStr) || null;
}

// First puzzle scheduled after the given date, or null.
function nextPuzzleAfter(dateStr) {
  return WORDS
    .filter(p => puzzleDateStr(p) > dateStr)
    .sort((a, b) => puzzleDateStr(a).localeCompare(puzzleDateStr(b)))[0] || null;
}

// Most recent puzzle on or before the given date, or null.
function latestReleased(dateStr = getESTDateStr()) {
  return WORDS
    .filter(p => puzzleDateStr(p) <= dateStr)
    .sort((a, b) => puzzleDateStr(b).localeCompare(puzzleDateStr(a)))[0] || null;
}

// Milliseconds until the next midnight in New York.
function msUntilNYMidnight() {
  const now = new Date();
  const ny = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const midnight = new Date(ny);
  midnight.setHours(24, 0, 0, 0);
  return midnight - ny;
}

// Score from a saved foundByRoot: only the top 20 words per root count, +3 per self-discovered root.
function scoreFromSave(foundByRoot, selfDiscovered) {
  let pts = 0;
  Object.values(foundByRoot || {}).forEach(list => {
    [...list].sort((a, b) => b.pts - a.pts).slice(0, 20).forEach(e => { pts += e.pts; });
  });
  return pts + (selfDiscovered || []).length * 3;
}
