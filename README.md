A daily word game for finding words that share roots

## Adding puzzles

1. Add roots to `roots.js` (reuse existing ones where you can — `ROOTS['RE']`, `ROOTS['COM']`, …).
2. Add the puzzle to the end of `puzzles.js` with the next `id` and a `date: 'YYYY-MM-DD'`.
   Days without a puzzle show the "taking a break" screen automatically.
3. Check it:
   ```
   node tools/check.js 31            # structure, duplicates, tiers, prompt
   node tools/check.js --online 31   # also lists real words the patterns would accept — look for false cognates
   ```
4. Preview it locally: `node server.js`, then open `http://localhost:3000/?date=YYYY-MM-DD`
   (the `?date=` preview only works on localhost).

Past puzzles appear in the archive automatically. `submissions.js` is optional — add an entry
only for stats, coined words, or a note.
