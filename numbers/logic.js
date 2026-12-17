// Zahlenjagd – Logik ohne DOM-Zugriff: Aufgaben erzeugen, Rechenschritte prüfen, Lösungen suchen.
//
// Eine Aufgabe besteht aus 4 bis 6 Zahlen und einer Zielzahl. Man verknüpft zwei Zahlen mit + − × ÷, das Ergebnis
// ersetzt die beiden, bis die Zielzahl entsteht. Ergebnisse müssen ganze Zahlen über null sein.
//
// ACHTUNG: Das Tagesrätsel wird aus dem Datum berechnet und muss für alle gleich sein. Wer die Erzeugung ändert,
// ändert damit alle künftigen Tagesrätsel. Der Test "Tagesrätsel bleibt stabil" fängt das ab.

import { weekday, dayNumber } from '../shared/day.js';
import { makeRandom, hashString, shuffle } from '../shared/random.js';

export { makeRandom, hashString };

export const OPS = ['+', '−', '×', '÷'];
const PLUS = 0;
const MINUS = 1;
const TIMES = 2;
const DIVIDE = 3;

const SMALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const BIG = [25, 50, 75, 100];

// count: Zahl der Zahlen; big: so viele große Zahlen (aus bigPool); range: Bereich der Zielzahl;
// steps: Rechenschritte beim Erzeugen (von, bis); maxValue: Obergrenze für Zwischenergebnisse; ops: genutzte Rechenarten.
export const DIFFICULTIES = {
  easy: {
    label: 'Leicht',
    count: 4,
    big: [0, 1],
    bigPool: [25, 50],
    range: [12, 65],
    steps: [2, 2],
    maxValue: 80,
    ops: [PLUS, PLUS, MINUS, MINUS, TIMES],
  },
  medium: {
    label: 'Mittel',
    count: 5,
    big: [1, 1],
    bigPool: BIG,
    range: [45, 200],
    steps: [2, 3],
    maxValue: 240,
    ops: [PLUS, PLUS, MINUS, MINUS, TIMES, TIMES],
  },
  hard: {
    label: 'Schwer',
    count: 6,
    big: [1, 2],
    bigPool: BIG,
    range: [120, 450],
    steps: [3, 3],
    maxValue: 500,
    ops: [PLUS, PLUS, MINUS, MINUS, TIMES, TIMES, DIVIDE],
  },
};
export const DIFFICULTY_KEYS = Object.keys(DIFFICULTIES);

// Ergebnis einer Rechnung oder null, wenn sie nicht erlaubt ist (kein ganzes Ergebnis über null).
export function applyOp(a, b, op) {
  if (op === PLUS) return a + b;
  if (op === TIMES) return a * b;
  if (op === MINUS) return a > b ? a - b : null;
  if (op === DIVIDE) return b > 0 && a % b === 0 ? a / b : null;
  return null;
}

// ---------- Erzeugen ----------

function pickNumbers(spec, random) {
  const bigCount = spec.big[0] + Math.floor(random() * (spec.big[1] - spec.big[0] + 1));
  const bigs = shuffle(spec.bigPool, random).slice(0, bigCount);
  const smalls = [];
  const pool = shuffle([...SMALL, ...SMALL], random);
  while (bigs.length + smalls.length < spec.count) smalls.push(pool.pop());
  return [...bigs, ...smalls].sort((a, b) => b - a);
}

// Prüft, ob die Zielzahl schon mit einer einzigen Rechnung erreichbar wäre (zu trivial).
function reachableInOneStep(numbers, target) {
  for (let i = 0; i < numbers.length; i++) {
    for (let j = i + 1; j < numbers.length; j++) {
      const a = numbers[i];
      const b = numbers[j];
      const hi = Math.max(a, b);
      const lo = Math.min(a, b);
      if (a + b === target || a * b === target || hi - lo === target || (lo > 0 && hi % lo === 0 && hi / lo === target)) {
        return true;
      }
    }
  }
  return false;
}

