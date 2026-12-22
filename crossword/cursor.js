// Kreuzworträtsel: die Markierung im Gitter und alles, was beim Tippen mit ihr passiert (ohne DOM, in Node testbar).
//
// Grundideen:
//   - Wer ein Wort ganz ausschreibt, bekommt es auch so. Steht ein Buchstabe schon da (aus einem kreuzenden Wort),
//     springt die Markierung darüber hinweg. Tippt man ihn trotzdem, wird er einfach „bestätigt“ statt ins nächste
//     Feld zu rutschen. Beide Gewohnheiten, mitschreiben oder auslassen, führen zum richtigen Wort.
//   - Fertige Wörter sind fest: Ihre Buchstaben lassen sich weder überschreiben noch löschen (nur mit Fehleranzeige,
//     sonst würde das Festwerden die Lösung verraten).
//   - Ist ein Wort voll, geht es in derselben Richtung mit dem nächsten offenen Wort weiter.
//
// Eine Markierung: { cell, dir, passed, echoed, overwrite, trail, from }
//   passed     gefüllte Felder, über die zuletzt gesprungen wurde (Kandidaten zum Bestätigen)
//   echoed     der zuletzt bestätigte Buchstabe (sonst ''): hier schreibt jemand das ganze Wort mit
//   overwrite  Feld für Feld weitergehen statt zum nächsten leeren (nach dem Antippen eines gefüllten Feldes)
//   trail      gefüllte Felder am Ende des eben beendeten Wortes, die noch mitgetippt werden könnten
//   from       das Wort davor, damit die Rücktaste dorthin zurückführt

import { puzzleOf, setLetter, clearCell, wordDone, wordFull, isLocked, isMarkedWrong } from './data.js';

const ACROSS = 0;
const DOWN = 1;
// So lange nach dem letzten Buchstaben gilt weiteres Tippen noch dem alten Wort. Wer den nächsten Hinweis erst
// lesen muss, braucht länger.
export const TRAIL_MS = 700;

const filled = (game, i) => game.entries[i] !== '.';

function cursorAt(cell, dir, extra = {}) {
  return { cell, dir, passed: [], echoed: '', overwrite: false, trail: [], from: null, ...extra };
}

export function wordAt(game, cursor) {
  if (!cursor) return null;
  const { words, cellWords } = puzzleOf(game);
  const here = cellWords[cursor.cell];
  const position = here[cursor.dir] >= 0 ? here[cursor.dir] : here[1 - cursor.dir];
  return position >= 0 ? words[position] : null;
}

// Ein Wort gilt als erledigt, wenn es stimmt. Ohne Fehleranzeige zählt nur, dass es voll ist.
function finished(game, word, showErrors) {
  return showErrors ? wordDone(game, word) : wordFull(game, word);
}

// Markierung auf ein Wort setzen: erstes leeres Feld, sonst das erste falsche, sonst der Anfang.
export function enterWord(game, word, { showErrors = true, from = null, trail = [] } = {}) {
  const empty = word.cells.findIndex((i) => !filled(game, i));
  if (empty >= 0) return cursorAt(word.cells[empty], word.dir, { passed: word.cells.slice(0, empty), from, trail });
  const wrong = showErrors ? word.cells.findIndex((i) => isMarkedWrong(game, i)) : -1;
  const at = Math.max(0, wrong);
  return cursorAt(word.cells[at], word.dir, { overwrite: true, passed: word.cells.slice(0, at), from, trail });
}

export function firstCursor(game, options = {}) {
  const { across, down, words } = puzzleOf(game);
  const open = [...across, ...down].find((word) => !finished(game, word, options.showErrors ?? true));
  return enterWord(game, open || words[0], options);
}

// Das nächste (delta 1) oder vorherige (-1) offene Wort: erst alle waagerechten, dann alle senkrechten.
export function neighborWord(game, word, delta, { showErrors = true } = {}) {
  const { across, down } = puzzleOf(game);
  const order = [...across, ...down];
  const start = word ? order.indexOf(word) : -1;
  const at = (step) => order[(((start + delta * step) % order.length) + order.length) % order.length];
  for (let step = 1; step <= order.length; step++) {
    const candidate = at(step);
    if (candidate !== word && !finished(game, candidate, showErrors)) return candidate;
  }
  // Alles andere ist erledigt: beim eigenen offenen Wort bleiben, sonst einfach weiterblättern.
  return word && !finished(game, word, showErrors) ? word : at(1);
}

