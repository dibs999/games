// Tier-Suika: Spielschleife, Canvas-Darstellung, Maus/Touch/Tastatur, Cloud-Abgleich & Dialoge.

import { ANIMALS, drawAnimal } from './animals.js';
import {
  WORLD_WIDTH,
  WORLD_HEIGHT,
  DANGER_Y,
  DROP_Y,
  DROP_COOLDOWN,
  OVERFLOW_GRACE,
  clampAimX,
  createWorld,
  dropAnimal,
  serializeBalls,
  stepWorld,
} from './physics.js';
import {
  formatScore,
  weightedDropTier,
  dailyTierAt,
  newDailyGame,
  newClassicGame,
  syncLiveProgress,
  recordRunFinished,
  averageScore,
  dailyRanking,
  highscoreRanking,
  collectionRanking,
  rankOf,
  suikaAchievements,
  unlockSuikaAchievements,
  BADGE_GROUPS,
  shareSummary,
} from './data.js';
import { berlinDayKey, puzzleNumber, secondsUntilBerlinMidnight } from '../shared/day.js';
import { recordDailyWin } from '../shared/streak.js';
import { mergeProfileData, reuseUnchangedGames } from '../shared/profile.js';
import {
  isCloud,
  listProfiles,
  fetchProfile,
  saveProfile,
  flushPending,
  flushAllPending,
  hasPendingSave,
  timeValue,
  onConflictMerged,
} from '../shared/store.js';
import { playDrop, playBump, playMerge, playDangerTick, playWin, playLose } from '../shared/sound.js';
import { burstConfetti } from '../shared/fx.js';
import { $, el, wait, fillAvatar, openDialog, createToaster, clearToasts, bindDialogs, releaseFocusAfterTap, shareResult } from '../shared/ui.js';
import { initSettings } from '../shared/settings.js';
import { loadDuel, showDuelBar, showDuelResult, addChallengeButton } from '../shared/duel-ui.js';
import { loadProfile, lastProfileId } from '../shared/session.js';
import { renderBadgePanel, showStatsTab, renderRankingRows, statBox } from '../shared/puzzle-ui.js';
import {
  showBadgePopups,
  dismissBadgePopups,
  isBadgePopupOpen,
  advanceBadgePopup,
  initBadgePopup,
} from '../shared/badge-popup.js';

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FIXED_DT = 1 / 60;
const PERSIST_DELAY = 1500;
const KEY_AIM_SPEED = 240;
const CHAIN_ICON = 40;

const els = {
  loadScreen: $('load-screen'),
  loadStatus: $('load-status'),
  loadActions: $('load-actions'),
  gameScreen: $('game-screen'),
  switchProfile: $('switch-profile'),
  score: $('suika-score'),
  bestLabel: $('best-label'),
  best: $('suika-best'),
  nextCanvas: $('next-canvas'),
  nextName: $('next-name'),
  restartButton: $('restart-button'),
  restartLabel: $('restart-label'),
  main: $('suika-main'),
  toasts: $('toasts'),
  srStatus: $('sr-status'),
  canvas: $('suika-canvas'),
  overlay: $('board-overlay'),
  overlayEmoji: $('overlay-emoji'),
  overlayTitle: $('overlay-title'),
  overlayText: $('overlay-text'),
  overlayStats: $('overlay-stats'),
  overlayNext: $('overlay-next'),
  chain: $('suika-chain'),
  helpAnimals: $('help-animals'),
  collectionGrid: $('collection-grid'),
  statsDialog: $('stats-dialog'),
  rankingDialog: $('ranking-dialog'),
  rankingList: $('ranking-list'),
  settingsDialog: $('settings-dialog'),
};

const state = {
  profile: null,
  profiles: [],
  today: berlinDayKey(),
  mode: 'daily', // 'daily' | 'classic' | 'duel'
  duel: null, // laufendes Duell (siehe duel-ui.js)
  world: null,
  aimX: WORLD_WIDTH / 2,
  dragging: false,
  dragPointerId: null,
  dropQueued: false, // während der kurzen Pause getippt: wird danach nachgeholt
  keys: new Set(),
  particles: [],
  rings: [],
  popups: [],
  lastTickTime: 0,
  accumulator: 0,
  dangerSoundAt: 0,
  bumpSoundAt: 0,
  persistTimer: null,
  revision: 0,
  busy: false,
  statsResult: null,
  countdownTimer: null,
  rankingBoard: 'daily',
  unseenBadges: new Set(),
  confirmRestartTimer: null,
  confirmingRestart: false,
};

const toast = createToaster(() => els.toasts);
const sectionData = () => state.profile.data.suika;
const currentGame = () => {
  if (state.mode === 'duel') return state.duel.play;
  return state.mode === 'daily' ? sectionData().daily : sectionData().classic;
};
// Die feste Tier-Reihenfolge der Tages-Runde (aus dem Tag) oder eines Duells (aus seiner Kennung).
const tierAt = (game, index) => dailyTierAt(state.mode === 'duel' ? game.id : game.day, index);
const isHighContrast = () => document.documentElement.dataset.contrast === 'high';

function currentTier() {
  const game = currentGame();
  if (!game) return 0;
  return state.mode === 'classic' ? game.currentTier : tierAt(game, game.drops);
}

function nextTier() {
  const game = currentGame();
  if (!game) return 0;
  return state.mode === 'classic' ? game.nextTier : tierAt(game, game.drops + 1);
}