// Baut eine lösbare Aufgabe rückwärts: Gut kopfrechenbare Schritte mit den Zahlen ergeben die Zielzahl.
function buildTarget(numbers, spec, random) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const steps = spec.steps[0] + Math.floor(random() * (spec.steps[1] - spec.steps[0] + 1));
    const items = [...numbers];
    let value = null;
    let ok = true;
    for (let s = 0; s < steps && items.length > 1; s++) {
      let done = false;
      for (let tries = 0; tries < 30 && !done; tries++) {
        const i = Math.floor(random() * items.length);
        let j = Math.floor(random() * (items.length - 1));
        if (j >= i) j += 1;
        const a = items[i];
        const b = items[j];
        const op = spec.ops[Math.floor(random() * spec.ops.length)];
        // Keine wirkungslosen Schritte (× 1, ÷ 1), keine zwei großen Faktoren und nur einfache Divisionen beim Erzeugen.
        if (op === TIMES && (a === 1 || b === 1 || (a >= 25 && b >= 25))) continue;
        if (op === DIVIDE && (b <= 1 || b > 5)) continue;
        const result = applyOp(a, b, op);
        if (result == null || result < 1 || result > spec.maxValue) continue;
        for (const k of [i, j].sort((x, y) => y - x)) items.splice(k, 1);
        items.push(result);
        value = result;
        done = true;
      }
      if (!done) {
        ok = false;
        break;
      }
    }
    if (
      ok &&
      value != null &&
      value >= spec.range[0] &&
      value <= spec.range[1] &&
      !numbers.includes(value) &&
      !reachableInOneStep(numbers, value)
    ) {
      return value;
    }
  }
  return null;
}

// Erzeugt eine Aufgabe der gewünschten Stufe. Gibt immer dasselbe zurück, wenn random dieselbe Folge liefert.
export function generateTask(difficulty, random = Math.random) {
  const spec = DIFFICULTIES[difficulty];
  for (;;) {
    const numbers = pickNumbers(spec, random);
    const target = buildTarget(numbers, spec, random);
    if (target != null) return { numbers, target, difficulty };
  }
}

// ---------- Lösen ----------

// Sucht eine möglichst kurze Lösung (Breitensuche). Ergebnis: Liste von Schritten { a, op, b, result } oder null.
// Bevorzugt einfache Rechenarten (+, −, × vor ÷) und gibt nach vielen Zuständen auf.
export function solveTask(numbers, target, limit = 400_000) {
  if (numbers.includes(target)) return [];
  const seen = new Set([[...numbers].sort((x, y) => x - y).join(',')]);
  let nodes = 0;
  let frontier = [{ items: [...numbers], steps: [] }];

  while (frontier.length > 0) {
    const next = [];
    for (const { items, steps } of frontier) {
      if (items.length < 2) continue;
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i];
          const b = items[j];
          const rest = items.filter((_, k) => k !== i && k !== j);
          const hi = Math.max(a, b);
          const lo = Math.min(a, b);
          const options = [
            [a, PLUS, b],
            [hi, MINUS, lo],
            [a, TIMES, b],
            [hi, DIVIDE, lo],
          ];
          for (const [x, op, y] of options) {
            const result = applyOp(x, y, op);
            if (result == null) continue;
            const nextSteps = [...steps, { a: x, op, b: y, result }];
            if (result === target) return nextSteps;
            if (++nodes > limit) return null;
            if (rest.length === 0) continue;
            const nextItems = [...rest, result];
            const key = [...nextItems].sort((u, v) => u - v).join(',');
            if (seen.has(key)) continue;
            seen.add(key);
            next.push({ items: nextItems, steps: nextSteps });
          }
        }
      }
    }
    frontier = next;
  }
  return null;
}

// Eine Lösung als Zeilen, z. B. "6 × 7 = 42".
export function describeStep({ a, op, b, result }) {
  return `${a} ${OPS[op]} ${b} = ${result}`;
}

// ---------- Tagesrätsel ----------

// Mo–Di leicht, Mi–Fr mittel, Sa–So schwer.
const WEEK_PLAN = ['easy', 'easy', 'medium', 'medium', 'medium', 'hard', 'hard'];

export function dailyDifficulty(dayKey) {
  return WEEK_PLAN[weekday(dayKey)];
}

export function dailyTask(dayKey) {
  const difficulty = dailyDifficulty(dayKey);
  const random = makeRandom((hashString(`zahlenjagd-tag-${dayKey}`) ^ dayNumber(dayKey)) >>> 0);
  return { ...generateTask(difficulty, random), day: dayKey };
}