// Ein Feld wurde angetippt. Nochmal dasselbe Feld wechselt die Richtung. Sonst bleibt die Richtung, außer das Wort
// dort ist schon erledigt und das kreuzende noch offen.
export function tapCell(game, cursor, i, { showErrors = true, lastTap = null } = {}) {
  const { words, cellWords, solution } = puzzleOf(game);
  if (solution[i] === '.') return cursor;
  const here = cellWords[i];
  let dir = cursor?.dir ?? ACROSS;
  if (here[dir] < 0) dir = 1 - dir;
  else if (here[1 - dir] >= 0) {
    const again = i === cursor?.cell || i === lastTap;
    const done = (d) => finished(game, words[here[d]], showErrors);
    if (again || (done(dir) && !done(1 - dir))) dir = 1 - dir;
  }
  // Ein festes Feld lässt sich nicht beschreiben: gleich zur ersten offenen Stelle des Wortes.
  if (showErrors && isLocked(game, i)) return enterWord(game, words[here[dir]], { showErrors });
  return cursorAt(i, dir, { overwrite: filled(game, i) });
}

export function turn(game, cursor) {
  const here = puzzleOf(game).cellWords[cursor.cell];
  if (here[1 - cursor.dir] < 0) return cursor;
  return cursorAt(cursor.cell, 1 - cursor.dir, { overwrite: filled(game, cursor.cell) });
}

// Pfeiltasten: quer zum Wort dreht zuerst die Richtung, wenn hier ein Wort kreuzt. Sonst ein Feld weiter,
// über leere Stellen im Gitter hinweg.
export function moveCursor(game, cursor, dx, dy) {
  const { w, h, solution, cellWords } = puzzleOf(game);
  const wanted = dx !== 0 ? ACROSS : DOWN;
  if (cursor.dir !== wanted && cellWords[cursor.cell][wanted] >= 0) return turn(game, cursor);
  let r = Math.floor(cursor.cell / w);
  let c = cursor.cell % w;
  for (;;) {
    r += dy;
    c += dx;
    if (r < 0 || c < 0 || r >= h || c >= w) return cursor;
    if (solution[r * w + c] !== '.') break;
  }
  const i = r * w + c;
  return cursorAt(i, cellWords[i][wanted] >= 0 ? wanted : 1 - wanted, { overwrite: filled(game, i) });
}

// Wohin nach einem Buchstaben auf Position p des Wortes (das Wort ist noch nicht voll).
function advanceInWord(game, word, p, overwrite, locked) {
  const rest = word.cells.slice(p + 1);
  if (overwrite) {
    const step = rest.findIndex((i) => !locked(i));
    if (step >= 0) return cursorAt(rest[step], word.dir, { passed: rest.slice(0, step), overwrite: filled(game, rest[step]) });
  }
  const step = rest.findIndex((i) => !filled(game, i));
  if (step >= 0) return cursorAt(rest[step], word.dir, { passed: rest.slice(0, step) });
  // Dahinter ist alles voll: zurück zur ersten Lücke.
  return cursorAt(word.cells.find((i) => !filled(game, i)), word.dir, { trail: rest });
}