function canPlay() {
  const game = currentGame();
  return Boolean(
    state.profile &&
      state.world &&
      game &&
      game.status === 'playing' &&
      state.world.status === 'playing' &&
      !state.busy &&
      !document.querySelector('dialog[open]') &&
      !isBadgePopupOpen(),
  );
}

// ---------- Mini-Canvas-Symbole ----------

function renderAnimalIcon(canvas, tier, size) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  drawAnimal(ctx, tier, size * 0.43, { highContrast: isHighContrast() });
  ctx.restore();
}

function buildStaticIcons() {
  // Hilfedialog-Liste
  els.helpAnimals.replaceChildren(
    ...ANIMALS.map((animal) => {
      const li = el('li');
      const c = document.createElement('canvas');
      renderAnimalIcon(c, animal.tier, 24);
      const name = el('span', '', `${animal.tier + 1}. ${animal.name}`);
      const pts = el('small', '', animal.points ? `+${animal.points}` : 'Start');
      li.append(c, name, pts);
      return li;
    }),
  );
  // Reihenfolge der Tiere unter dem Spielfeld
  els.chain.replaceChildren(
    ...ANIMALS.map((animal) => {
      const li = el('li');
      const c = document.createElement('canvas');
      renderAnimalIcon(c, animal.tier, CHAIN_ICON);
      li.append(c, el('span', '', animal.name));
      return li;
    }),
  );
}

// Erreichte Tiere leuchten, das größte dieser Runde ist markiert.
function renderChain() {
  const best = Math.max(currentGame().bestTier, state.world?.bestTier ?? 0);
  const seen = currentGame().drops > 0 ? best : -1;
  [...els.chain.children].forEach((li, tier) => {
    li.classList.toggle('is-seen', tier <= seen);
    li.classList.toggle('is-best', tier === seen);
  });
}

function refreshIconThemes() {
  const helpItems = els.helpAnimals.querySelectorAll('canvas');
  ANIMALS.forEach((animal, i) => {
    if (helpItems[i]) renderAnimalIcon(helpItems[i], animal.tier, 24);
    renderAnimalIcon(els.chain.children[i].firstChild, animal.tier, CHAIN_ICON);
  });
  renderNextPreview();
}

// ---------- Speichern & Abgleich ----------

async function persist() {
  clearTimeout(state.persistTimer);
  state.persistTimer = null;
  const profile = state.profile;
  if (!profile) return;
  syncGameToState();
  state.revision += 1;
  state.duel?.save();
  const result = await saveProfile(profile);
  if (result.status === 'offline') {
    toast('Offline – wird gespeichert, sobald du wieder online bist', 2500);
  } else if (result.status === 'error') {
    toast(`${result.error?.message || 'Speichern fehlgeschlagen'} Wird erneut versucht.`, 3000);
  } else if (result.status === 'missing') {
    toast('Dieses Profil gibt es nicht mehr.', 3000);
    setTimeout(() => goToHub({ switchProfile: true }), 1800);
  }
}

function schedulePersist() {
  state.revision += 1;
  clearTimeout(state.persistTimer);
  state.persistTimer = setTimeout(persist, PERSIST_DELAY);
}

function syncGameToState() {
  const game = currentGame();
  const world = state.world;
  if (!game || !world) return;
  game.score = world.score;
  game.bestTier = Math.max(game.bestTier, world.bestTier);
  game.drops = world.drops;
  game.whales = world.whales;
  game.doubleWhales = world.doubleWhales;
  game.maxCombo = Math.max(game.maxCombo, world.maxCombo);
  if (world.status === 'over') {
    game.status = 'over';
    game.balls = [];
  } else if (game.status === 'playing') {
    game.balls = serializeBalls(world);
  }
}

// ---------- Spiele laden & starten ----------

function ensureDaily() {
  const data = sectionData();
  if (!data.daily || data.daily.day !== state.today) {
    data.daily = newDailyGame(state.today);
  }
}

function ensureClassic() {
  const data = sectionData();
  if (!data.classic) {
    data.classic = newClassicGame();
  }
}

function loadWorldFromCurrentGame() {
  const game = currentGame();
  state.world = createWorld(game);
  state.aimX = clampAimX(WORLD_WIDTH / 2, currentTier());
  state.particles = [];
  state.rings = [];
  state.popups = [];
  state.accumulator = 0;
  state.dangerSoundAt = 0;
  state.dropQueued = false;
  cancelRestartConfirm();
}

function setMode(mode) {
  if (state.profile && state.world && currentGame()) {
    syncGameToState();
    if (currentGame().drops > 0) schedulePersist();
  }
  clearToasts();
  state.mode = mode;
  if (mode === 'daily') ensureDaily();
  else if (mode === 'classic') ensureClassic();
  loadWorldFromCurrentGame();
  renderAll();
}

function startNewClassic() {
  if (state.busy) return;
  cancelRestartConfirm();
  sectionData().classic = newClassicGame();
  state.mode = 'classic';
  loadWorldFromCurrentGame();
  schedulePersist();
  renderAll();
  toast('Neue Runde gestartet', 1400);
}

function cancelRestartConfirm() {
  clearTimeout(state.confirmRestartTimer);
  state.confirmRestartTimer = null;
  state.confirmingRestart = false;
  els.restartButton?.classList.remove('is-confirming');
  if (els.restartLabel) els.restartLabel.textContent = 'Neu';
}

