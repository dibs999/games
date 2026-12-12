// Spielstand, Tages-Sequenz, Statistik, Ranglisten und Abzeichen für Tier-Suika (DOM-frei).

import { makeRandom, hashString } from '../shared/random.js';
import { puzzleNumber } from '../shared/day.js';
import { achievementStatus, unlockFrom, rankOf } from '../shared/puzzle-stats.js';
import { ANIMALS, DROP_MAX_TIER } from './animals.js';
import { WORLD_WIDTH, WORLD_HEIGHT } from './physics.js';

const OPENING_WEIGHTS = [0.4, 0.35, 0.25];
const DROP_WEIGHTS = [0.28, 0.28, 0.22, 0.14, 0.08];
const MAX_STORED_BALLS = 120;

export function formatScore(n) {
  return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('de-DE');
}

export function weightedDropTier(random, dropIndex = 2) {
  const weights = dropIndex < 2 ? OPENING_WEIGHTS : DROP_WEIGHTS;
  const roll = random();
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i];
    if (roll < acc) return i;
  }
  return weights.length - 1;
}

// Für alle Geräte am selben Tag identische Folge (index = 0, 1, 2, …).
export function dailyTierAt(dayKey, index) {
  const idx = Math.max(0, Math.floor(Number(index) || 0));
  const rand = makeRandom(hashString(`suika-daily-v1:${dayKey}:${idx}`));
  return weightedDropTier(rand, idx);
}

export function randomGameId() {
  return Math.floor(Math.random() * 2 ** 40).toString(36);
}

export function newDailyGame(day) {
  return {
    day,
    score: 0,
    bestTier: 0,
    drops: 0,
    whales: 0,
    doubleWhales: 0,
    maxCombo: 0,
    recordedWhales: 0,
    recordedDoubleWhales: 0,
    beatBest: false,
    beatDailyBest: false,
    recorded: false,
    status: 'playing',
    balls: [],
  };
}

export function newClassicGame(random = Math.random) {
  return {
    id: randomGameId(),
    score: 0,
    bestTier: 0,
    drops: 0,
    whales: 0,
    doubleWhales: 0,
    maxCombo: 0,
    recordedWhales: 0,
    recordedDoubleWhales: 0,
    beatBest: false,
    beatDailyBest: false,
    recorded: false,
    status: 'playing',
    balls: [],
    currentTier: weightedDropTier(random, 0),
    nextTier: weightedDropTier(random, 1),
  };
}

export function emptySuikaStats() {
  return {
    played: 0,
    dailyPlayed: 0,
    totalScore: 0,
    bestScore: 0,
    bestDailyScore: 0,
    bestTier: 0,
    whales: 0,
    doubleWhales: 0,
    maxCombo: 0,
  };
}