// Ein Buchstabe wurde getippt. Ändert das Spiel und liefert
//   { cursor, kind, cell, completed, failed }
// kind: 'set' eingetragen, 'echo' vorhandenen Buchstaben bestätigt, 'blocked' festes Feld
// completed: Wörter, die dadurch voll und (mit Fehleranzeige) richtig sind; failed: volle Wörter mit Fehlern
export function typeLetter(game, cursor, letter, { showErrors = true, autoNext = true, sinceLast = 0 } = {}) {
  const puzzle = puzzleOf(game);
  const locked = (i) => showErrors && isLocked(game, i);
  const echo = (cell, next) => ({ cursor: next, kind: 'echo', cell, completed: [], failed: [] });

  // Das Ende des vorigen Wortes wird noch mitgetippt.
  if (cursor.trail.length > 0) {
    const [cell, ...trail] = cursor.trail;
    if (sinceLast <= TRAIL_MS && game.entries[cell] === letter) return echo(cell, { ...cursor, trail });
    cursor = { ...cursor, trail: [] };
  }

  let target = cursor.cell;
  let { overwrite } = cursor;
  let pending = []; // Felder, die nach dem Eintragen noch mitgetippt werden könnten
  if (cursor.passed.length > 0) {
    const [cell, ...passed] = cursor.passed;
    if (game.entries[cell] === letter) {
      // Der Buchstabe passt auch genau ins markierte Feld (WASSER: das zweite S). Dann ist er dort richtig, und wer
      // das Wort mitschreibt, tippt ihn gleich noch einmal. Ohne Fehleranzeige darf die Lösung nicht mitreden.
      const fits = showErrors && !locked(target) && puzzle.solution[target] === letter && game.entries[target] !== letter;
      if (!fits) return echo(cell, { ...cursor, passed, echoed: letter });
      pending = [...passed, target];
    } else if (cursor.echoed && cursor.echoed !== letter && !locked(cell)) {
      // Hier schreibt jemand mit, und der übersprungene Buchstabe soll ein anderer sein: dort ersetzen.
      // Nochmal derselbe Buchstabe heißt dagegen: Er war gar nicht als Mitschreiben gemeint.
      target = cell;
      overwrite = true;
    }
  }
  if (locked(target)) return { cursor, kind: 'blocked', cell: target, completed: [], failed: [] };

  const word = wordAt(game, { ...cursor, cell: target });
  const crossing = puzzle.cellWords[target].filter((p) => p >= 0).map((p) => puzzle.words[p]);
  const before = new Map(crossing.map((w) => [w, wordFull(game, w)]));
  const changed = setLetter(game, target, letter);
  const full = crossing.filter((w) => wordFull(game, w) && (changed || !before.get(w)));
  const completed = full.filter((w) => !showErrors || wordDone(game, w));
  const failed = showErrors ? full.filter((w) => !wordDone(game, w)) : [];

  const p = word.cells.indexOf(target);
  let next;
  if (!wordFull(game, word)) {
    next = advanceInWord(game, word, p, overwrite, locked);
    next.passed.unshift(...pending);
  } else if (finished(game, word, showErrors)) {
    // Beim Überschreiben eines vollen Wortes ohne Fehleranzeige erst bis zum Ende gehen.
    const midway = overwrite && !showErrors && p < word.cells.length - 1;
    if (midway) next = cursorAt(word.cells[p + 1], word.dir, { overwrite: true });
    else {
      const trail = [...pending, ...word.cells.slice(p + 1)];
      const following = autoNext && game.status === 'playing' ? neighborWord(game, word, 1, { showErrors }) : word;
      next =
        following === word || finished(game, following, showErrors)
          ? cursorAt(target, word.dir, { overwrite: true, trail })
          : enterWord(game, following, { showErrors, from: word, trail });
    }
  } else {
    // Voll, aber falsch: zum nächsten falschen Feld, damit man es gleich verbessern kann. Die richtigen davor
    // dürfen mitgetippt werden, falls jemand das ganze Wort neu schreibt.
    const wrong = (i) => isMarkedWrong(game, i);
    const later = word.cells.findIndex((i, k) => k > p && wrong(i));
    const at = later >= 0 ? later : word.cells.findIndex(wrong);
    next = cursorAt(word.cells[at], word.dir, {
      overwrite: true,
      passed: later >= 0 ? [...pending, ...word.cells.slice(p + 1, at)] : word.cells.slice(0, at),
    });
  }
  return { cursor: next, kind: 'set', cell: target, changed, completed, failed };
}

// Rücktaste: das Feld leeren; ist es schon leer (oder fest), ein Feld zurück und dort. Feste Buchstaben bleiben.
// Am Wortanfang geht es zurück ins vorige Wort.
export function eraseBack(game, cursor, { showErrors = true } = {}) {
  const locked = (i) => showErrors && isLocked(game, i);
  const word = wordAt(game, cursor);
  if (filled(game, cursor.cell) && !locked(cursor.cell)) {
    clearCell(game, cursor.cell);
    return { cursor: cursorAt(cursor.cell, cursor.dir, { from: cursor.from }), erased: cursor.cell };
  }
  for (let p = word.cells.indexOf(cursor.cell) - 1; p >= 0; p--) {
    const i = word.cells[p];
    if (locked(i)) continue;
    const erased = clearCell(game, i) ? i : null;
    return { cursor: cursorAt(i, word.dir, { from: cursor.from }), erased };
  }
  const { from } = cursor;
  if (from) {
    const last = [...from.cells].reverse().find((i) => !locked(i));
    if (last != null) return { cursor: cursorAt(last, from.dir, { overwrite: filled(game, last) }), erased: null };
  }
  return { cursor, erased: null };
}