function handleRestartClick() {
  if (state.mode !== 'classic' || state.busy) return;
  const game = currentGame();
  if (!game || game.status === 'over' || game.score < 100) {
    startNewClassic();
    return;
  }
  if (state.confirmingRestart) {
    startNewClassic();
    return;
  }
  state.confirmingRestart = true;
  els.restartButton.classList.add('is-confirming');
  els.restartLabel.textContent = 'Sicher?';
  clearTimeout(state.confirmRestartTimer);
  state.confirmRestartTimer = setTimeout(cancelRestartConfirm, 3000);
}

// ---------- Darstellung ----------

function renderTabs() {
  for (const tab of document.querySelectorAll('.mode-tab')) {
    tab.setAttribute('aria-pressed', String(tab.dataset.mode === state.mode));
  }
}

function renderNextPreview() {
  if (!state.profile || !currentGame()) return;
  const game = currentGame();
  if (game.status === 'over') {
    els.nextName.textContent = 'Fertig';
    const ctx = els.nextCanvas.getContext('2d');
    ctx.clearRect(0, 0, els.nextCanvas.width, els.nextCanvas.height);
    return;
  }
  const tier = nextTier();
  const animal = ANIMALS[tier] || ANIMALS[0];
  els.nextName.textContent = animal.name;
  renderAnimalIcon(els.nextCanvas, tier, 40);
}

function renderHud() {
  const game = currentGame();
  const stats = sectionData().stats;
  if (!game) return;
  const liveScore = state.world ? state.world.score : game.score;
  els.score.textContent = formatScore(liveScore);
  if (state.mode === 'daily') {
    els.bestLabel.textContent = 'Tages-Best';
    els.best.textContent = formatScore(Math.max(stats.bestDailyScore, liveScore));
  } else {
    els.bestLabel.textContent = 'Rekord';
    els.best.textContent = formatScore(Math.max(stats.bestScore, liveScore));
  }
  els.restartButton.hidden = state.mode !== 'classic';
  renderNextPreview();
  renderChain();
}

function renderOverlay() {
  const game = currentGame();
  if (!game || game.status !== 'over') {
    els.overlay.hidden = true;
    return;
  }
  const animal = ANIMALS[game.bestTier] || ANIMALS[0];
  els.overlayEmoji.textContent = animal.emoji;
  els.overlayTitle.textContent = state.mode === 'daily' ? 'Tages-Runde geschafft!' : 'Runde beendet';
  els.overlayText.textContent = `${formatScore(game.score)} Punkte · bis ${animal.name}`;
  els.overlayNext.textContent = state.duel ? 'Zur Startseite' : state.mode === 'daily' ? 'Klassisch spielen' : 'Neue Runde';
  els.overlay.hidden = false;
}

function renderAll() {
  if (!state.profile || !currentGame()) return;
  renderTabs();
  renderHud();
  renderOverlay();
}

// ---------- Canvas-Zeichnung ----------

function themeColor(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function resizeCanvas() {
  const rect = els.canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (els.canvas.width !== w || els.canvas.height !== h) {
    els.canvas.width = w;
    els.canvas.height = h;
  }
}

function spawnMergeEffects(ev) {
  const animal = ANIMALS[ev.tier] || ANIMALS[0];
  state.rings.push({ x: ev.x, y: ev.y, r: animal.radius * 0.45, maxR: animal.radius * 1.55, alpha: 0.75, color: animal.fill });
  state.popups.push({
    x: ev.x,
    y: Math.max(46, ev.y - 10),
    text: ev.combo >= 2 ? `${ev.combo}× Kombo! +${ev.points}` : `+${ev.points}`,
    alpha: 1,
    vy: -42,
    big: ev.combo >= 2 || ev.tier >= 7,
  });

  if (REDUCED_MOTION) return;
  const count = ev.doubleWhale ? 28 : Math.min(18, 7 + ev.tier);
  const colors = [animal.fill, animal.accent, '#ffd23f', '#ffffff'];
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const speed = 60 + Math.random() * (ev.doubleWhale ? 220 : 120);
    state.particles.push({
      x: ev.x,
      y: ev.y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 35,
      r: 2.5 + Math.random() * 3.5,
      color: colors[i % colors.length],
      life: 0.45 + Math.random() * 0.3,
      age: 0,
    });
  }
}

function updateEffects(dt) {
  for (let i = state.rings.length - 1; i >= 0; i--) {
    const ring = state.rings[i];
    ring.r += (ring.maxR - ring.r) * Math.min(1, dt * 11);
    ring.alpha -= dt * 2.1;
    if (ring.alpha <= 0) state.rings.splice(i, 1);
  }
  for (let i = state.popups.length - 1; i >= 0; i--) {
    const p = state.popups[i];
    p.y += p.vy * dt;
    p.alpha -= dt * 1.15;
    if (p.alpha <= 0) state.popups.splice(i, 1);
  }
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.age += dt;
    pt.vy += 320 * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    if (pt.age >= pt.life) state.particles.splice(i, 1);
  }
}