function nonNegInt(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function clampTier(value, maxTier = ANIMALS.length - 1) {
  const n = Number(value);
  if (!Number.isInteger(n)) return 0;
  return Math.max(0, Math.min(maxTier, n));
}

function normalizeBalls(balls, status) {
  if (status === 'over' || !Array.isArray(balls)) return [];
  const out = [];
  for (const entry of balls) {
    if (out.length >= MAX_STORED_BALLS) break;
    if (!Array.isArray(entry) || entry.length < 3) continue;
    const tier = Math.round(Number(entry[0]));
    if (!Number.isInteger(tier) || tier < 0 || tier >= ANIMALS.length) continue;
    const x = Number(entry[1]);
    const y = Number(entry[2]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const r = ANIMALS[tier].radius;
    out.push([
      tier,
      Math.round(Math.max(r, Math.min(WORLD_WIDTH - r, x))),
      Math.round(Math.max(0, Math.min(WORLD_HEIGHT - r, y))),
    ]);
  }
  return out;
}

export function normalizeGame(game, daily = false) {
  if (!game || typeof game !== 'object') return null;
  if (daily && (typeof game.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(game.day))) return null;
  const status = game.status === 'over' ? 'over' : 'playing';
  const whales = nonNegInt(game.whales);
  const doubleWhales = nonNegInt(game.doubleWhales);
  const tail = {
    score: nonNegInt(game.score),
    bestTier: clampTier(game.bestTier),
    drops: nonNegInt(game.drops),
    whales,
    doubleWhales,
    maxCombo: nonNegInt(game.maxCombo),
    recordedWhales: Math.min(whales, nonNegInt(game.recordedWhales)),
    recordedDoubleWhales: Math.min(doubleWhales, nonNegInt(game.recordedDoubleWhales)),
    beatBest: Boolean(game.beatBest),
    beatDailyBest: Boolean(game.beatDailyBest),
    recorded: Boolean(game.recorded),
    status,
    balls: normalizeBalls(game.balls, status),
  };
  if (daily) {
    return { day: game.day, ...tail };
  }
  return {
    id: String(game.id ?? ''),
    ...tail,
    currentTier: clampTier(game.currentTier, DROP_MAX_TIER),
    nextTier: clampTier(game.nextTier, DROP_MAX_TIER),
  };
}

export function normalizeSuikaStats(stats) {
  const base = emptySuikaStats();
  if (!stats || typeof stats !== 'object') return base;
  return {
    played: nonNegInt(stats.played),
    dailyPlayed: nonNegInt(stats.dailyPlayed),
    totalScore: nonNegInt(stats.totalScore),
    bestScore: nonNegInt(stats.bestScore),
    bestDailyScore: nonNegInt(stats.bestDailyScore),
    bestTier: clampTier(stats.bestTier),
    whales: nonNegInt(stats.whales),
    doubleWhales: nonNegInt(stats.doubleWhales),
    maxCombo: nonNegInt(stats.maxCombo),
  };
}

export function emptySuikaData() {
  return {
    daily: null,
    classic: null,
    stats: emptySuikaStats(),
  };
}

export function normalizeSuikaData(data) {
  const base = emptySuikaData();
  if (!data || typeof data !== 'object') return base;
  return {
    daily: normalizeGame(data.daily, true),
    classic: normalizeGame(data.classic, false),
    stats: normalizeSuikaStats(data.stats),
  };
}

function pickDailyGame(remote, local) {
  if (!remote || !local) return local || remote;
  if (remote.day !== local.day) return remote.day > local.day ? remote : local;
  if (remote.status !== local.status) return remote.status === 'over' ? remote : local;
  const rWeight = remote.score * 10_000 + remote.drops;
  const lWeight = local.score * 10_000 + local.drops;
  return lWeight >= rWeight ? local : remote;
}

function pickClassicGame(remote, local) {
  if (!remote || !local) return local || remote;
  if (remote.id === local.id) {
    if (remote.status !== local.status) return remote.status === 'over' ? remote : local;
    const rWeight = remote.drops * 100_000 + remote.score;
    const lWeight = local.drops * 100_000 + local.score;
    return lWeight >= rWeight ? local : remote;
  }
  const active = (g) => g.status === 'playing' && g.drops > 0;
  if (active(remote) && !active(local)) return remote;
  return local;
}

function mergeSuikaStats(remote, local) {
  const winner = local.played >= remote.played ? local : remote;
  return {
    played: winner.played,
    dailyPlayed: Math.max(remote.dailyPlayed, local.dailyPlayed),
    totalScore: Math.max(remote.totalScore, local.totalScore),
    bestScore: Math.max(remote.bestScore, local.bestScore),
    bestDailyScore: Math.max(remote.bestDailyScore, local.bestDailyScore),
    bestTier: Math.max(remote.bestTier, local.bestTier),
    whales: Math.max(remote.whales, local.whales),
    doubleWhales: Math.max(remote.doubleWhales, local.doubleWhales),
    maxCombo: Math.max(remote.maxCombo, local.maxCombo),
  };
}

export function mergeSuikaData(remoteData, localData) {
  const remote = normalizeSuikaData(remoteData);
  const local = normalizeSuikaData(localData);
  return {
    daily: pickDailyGame(remote.daily, local.daily),
    classic: pickClassicGame(remote.classic, local.classic),
    stats: mergeSuikaStats(remote.stats, local.stats),
  };
}

export function reuseUnchangedSuika(live, next) {
  if (!live || !next) return next;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const result = { ...next };
  if (same(live.daily, next.daily)) result.daily = live.daily;
  if (same(live.classic, next.classic)) result.classic = live.classic;
  return result;
}

// Laufenden Rekord & Wal-Entdeckungen synchronisieren, ohne jemals doppelt zu zählen.
export function syncLiveProgress(section, game) {
  if (!section || !game) return;
  const stats = section.stats;
  if (game.score > stats.bestScore) {
    game.beatBest = true;
    stats.bestScore = game.score;
  }
  if (game.day && game.score > stats.bestDailyScore) {
    game.beatDailyBest = true;
    stats.bestDailyScore = game.score;
  }
  stats.bestTier = Math.max(stats.bestTier, game.bestTier);
  stats.maxCombo = Math.max(stats.maxCombo, game.maxCombo);

  const newWhales = Math.max(0, game.whales - (game.recordedWhales || 0));
  if (newWhales > 0) {
    stats.whales += newWhales;
    game.recordedWhales = game.whales;
  }
  const newDoubleWhales = Math.max(0, game.doubleWhales - (game.recordedDoubleWhales || 0));
  if (newDoubleWhales > 0) {
    stats.doubleWhales += newDoubleWhales;
    game.recordedDoubleWhales = game.doubleWhales;
  }
}

export function recordRunFinished(section, game) {
  if (!section || !game) return { isBestScore: false, isBestDaily: false };
  syncLiveProgress(section, game);
  const isBestScore = Boolean(game.beatBest);
  const isBestDaily = Boolean(game.beatDailyBest);
  if (!game.recorded) {
    game.recorded = true;
    section.stats.played += 1;
    section.stats.totalScore += game.score;
    if (game.day) section.stats.dailyPlayed += 1;
  }
  return { isBestScore, isBestDaily };
}

export function averageScore(stats) {
  return stats?.played ? Math.round(stats.totalScore / stats.played) : 0;
}

// ---------- Ranglisten ----------

export function dailyRanking(profiles, day) {
  const rows = profiles.map(({ id, name, data }) => {
    const game = data.suika?.daily;
    if (!game || game.day !== day) return { id, name, tier: 2, score: 0, bestTier: 0, drops: 0 };
    if (game.status === 'over') return { id, name, tier: 0, score: game.score, bestTier: game.bestTier, drops: game.drops };
    return { id, name, tier: game.drops > 0 ? 1 : 2, score: game.score, bestTier: game.bestTier, drops: game.drops };
  });
  return rows.sort(
    (a, b) =>
      a.tier - b.tier ||
      b.score - a.score ||
      b.bestTier - a.bestTier ||
      a.name.localeCompare(b.name, 'de'),
  );
}

export function highscoreRanking(profiles) {
  return profiles
    .map(({ id, name, data }) => {
      const s = data.suika?.stats ?? emptySuikaStats();
      return { id, name, bestScore: s.bestScore, bestTier: s.bestTier, played: s.played };
    })
    .sort(
      (a, b) =>
        b.bestScore - a.bestScore ||
        b.bestTier - a.bestTier ||
        a.played - b.played ||
        a.name.localeCompare(b.name, 'de'),
    );
}

export function collectionRanking(profiles) {
  return profiles
    .map(({ id, name, data }) => {
      const s = data.suika?.stats ?? emptySuikaStats();
      return {
        id,
        name,
        whales: s.whales,
        doubleWhales: s.doubleWhales,
        bestTier: s.bestTier,
        bestScore: s.bestScore,
        played: s.played,
      };
    })
    .sort(
      (a, b) =>
        b.whales - a.whales ||
        b.doubleWhales - a.doubleWhales ||
        b.bestTier - a.bestTier ||
        b.bestScore - a.bestScore ||
        a.name.localeCompare(b.name, 'de'),
    );
}

export { rankOf };

// ---------- Abzeichen ----------

const suikaStats = (d) => d.suika?.stats ?? emptySuikaStats();

export const SUIKA_ACHIEVEMENTS = [
  { id: 'suika-pig', tier: 'bronze', icon: '🐷', title: 'Schwein gehabt', text: 'Ein Schwein (Stufe 6) verschmolzen.', target: 1, value: (d) => (suikaStats(d).bestTier >= 5 ? 1 : 0) },
  { id: 'suika-panda', tier: 'bronze', icon: '🐼', title: 'Bambusfreund', text: 'Einen Panda (Stufe 7) erreicht.', target: 1, value: (d) => (suikaStats(d).bestTier >= 6 ? 1 : 0) },
  { id: 'suika-lion', tier: 'silver', icon: '🦁', title: 'König der Tiere', text: 'Einen Löwen (Stufe 8) erreicht.', target: 1, value: (d) => (suikaStats(d).bestTier >= 7 ? 1 : 0) },
  { id: 'suika-elephant', tier: 'silver', icon: '🐘', title: 'Schwergewicht', text: 'Einen Elefanten (Stufe 10) erreicht.', target: 1, value: (d) => (suikaStats(d).bestTier >= 9 ? 1 : 0) },
  { id: 'suika-whale', tier: 'gold', icon: '🐋', title: 'Wal-Entdecker', text: 'Das größte Tier erreicht: den Wal!', target: 1, value: (d) => (suikaStats(d).whales >= 1 || suikaStats(d).bestTier >= 10 ? 1 : 0) },
  { id: 'suika-double-whale', tier: 'gold', icon: '🌊', title: 'Doppel-Wal!', text: 'Zwei Wale miteinander verschmolzen.', target: 1, value: (d) => (suikaStats(d).doubleWhales >= 1 ? 1 : 0) },

  { id: 'suika-score-1000', tier: 'bronze', icon: '✨', title: 'Tausender', text: '1.000 Punkte in einer Runde erreicht.', target: 1000, value: (d) => suikaStats(d).bestScore },
  { id: 'suika-score-2500', tier: 'silver', icon: '🌟', title: 'Stapelprofi', text: '2.500 Punkte in einer Runde erreicht.', target: 2500, value: (d) => suikaStats(d).bestScore },
  { id: 'suika-score-5000', tier: 'gold', icon: '👑', title: 'Suika-Meister', text: '5.000 Punkte in einer Runde erreicht.', target: 5000, value: (d) => suikaStats(d).bestScore },

  { id: 'suika-combo-3', tier: 'bronze', icon: '⚡', title: 'Kettenreaktion', text: 'Eine 3er-Kombo beim Verschmelzen ausgelöst.', target: 3, value: (d) => suikaStats(d).maxCombo },
  { id: 'suika-combo-5', tier: 'silver', icon: '💥', title: 'Lawine', text: 'Eine 5er-Kombo beim Verschmelzen ausgelöst.', target: 5, value: (d) => suikaStats(d).maxCombo },
  { id: 'suika-played-5', tier: 'bronze', icon: '🎮', title: 'Stapelspaß', text: '5 Runden Tier-Suika beendet.', target: 5, value: (d) => suikaStats(d).played },
  { id: 'suika-played-25', tier: 'silver', icon: '🏆', title: 'Dauerstapler', text: '25 Runden Tier-Suika beendet.', target: 25, value: (d) => suikaStats(d).played },
];

export const BADGE_GROUPS = [
  { title: 'Tiere', ids: ['suika-pig', 'suika-panda', 'suika-lion', 'suika-elephant', 'suika-whale', 'suika-double-whale'] },
  { title: 'Punkte', ids: ['suika-score-1000', 'suika-score-2500', 'suika-score-5000'] },
  { title: 'Kombos & Runden', ids: ['suika-combo-3', 'suika-combo-5', 'suika-played-5', 'suika-played-25'] },
];

export const suikaAchievements = (data) => achievementStatus(SUIKA_ACHIEVEMENTS, data, 'suika');
export const unlockSuikaAchievements = (data, now) => unlockFrom(SUIKA_ACHIEVEMENTS, data, 'suika', now);

export function shareSummary(game, url) {
  const animal = ANIMALS[game.bestTier] || ANIMALS[0];
  const title = game.day ? `Tier-Suika #${puzzleNumber(game.day)}` : 'Tier-Suika';
  const combo = game.maxCombo >= 2 ? ` · ⚡ ${game.maxCombo}er-Kombo` : '';
  return `${title}\n${animal.emoji} ${formatScore(game.score)} Punkte · bis ${animal.name}${combo}\n\n${url}`;
}