function drawWorld(nowSec) {
  resizeCanvas();
  const w = els.canvas.width;
  const h = els.canvas.height;
  if (!w || !h || !state.world) return;

  const ctx = els.canvas.getContext('2d');
  const scaleX = w / WORLD_WIDTH;
  const scaleY = h / WORLD_HEIGHT;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  const surface = themeColor('--stage', '#ffffff');
  const soft = themeColor('--stage-soft', '#dff6f0');
  const line = themeColor('--stage-line', '#7ccfbd');
  const muted = themeColor('--stage-text', '#17161f');
  const dangerColor = themeColor('--stage-danger', '#d42a1e');
  const highContrast = isHighContrast();

  // Hintergrund der Box mit feinem oberen Drop-Bereich
  ctx.fillStyle = surface;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  ctx.fillStyle = soft;
  ctx.fillRect(0, 0, WORLD_WIDTH, DANGER_Y);
  // Zwei flache Hügel im Hintergrund
  ctx.globalAlpha = 0.5;
  for (const [x, y, rx, ry] of [[70, 590, 230, 130], [310, 600, 210, 190]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Überlauf-Linie (rot pulsierend, wenn ein Tier darüber liegt)
  const world = state.world;
  const overflowing = world.overflowIds.length > 0 && world.overflowTime > 0.05;
  const overflowSet = new Set(world.overflowIds);
  const dangerRatio = Math.min(1, world.overflowTime / OVERFLOW_GRACE);

  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = overflowing ? 2.5 : 1.6;
  ctx.strokeStyle = overflowing ? dangerColor : line;
  ctx.globalAlpha = overflowing ? 0.65 + 0.35 * Math.sin(nowSec * 12) : 0.9;
  ctx.beginPath();
  ctx.moveTo(8, DANGER_Y);
  ctx.lineTo(WORLD_WIDTH - 8, DANGER_Y);
  ctx.stroke();
  ctx.restore();

  if (overflowing && world.overflowTime > 0.25) {
    const leftSec = Math.max(0.1, OVERFLOW_GRACE - world.overflowTime);
    ctx.save();
    ctx.fillStyle = dangerColor;
    ctx.beginPath();
    ctx.roundRect(WORLD_WIDTH - 64, DANGER_Y - 24, 54, 20, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px Rubik, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${leftSec.toFixed(1)}s`, WORLD_WIDTH - 37, DANGER_Y - 13.5);
    ctx.restore();
    if (dangerRatio > 0.15) {
      ctx.save();
      ctx.fillStyle = dangerColor;
      ctx.globalAlpha = 0.06 + dangerRatio * 0.1;
      ctx.fillRect(0, 0, WORLD_WIDTH, DANGER_Y);
      ctx.restore();
    }
  }

  // Ziellinie & nächstes wartendes Tier oben
  const game = currentGame();
  if (game && game.status === 'playing' && world.status === 'playing') {
    // Nach einem Wurf wächst das nächste Tier von selbst wieder nach.
    const grown = REDUCED_MOTION ? 1 : 1 - (world.cooldown / DROP_COOLDOWN) ** 2;
    const tier = currentTier();
    const animal = ANIMALS[tier] || ANIMALS[0];
    const ax = clampAimX(state.aimX, tier);
    const bob = REDUCED_MOTION ? 0 : Math.sin(nowSec * 4) * 1.5;

    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = muted;
    ctx.globalAlpha = (highContrast ? 0.6 : 0.3) * grown;
    ctx.beginPath();
    ctx.moveTo(ax, DROP_Y + animal.radius + 4);
    ctx.lineTo(ax, WORLD_HEIGHT - 8);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(ax, DROP_Y + bob);
    ctx.scale(Math.max(0.01, grown), Math.max(0.01, grown));
    drawAnimal(ctx, tier, animal.radius, { highContrast });
    ctx.restore();
  }

  // Alle Tiere in der Box
  for (let i = 0; i < world.bodies.length; i++) {
    const b = world.bodies[i];
    const blinkCycle = (nowSec + (b.id * 1.37) % 4) % 4.3;
    const blink = !REDUCED_MOTION && blinkCycle > 4.14;
    const worried = overflowSet.has(b.id) && world.overflowTime > 0.25;
    ctx.save();
    ctx.translate(b.x, b.y);
    drawAnimal(ctx, b.tier, b.r, {
      angle: b.angle,
      scaleX: b.scaleX,
      scaleY: b.scaleY,
      blink,
      worried,
      highContrast,
    });
    ctx.restore();
  }

  // Schockwellen & Partikel beim Verschmelzen
  for (const ring of state.rings) {
    ctx.save();
    ctx.strokeStyle = ring.color;
    ctx.globalAlpha = Math.max(0, ring.alpha);
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const pt of state.particles) {
    ctx.save();
    ctx.fillStyle = pt.color;
    ctx.globalAlpha = Math.max(0, 1 - pt.age / pt.life);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const pop of state.popups) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, pop.alpha);
    ctx.font = pop.big ? '800 20px Rubik, sans-serif' : '700 16px Rubik, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = surface;
    ctx.strokeText(pop.text, pop.x, pop.y);
    ctx.fillStyle = muted;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }
}

// ---------- Spielaktion: Fallenlassen, Merges, Ende ----------

function tryDrop() {
  if (!canPlay()) return;
  // Zu früh getippt: nicht verschlucken, sondern gleich nach der Pause abwerfen.
  state.dropQueued = state.world.cooldown > 0;
  if (state.dropQueued) return;
  const game = currentGame();
  const tier = currentTier();
  // Ein Hauch Streuung, sonst stapeln sich Tiere an derselben Stelle zu einem perfekten Turm, der nie kippt.
  const body = dropAnimal(state.world, tier, state.aimX + (Math.random() - 0.5) * 2);
  if (!body) return;

  if (state.mode === 'classic') {
    game.drops = state.world.drops;
    game.currentTier = game.nextTier;
    game.nextTier = weightedDropTier(Math.random, game.drops + 1);
  } else {
    game.drops = state.world.drops;
  }
  state.aimX = clampAimX(state.aimX, currentTier());
  playDrop();
  syncGameToState();
  schedulePersist();
  renderAll();
  els.srStatus.textContent = `${ANIMALS[tier].name} abgeworfen`;
}

function handleMerges(merges) {
  const game = currentGame();
  if (!game) return;
  for (const ev of merges) {
    playMerge(ev.tier, ev.combo, { doubleWhale: ev.doubleWhale });
    spawnMergeEffects(ev);
    if (ev.doubleWhale) {
      burstConfetti({ kind: 'win', count: 140 });
      toast('🌊 Doppel-Wal! +100 Punkte!', 2400);
    } else if (ev.tier === ANIMALS.length - 1) {
      burstConfetti({ kind: 'burst', count: 90, origin: { x: 0.5, y: 0.45 } });
      toast('🐋 Ein Wal ist entstanden!', 2200);
    }
  }
  syncGameToState();
  syncLiveProgress(sectionData(), game);
  const unlocked = unlockSuikaAchievements(state.profile.data);
  if (unlocked.length > 0) {
    for (const badge of unlocked) state.unseenBadges.add(badge.id);
    showBadgePopups(unlocked, { onShow: (badge) => state.unseenBadges.add(badge.id) });
  }
  schedulePersist();
  renderAll();
}

async function handleGameOver() {
  const game = currentGame();
  if (!game || state.busy) return;
  state.busy = true;
  syncGameToState();
  const { isBestScore } = recordRunFinished(sectionData(), game);
  if (state.mode === 'daily') {
    state.profile.data.dayStreak = recordDailyWin(state.profile.data.dayStreak, game.day);
  }
  const unlocked = unlockSuikaAchievements(state.profile.data);
  for (const badge of unlocked) state.unseenBadges.add(badge.id);
  state.duel?.finish({ ok: true, s: game.score });
  persist();
  renderAll();

  const profile = state.profile;
  const mode = state.mode;
  const stillHere = () => state.profile === profile && state.mode === mode && currentGame() === game;

  if (isBestScore || game.whales > 0) {
    playWin();
    burstConfetti();
    if (isBestScore) toast('Neuer Rekord! 🎉', 2000);
  } else {
    playLose();
  }

  await wait(REDUCED_MOTION ? 450 : 1200);
  if (!stillHere()) {
    state.busy = false;
    return;
  }
  await showBadgePopups(unlocked, { onShow: (badge) => state.unseenBadges.add(badge.id) });
  state.busy = false;
  if (stillHere() && !document.querySelector('dialog[open]')) {
    showStats({ result: { game, isBestScore } });
  }
}

function tick(now) {
  requestAnimationFrame(tick);
  const dt = state.lastTickTime ? Math.min(0.05, Math.max(0, (now - state.lastTickTime) / 1000)) : 0;
  state.lastTickTime = now;

  // Tastatur-Steuerung weich bewegen
  if (canPlay()) {
    let dir = 0;
    if (state.keys.has('ArrowLeft') || state.keys.has('KeyA')) dir -= 1;
    if (state.keys.has('ArrowRight') || state.keys.has('KeyD')) dir += 1;
    if (dir !== 0) {
      state.aimX = clampAimX(state.aimX + dir * KEY_AIM_SPEED * dt, currentTier());
    }
  }

  if (state.dropQueued && state.world.cooldown <= 0) tryDrop();

  // Physik nur laufen lassen, wenn sichtbar und kein Dialog offen
  if (
    state.profile &&
    state.world &&
    currentGame()?.status === 'playing' &&
    state.world.status === 'playing' &&
    !document.hidden &&
    !state.busy &&
    !document.querySelector('dialog[open]') &&
    !isBadgePopupOpen()
  ) {
    state.accumulator = Math.min(0.1, state.accumulator + dt);
    let strongestImpact = null;
    while (state.accumulator >= FIXED_DT) {
      const { merges, impacts, gameOver } = stepWorld(state.world, FIXED_DT);
      state.accumulator -= FIXED_DT;
      for (const imp of impacts) {
        if (!strongestImpact || imp.speed > strongestImpact.speed) strongestImpact = imp;
      }
      if (merges.length > 0) handleMerges(merges);
      if (gameOver || isBadgePopupOpen() || state.busy) {
        if (gameOver) handleGameOver();
        break;
      }
    }
    if (strongestImpact && now - state.bumpSoundAt > 95) {
      state.bumpSoundAt = now;
      playBump(strongestImpact.tier, strongestImpact.speed);
    }
    if (state.world.overflowIds.length > 0 && state.world.overflowTime > 0.35) {
      if (now - state.dangerSoundAt > 580) {
        state.dangerSoundAt = now;
        playDangerTick(Math.min(1, state.world.overflowTime / OVERFLOW_GRACE));
      }
    }
  }

  updateEffects(dt);
  drawWorld(now / 1000);
}

// ---------- Statistik, Sammlung, Abzeichen, Rangliste ----------

function updateCountdown() {
  const total = secondsUntilBerlinMidnight();
  const pad = (n) => String(n).padStart(2, '0');
  const text = `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  $('countdown').replaceChildren('Neue Tages-Runde in ', Object.assign(document.createElement('strong'), { textContent: text }));
  checkNewDay();
}

function stopCountdown() {
  clearInterval(state.countdownTimer);
  state.countdownTimer = null;
}

function renderBadges() {
  renderBadgePanel(suikaAchievements(state.profile.data), BADGE_GROUPS, state.unseenBadges);
}

function selectStatsTab(tab) {
  showStatsTab(tab, state.unseenBadges, renderBadges);
}

function showStats({ result = null, tab = 'stats' } = {}) {
  if (!state.profile || !currentGame()) return;
  const data = sectionData();
  const stats = data.stats;
  const game = currentGame();
  const finished = game.status === 'over';
  state.statsResult = finished ? result || { game, isBestScore: Boolean(game.beatBest) } : null;

  $('stats-mode').textContent = state.duel ? `Duell gegen ${state.duel.opponent.name}` : state.mode === 'daily' ? `Tages-Runde #${puzzleNumber(state.today)}` : 'Klassisch';
  const numbers = $('stats-numbers');
  numbers.classList.remove('is-three');
  numbers.replaceChildren(
    statBox(formatScore(stats.bestScore), 'Rekord'),
    statBox(formatScore(averageScore(stats)), 'Ø Punkte'),
    statBox(stats.played, 'Runden'),
    statBox(stats.whales, 'Wale'),
  );

  // Entdeckte Tier-Sammlung
  els.collectionGrid.replaceChildren(
    ...ANIMALS.map((animal) => {
      const unlocked = animal.tier <= stats.bestTier;
      const li = el('li', unlocked ? 'is-unlocked' : 'is-locked');
      const c = document.createElement('canvas');
      renderAnimalIcon(c, animal.tier, 32);
      li.append(c, el('span', '', unlocked ? animal.name : '???'));
      return li;
    }),
  );

  $('result-section').hidden = !finished;
  if (finished && state.duel) showDuelResult(state.duel);
  $('countdown').hidden = !(finished && state.mode === 'daily');
  stopCountdown();
  if (finished) {
    const { game: doneGame, isBestScore } = state.statsResult;
    const animal = ANIMALS[doneGame.bestTier] || ANIMALS[0];
    $('result-icon').textContent = animal.emoji;
    $('result-title').textContent = state.mode === 'daily' ? 'Tages-Runde geschafft!' : 'Runde beendet';
    $('result-summary').textContent = `${formatScore(doneGame.score)} Punkte · bis ${animal.name}`;
    $('result-best').hidden = !isBestScore;
    $('next-label').textContent = state.duel ? 'Zur Startseite' : state.mode === 'daily' ? 'Klassisch spielen' : 'Neue Runde';
    if (state.mode === 'daily') {
      updateCountdown();
      state.countdownTimer = setInterval(updateCountdown, 1000);
    }
  }

  renderBadges();
  selectStatsTab(tab);
  openDialog(els.statsDialog);
}

const RANKING_CAPTION = {
  daily: () => `Tages-Runde #${puzzleNumber(state.today)}: höchste Punktzahl zuerst.`,
  highscore: () => 'Höchste erreichte Punktzahl über alle Runden.',
  collection: () => 'Erreichte Wale und höchstes entdecktes Tier.',
};

function rankingProfiles() {
  const list = state.profiles.map((p) => (state.profile && p.id === state.profile.id ? state.profile : p));
  if (state.profile && !list.includes(state.profile)) list.push(state.profile);
  return list;
}

function rankingRows(board, profiles) {
  if (board === 'daily') {
    const rows = dailyRanking(profiles, state.today);
    return rows.map((row) => {
      const animal = ANIMALS[row.bestTier] || ANIMALS[0];
      if (row.tier === 0) {
        return {
          ...row,
          place: rankOf(rows, row.id, (r) => `${r.tier}:${r.score}:${r.bestTier}`),
          value: `${formatScore(row.score)}`,
          sub: `${animal.emoji} bis ${animal.name}`,
        };
      }
      if (row.tier === 1) {
        return { ...row, value: `${formatScore(row.score)}`, sub: 'läuft gerade …', empty: true };
      }
      return { ...row, value: '–', sub: 'heute noch offen', empty: true };
    });
  }
  if (board === 'highscore') {
    const rows = highscoreRanking(profiles);
    return rows.map((row) => {
      const animal = ANIMALS[row.bestTier] || ANIMALS[0];
      return {
        ...row,
        place: row.bestScore > 0 ? rankOf(rows, row.id, (r) => r.bestScore) : null,
        value: row.bestScore > 0 ? formatScore(row.bestScore) : '–',
        sub: row.played > 0 ? `${animal.emoji} ${animal.name} · ${row.played} Runden` : 'noch keine Runde',
        empty: row.bestScore === 0,
      };
    });
  }
  const rows = collectionRanking(profiles);
  return rows.map((row) => {
    const animal = ANIMALS[row.bestTier] || ANIMALS[0];
    const hasProgress = row.played > 0 || row.bestScore > 0;
    return {
      ...row,
      place: hasProgress ? rankOf(rows, row.id, (r) => `${r.whales}:${r.bestTier}:${r.bestScore}`) : null,
      value: row.whales > 0 ? `🐋 ${row.whales}` : animal.emoji,
      sub: hasProgress
        ? `${row.doubleWhales > 0 ? `${row.doubleWhales}× Doppel-Wal · ` : ''}bis ${animal.name}`
        : 'noch keine Runde',
      empty: !hasProgress,
    };
  });
}

function renderRanking() {
  const board = state.rankingBoard;
  for (const tab of els.rankingDialog.querySelectorAll('[data-board]')) {
    tab.setAttribute('aria-selected', String(tab.dataset.board === board));
  }
  $('ranking-caption').textContent = RANKING_CAPTION[board]();
  renderRankingRows(els.rankingList, rankingRows(board, rankingProfiles()), state.profile?.id);
}

async function loadProfileList() {
  try {
    state.profiles = await listProfiles();
  } catch {
    // Offline: nur eigenes Profil anzeigen
  }
}

function openRanking(board = state.rankingBoard) {
  state.rankingBoard = RANKING_CAPTION[board] ? board : 'daily';
  renderRanking();
  openDialog(els.rankingDialog);
  loadProfileList().then(() => {
    if (els.rankingDialog.open) renderRanking();
  });
}

// ---------- Tageswechsel & Cloud-Abgleich ----------

function checkNewDay() {
  const today = berlinDayKey();
  if (today === state.today || state.busy) return;
  state.today = today;
  if (!state.profile) return;
  ensureDaily();
  if (state.mode === 'daily') {
    if (els.statsDialog.open) els.statsDialog.close();
    loadWorldFromCurrentGame();
    toast('Neue Tages-Runde verfügbar!', 2000);
    renderAll();
  }
}

function applyProfileUpdate() {
  ensureDaily();
  ensureClassic();
  if (state.duel) return; // das Duell liegt nicht im Profil
  loadWorldFromCurrentGame();
  if (!state.busy) renderAll();
}

async function refreshFromCloud() {
  const profile = state.profile;
  if (!isCloud || !profile) return;
  await flushPending(profile.id, profile).catch(() => null);
  if (hasPendingSave(profile.id)) return;
  const revision = state.revision;
  let remote;
  try {
    remote = await fetchProfile(profile.id);
  } catch {
    return;
  }
  if (!remote || state.profile !== profile || state.busy || state.revision !== revision || hasPendingSave(profile.id)) return;
  if (timeValue(remote.updatedAt) === timeValue(profile.updatedAt)) return;
  const merged = mergeProfileData(remote.data, profile.data);
  profile.data = reuseUnchangedGames(profile.data, merged);
  profile.updatedAt = remote.updatedAt;
  applyProfileUpdate();
  if (JSON.stringify(merged) !== JSON.stringify(remote.data)) persist();
}

// ---------- Navigation & Start ----------

function goToHub({ switchProfile = false } = {}) {
  dismissBadgePopups();
  if (state.profile && state.world && currentGame()) syncGameToState();
  window.location.href = switchProfile ? '../?wechseln' : '../';
}

function startWithProfile(profile, duel = null) {
  state.profile = profile;
  state.today = berlinDayKey();
  state.unseenBadges.clear();
  ensureDaily();
  ensureClassic();
  if (unlockSuikaAchievements(profile.data).length > 0) schedulePersist();

  els.loadScreen.hidden = true;
  els.gameScreen.hidden = false;
  fillAvatar(els.switchProfile.querySelector('.avatar'), profile.name);
  els.switchProfile.querySelector('.profile-chip-name').textContent = profile.name;
  els.switchProfile.setAttribute('aria-label', `${profile.name} – Profil wechseln`);
  document.title = `Tier-Suika – ${profile.name}`;

  const data = sectionData();
  let startMode = data.daily.status === 'over' ? 'classic' : 'daily';
  if (duel?.play) {
    state.duel = duel;
    startMode = 'duel';
    showDuelBar(els.gameScreen, duel);
  }
  setMode(startMode);
  if (duel?.error) toast(duel.error, 3500);
  else if (startMode === 'classic') {
    toast('Tages-Runde heute schon gespielt ✓', 2200);
  }
  loadProfileList();
}

async function loadAndStart() {
  const id = lastProfileId();
  if (!id) {
    goToHub();
    return;
  }
  els.loadStatus.textContent = 'Profil wird geladen …';
  els.loadActions.replaceChildren();
  try {
    const profile = await loadProfile(id);
    if (!profile) {
      goToHub({ switchProfile: true });
      return;
    }
    const newRun = () => {
      const { day, ...game } = newDailyGame('');
      return game;
    };
    startWithProfile(profile, await loadDuel(profile, 'suika', newRun));
  } catch (error) {
    els.loadStatus.textContent = error.message || 'Profil konnte nicht geladen werden.';
    const retry = el('button', 'button button-secondary', 'Erneut versuchen');
    retry.type = 'button';
    retry.addEventListener('click', loadAndStart);
    const back = el('a', 'button button-secondary', 'Zur Startseite');
    back.href = '../';
    els.loadActions.append(retry, back);
  }
}

// ---------- Ereignisse ----------

function canvasXFromEvent(event) {
  const rect = els.canvas.getBoundingClientRect();
  if (!rect.width) return WORLD_WIDTH / 2;
  return ((event.clientX - rect.left) / rect.width) * WORLD_WIDTH;
}

function bindEvents() {
  const openBaseSettings = initSettings({
    dialog: els.settingsDialog,
    themeSelect: $('theme-select'),
    highContrast: $('high-contrast'),
    soundToggle: $('sound-toggle'),
  });
  $('high-contrast').addEventListener('change', refreshIconThemes);
  $('theme-select').addEventListener('change', refreshIconThemes);

  initBadgePopup();
  bindDialogs();
  addChallengeButton('suika');
  releaseFocusAfterTap(els.gameScreen);

  els.switchProfile.addEventListener('click', async () => {
    if (state.profile) await persist();
    goToHub({ switchProfile: true });
  });

  for (const tab of document.querySelectorAll('.mode-tab')) {
    tab.addEventListener('click', (event) => {
      if (event.detail > 0) tab.blur();
      if (!state.profile || state.busy) return;
      if (tab.dataset.mode !== state.mode) setMode(tab.dataset.mode);
    });
  }

  els.restartButton.addEventListener('click', (event) => {
    if (event.detail > 0) els.restartButton.blur();
    handleRestartClick();
  });

  els.overlayStats.addEventListener('click', () => showStats());
  els.overlayNext.addEventListener('click', () => {
    if (state.duel) goToHub();
    else if (state.mode === 'daily') setMode('classic');
    else startNewClassic();
  });

  for (const button of document.querySelectorAll('[data-open]')) {
    button.addEventListener('click', () => {
      const id = button.dataset.open;
      if (id === 'stats-dialog') showStats();
      else if (id === 'settings-dialog') openBaseSettings();
      else openDialog($(id));
    });
  }

  els.statsDialog.addEventListener('close', stopCountdown);
  $('share-button').addEventListener('click', () => {
    if (state.statsResult) {
      const url = `${location.origin}${location.pathname}`;
      shareResult(shareSummary(state.statsResult.game, url), toast, els.statsDialog);
    }
  });
  $('next-button').addEventListener('click', () => {
    if (state.busy) return;
    if (state.duel) {
      goToHub();
      return;
    }
    els.statsDialog.close();
    if (state.mode === 'daily') setMode('classic');
    else startNewClassic();
  });
  $('tab-stats').addEventListener('click', () => selectStatsTab('stats'));
  $('tab-badges').addEventListener('click', () => selectStatsTab('badges'));
  $('stats-ranking').addEventListener('click', () => openRanking(state.mode === 'daily' ? 'daily' : 'highscore'));

  for (const tab of els.rankingDialog.querySelectorAll('[data-board]')) {
    tab.addEventListener('click', () => {
      state.rankingBoard = tab.dataset.board;
      renderRanking();
    });
  }

  // Pointer-Steuerung auf dem Canvas
  els.canvas.addEventListener('pointerdown', (event) => {
    if (event.button && event.button !== 0) return;
    if (!canPlay()) return;
    event.preventDefault();
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
    cancelRestartConfirm();
    state.dragging = true;
    state.dragPointerId = event.pointerId;
    els.canvas.setPointerCapture?.(event.pointerId);
    state.aimX = clampAimX(canvasXFromEvent(event), currentTier());
  });

  els.canvas.addEventListener('pointermove', (event) => {
    if (state.dragging && event.pointerId === state.dragPointerId) {
      state.aimX = clampAimX(canvasXFromEvent(event), currentTier());
    } else if (event.pointerType === 'mouse' && canPlay()) {
      state.aimX = clampAimX(canvasXFromEvent(event), currentTier());
    }
  });

  els.canvas.addEventListener('pointerup', (event) => {
    if (!state.dragging || event.pointerId !== state.dragPointerId) return;
    state.dragging = false;
    state.dragPointerId = null;
    state.aimX = clampAimX(canvasXFromEvent(event), currentTier());
    tryDrop();
  });

  els.canvas.addEventListener('pointercancel', (event) => {
    if (event.pointerId === state.dragPointerId) {
      state.dragging = false;
      state.dragPointerId = null;
    }
  });

  // Tastatur-Steuerung
  document.addEventListener(
    'keydown',
    (event) => {
      if (isBadgePopupOpen()) {
        if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (!event.repeat) advanceBadgePopup();
        }
        return;
      }
      if (!canPlay()) return;
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(event.code)) {
        state.keys.add(event.code);
        if (!event.repeat) {
          const dir = event.code === 'ArrowLeft' || event.code === 'KeyA' ? -1 : 1;
          state.aimX = clampAimX(state.aimX + dir * 10, currentTier());
        }
        return;
      }
      if (event.code === 'Space' || event.code === 'ArrowDown') {
        const tag = document.activeElement?.tagName;
        if (tag === 'BUTTON' && event.code === 'Space') return;
        event.preventDefault();
        if (!event.repeat) tryDrop();
      } else if (event.code === 'Enter') {
        const tag = document.activeElement?.tagName;
        if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'SELECT') return;
        event.preventDefault();
        if (!event.repeat) tryDrop();
      }
    },
    true,
  );

  document.addEventListener('keyup', (event) => {
    state.keys.delete(event.code);
  });

  window.addEventListener('blur', () => {
    state.keys.clear();
    state.dragging = false;
    state.dragPointerId = null;
  });

  document.addEventListener('visibilitychange', () => {
    if (!state.profile) return;
    if (document.visibilityState === 'hidden') {
      persist();
      return;
    }
    checkNewDay();
    refreshFromCloud();
  });

  window.addEventListener('pagehide', () => {
    if (state.profile) persist();
  });

  window.addEventListener('online', () => {
    flushAllPending();
  });

  setInterval(() => {
    checkNewDay();
    if (state.profile && hasPendingSave(state.profile.id)) {
      flushPending(state.profile.id, state.profile).catch(() => null);
    }
  }, 30_000);

  onConflictMerged((profile) => {
    if (profile === state.profile) applyProfileUpdate();
  });
}

buildStaticIcons();
bindEvents();
requestAnimationFrame(tick);
loadAndStart();
