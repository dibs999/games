// Die 11 Tier-Stufen für Tier-Suika (DOM-frei, damit Node-Tests sie direkt laden können).
// Jede Stufe definiert Größe, Punkte, Farbpalette und eine Canvas-2D-Vektorzeichnung
// exakt innerhalb des Kreises mit Radius r (sichtbarer Umriss = Physik-Kreis).

export const ANIMALS = [
  { tier: 0, id: 'ladybug', name: 'Marienkäfer', emoji: '🐞', radius: 15, points: 0, fill: '#e5483b', shade: '#99201a', accent: '#2b1e1c' },
  { tier: 1, id: 'mouse', name: 'Maus', emoji: '🐭', radius: 20, points: 1, fill: '#b8b0c8', shade: '#6f6682', accent: '#f6a6bc' },
  { tier: 2, id: 'chick', name: 'Küken', emoji: '🐤', radius: 26, points: 3, fill: '#ffd13b', shade: '#be8309', accent: '#ff7d26' },
  { tier: 3, id: 'frog', name: 'Frosch', emoji: '🐸', radius: 33, points: 6, fill: '#57ba47', shade: '#2c7521', accent: '#d2efb0' },
  { tier: 4, id: 'fox', name: 'Fuchs', emoji: '🦊', radius: 41, points: 10, fill: '#f27428', shade: '#a64110', accent: '#fff2e2' },
  { tier: 5, id: 'pig', name: 'Schwein', emoji: '🐷', radius: 50, points: 15, fill: '#ff9ebb', shade: '#be5579', accent: '#ff6f99' },
  { tier: 6, id: 'panda', name: 'Panda', emoji: '🐼', radius: 60, points: 21, fill: '#fcfaf7', shade: '#2a262c', accent: '#353038' },
  { tier: 7, id: 'lion', name: 'Löwe', emoji: '🦁', radius: 71, points: 28, fill: '#f5b344', shade: '#8d4311', accent: '#ba5a1a' },
  { tier: 8, id: 'hippo', name: 'Nilpferd', emoji: '🦛', radius: 83, points: 36, fill: '#976bc5', shade: '#583782', accent: '#cbaae8' },
  { tier: 9, id: 'elephant', name: 'Elefant', emoji: '🐘', radius: 96, points: 45, fill: '#8ba4bd', shade: '#485f77', accent: '#c9dcf0' },
  { tier: 10, id: 'whale', name: 'Wal', emoji: '🐋', radius: 110, points: 55, fill: '#2c8ed4', shade: '#144c7c', accent: '#b4ebfc' },
];

export const DROP_MAX_TIER = 4; // Marienkäfer bis Fuchs können oben abgeworfen werden
export const DOUBLE_WHALE_POINTS = 100;

export function mergePoints(tier) {
  if (!Number.isInteger(tier) || tier < 0 || tier >= ANIMALS.length) return 0;
  if (tier === ANIMALS.length - 1) return DOUBLE_WHALE_POINTS;
  return ANIMALS[tier + 1].points;
}

// ---------- Canvas-2D-Vektorzeichnungen ----------

function circlePath(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function drawEyes(ctx, leftX, rightX, y, eyeR, { blink = false, worried = false, lightSclera = false, pupilColor = '#251a17' } = {}) {
  for (const x of [leftX, rightX]) {
    if (worried) {
      ctx.fillStyle = '#ffffff';
      circlePath(ctx, x, y, eyeR * 1.45);
      ctx.fill();
      ctx.strokeStyle = pupilColor;
      ctx.lineWidth = Math.max(1, eyeR * 0.35);
      ctx.stroke();
      ctx.fillStyle = pupilColor;
      circlePath(ctx, x, y + eyeR * 0.1, eyeR * 0.62);
      ctx.fill();
      continue;
    }
    if (blink) {
      ctx.strokeStyle = lightSclera ? '#ffffff' : pupilColor;
      ctx.lineWidth = Math.max(1.2, eyeR * 0.55);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(x, y + eyeR * 0.15, eyeR * 0.95, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = lightSclera ? '#ffffff' : pupilColor;
    circlePath(ctx, x, y, eyeR);
    ctx.fill();
    if (lightSclera) {
      ctx.fillStyle = pupilColor;
      circlePath(ctx, x, y, eyeR * 0.58);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    circlePath(ctx, x - eyeR * 0.32, y - eyeR * 0.32, eyeR * 0.34);
    ctx.fill();
  }
}

function drawCheeks(ctx, leftX, rightX, y, rx, ry, color = 'rgba(255, 118, 138, 0.45)') {
  ctx.fillStyle = color;
  for (const x of [leftX, rightX]) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSmile(ctx, x, y, w, { worried = false, color = '#2a1d17', lineWidth = 1.6 } = {}) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (worried) {
    ctx.fillStyle = '#3d2224';
    ctx.beginPath();
    ctx.ellipse(x, y + w * 0.15, w * 0.48, w * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    return;
  }
  ctx.beginPath();
  ctx.arc(x - w * 0.45, y - w * 0.05, w * 0.45, 0.15 * Math.PI, 0.88 * Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w * 0.45, y - w * 0.05, w * 0.45, 0.12 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
}

function drawSweatDrop(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#70d2ff';
  ctx.strokeStyle = '#1b5f8a';
  ctx.lineWidth = Math.max(1, size * 0.18);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * 0.85, size * 0.15, 0, size * 0.85);
  ctx.quadraticCurveTo(-size * 0.85, size * 0.15, 0, -size);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSphereBase(ctx, r, fill, shade, outlineColor, lineWidth) {
  const grad = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.12, 0, 0, r);
  grad.addColorStop(0, fill);
  grad.addColorStop(0.76, fill);
  grad.addColorStop(1, shade);
  ctx.fillStyle = grad;
  circlePath(ctx, 0, 0, r - lineWidth * 0.5);
  ctx.fill();

  // Weicher Glanzpunkt oben links
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.28, -r * 0.38, r * 0.36, r * 0.2, -0.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = lineWidth;
  circlePath(ctx, 0, 0, r - lineWidth * 0.5);
  ctx.stroke();
}

export function drawAnimal(
  ctx,
  tier,
  radius,
  { angle = 0, scaleX = 1, scaleY = 1, blink = false, worried = false, highContrast = false } = {},
) {
  const animal = ANIMALS[tier] || ANIMALS[0];
  const r = radius;
  const lw = Math.max(1.4, r * (highContrast ? 0.08 : 0.05));
  const outline = highContrast ? '#181115' : animal.shade;

  ctx.save();
  ctx.rotate(angle);
  ctx.scale(scaleX, scaleY);

  // Alles bleibt sauber innerhalb des Kreises mit Radius r, damit Optik = Physik-Hitbox ist.
  ctx.save();
  circlePath(ctx, 0, 0, r - lw * 0.3);
  ctx.clip();

  drawSphereBase(ctx, r, animal.fill, animal.shade, outline, lw);

  switch (animal.id) {
    case 'ladybug': {
      // Flügelnaht & Punkte
      ctx.strokeStyle = '#2b1e1c';
      ctx.lineWidth = Math.max(1.2, r * 0.09);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.24);
      ctx.lineTo(0, r * 0.94);
      ctx.stroke();

      ctx.fillStyle = '#2b1e1c';
      for (const [sx, sy, sr] of [
        [-0.44, 0.08, 0.16],
        [0.44, 0.08, 0.16],
        [-0.36, 0.54, 0.13],
        [0.36, 0.54, 0.13],
      ]) {
        circlePath(ctx, sx * r, sy * r, sr * r);
        ctx.fill();
      }
      // Schwarzer Kopf oben
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.54, r * 0.68, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      drawEyes(ctx, -r * 0.24, r * 0.24, -r * 0.5, r * 0.12, { blink, worried, lightSclera: true });
      break;
    }

    case 'mouse': {
      // Große runde Ohren oben im Kreis
      for (const side of [-1, 1]) {
        ctx.fillStyle = animal.fill;
        ctx.strokeStyle = outline;
        ctx.lineWidth = lw * 0.75;
        circlePath(ctx, side * r * 0.52, -r * 0.48, r * 0.33);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = animal.accent;
        circlePath(ctx, side * r * 0.52, -r * 0.46, r * 0.2);
        ctx.fill();
      }
      drawCheeks(ctx, -r * 0.44, r * 0.44, r * 0.18, r * 0.14, r * 0.09);
      drawEyes(ctx, -r * 0.27, r * 0.27, -r * 0.06, r * 0.11, { blink, worried });
      // Rosa Stupsnäschen & Schnurrhaare
      ctx.fillStyle = '#ee6d92';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.14, r * 0.13, r * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
      drawSmile(ctx, 0, r * 0.28, r * 0.18, { worried, lineWidth: Math.max(1.1, r * 0.055) });
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1, r * 0.045);
      for (const side of [-1, 1]) {
        for (const dy of [-0.05, 0.08]) {
          ctx.beginPath();
          ctx.moveTo(side * r * 0.28, r * (0.14 + dy));
          ctx.lineTo(side * r * 0.76, r * (0.1 + dy * 1.9));
          ctx.stroke();
        }
      }
      break;
    }

    case 'chick': {
      // Kleiner Flausch-Bogen am Scheitel & Flügel-Kontur
      ctx.fillStyle = 'rgba(255, 248, 214, 0.48)';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.48, r * 0.54, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      drawCheeks(ctx, -r * 0.44, r * 0.44, r * 0.16, r * 0.13, r * 0.085, 'rgba(255, 110, 74, 0.38)');
      drawEyes(ctx, -r * 0.28, r * 0.28, -r * 0.1, r * 0.1, { blink, worried });
      // Orangener Schnabel
      ctx.fillStyle = worried ? '#d95816' : animal.accent;
      ctx.strokeStyle = '#9c4308';
      ctx.lineWidth = Math.max(1.1, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(-r * 0.16, r * 0.08);
      ctx.lineTo(0, r * (worried ? 0.32 : 0.24));
      ctx.lineTo(r * 0.16, r * 0.08);
      ctx.quadraticCurveTo(0, r * 0.01, -r * 0.16, r * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'frog': {
      // Heller Bauch/Kinn
      ctx.fillStyle = animal.accent;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.46, r * 0.68, r * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();
      // Markante Frosch-Augenkreise oben
      for (const side of [-1, 1]) {
        ctx.fillStyle = animal.fill;
        ctx.strokeStyle = outline;
        ctx.lineWidth = lw * 0.7;
        circlePath(ctx, side * r * 0.38, -r * 0.42, r * 0.24);
        ctx.fill();
        ctx.stroke();
      }
      drawEyes(ctx, -r * 0.38, r * 0.38, -r * 0.42, r * 0.13, { blink, worried, lightSclera: true });
      drawCheeks(ctx, -r * 0.48, r * 0.48, r * 0.06, r * 0.13, r * 0.08);
      // Breites Frosch-Lächeln + kleine Nasenlöcher
      ctx.fillStyle = outline;
      for (const side of [-1, 1]) {
        circlePath(ctx, side * r * 0.1, -r * 0.08, r * 0.035);
        ctx.fill();
      }
      if (worried) {
        drawSmile(ctx, 0, r * 0.22, r * 0.26, { worried: true, lineWidth: Math.max(1.2, r * 0.05) });
      } else {
        ctx.strokeStyle = '#244f1c';
        ctx.lineWidth = Math.max(1.3, r * 0.05);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, r * 0.02, r * 0.34, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.stroke();
      }
      break;
    }

    case 'fox': {
      // Spitze Fuchsohren innen
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#3b2418';
        ctx.beginPath();
        ctx.moveTo(side * r * 0.16, -r * 0.44);
        ctx.lineTo(side * r * 0.58, -r * 0.78);
        ctx.lineTo(side * r * 0.74, -r * 0.24);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = animal.accent;
        ctx.beginPath();
        ctx.moveTo(side * r * 0.28, -r * 0.44);
        ctx.lineTo(side * r * 0.54, -r * 0.66);
        ctx.lineTo(side * r * 0.63, -r * 0.3);
        ctx.closePath();
        ctx.fill();
      }
      // Cremefarbene Backenzeichnung
      ctx.fillStyle = animal.accent;
      ctx.beginPath();
      ctx.moveTo(-r, r * 0.12);
      ctx.quadraticCurveTo(-r * 0.45, -r * 0.05, 0, r * 0.25);
      ctx.quadraticCurveTo(r * 0.45, -r * 0.05, r, r * 0.12);
      ctx.lineTo(r, r);
      ctx.lineTo(-r, r);
      ctx.closePath();
      ctx.fill();

      drawCheeks(ctx, -r * 0.48, r * 0.48, r * 0.34, r * 0.11, r * 0.07);
      drawEyes(ctx, -r * 0.32, r * 0.32, -r * 0.05, r * 0.095, { blink, worried });
      // Schwarze Schnauzenspitze
      ctx.fillStyle = '#2a1d17';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.25, r * 0.13, r * 0.095, 0, 0, Math.PI * 2);
      ctx.fill();
      drawSmile(ctx, 0, r * 0.4, r * 0.16, { worried, lineWidth: Math.max(1.2, r * 0.045) });
      break;
    }

    case 'pig': {
      // Geknickte Schweineohren oben
      for (const side of [-1, 1]) {
        ctx.fillStyle = animal.accent;
        ctx.strokeStyle = outline;
        ctx.lineWidth = lw * 0.7;
        ctx.beginPath();
        ctx.moveTo(side * r * 0.22, -r * 0.56);
        ctx.quadraticCurveTo(side * r * 0.68, -r * 0.8, side * r * 0.72, -r * 0.32);
        ctx.quadraticCurveTo(side * r * 0.45, -r * 0.36, side * r * 0.22, -r * 0.56);
        ctx.fill();
        ctx.stroke();
      }
      drawCheeks(ctx, -r * 0.5, r * 0.5, r * 0.14, r * 0.13, r * 0.08, 'rgba(255, 92, 136, 0.35)');
      drawEyes(ctx, -r * 0.34, r * 0.34, -r * 0.14, r * 0.085, { blink, worried });
      // Großer Rüssel
      ctx.fillStyle = '#ff7da4';
      ctx.strokeStyle = outline;
      ctx.lineWidth = lw * 0.7;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.16, r * 0.32, r * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#8b2949';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * r * 0.11, r * 0.16, r * 0.052, r * 0.085, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      drawSmile(ctx, 0, r * 0.47, r * 0.15, { worried, color: '#8b2949', lineWidth: Math.max(1.2, r * 0.042) });
      break;
    }

    case 'panda': {
      // Schwarze Pandaohren innen
      ctx.fillStyle = animal.accent;
      for (const side of [-1, 1]) {
        circlePath(ctx, side * r * 0.54, -r * 0.54, r * 0.24);
        ctx.fill();
      }
      // Typische schräge schwarze Augenflecken
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * r * 0.33, -r * 0.06);
        ctx.rotate(side * -0.28);
        ctx.fillStyle = animal.accent;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.21, r * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      drawEyes(ctx, -r * 0.32, r * 0.32, -r * 0.07, r * 0.095, { blink, worried, lightSclera: true });
      drawCheeks(ctx, -r * 0.5, r * 0.5, r * 0.22, r * 0.12, r * 0.07);
      // Schwarze Nase & Lächeln
      ctx.fillStyle = animal.accent;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.17, r * 0.12, r * 0.085, 0, 0, Math.PI * 2);
      ctx.fill();
      drawSmile(ctx, 0, r * 0.31, r * 0.16, { worried, color: animal.accent, lineWidth: Math.max(1.4, r * 0.04) });
      break;
    }

    case 'lion': {
      // Wellen-Mähne entlang des Rands
      ctx.fillStyle = animal.accent;
      ctx.strokeStyle = outline;
      ctx.lineWidth = lw * 0.65;
      const lobes = 12;
      ctx.beginPath();
      for (let i = 0; i <= lobes * 2; i++) {
        const a = (i / (lobes * 2)) * Math.PI * 2;
        const rad = i % 2 === 0 ? r * 0.94 : r * 0.78;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Goldenes Gesicht innen
      ctx.fillStyle = animal.fill;
      circlePath(ctx, 0, r * 0.04, r * 0.7);
      ctx.fill();
      ctx.stroke();

      // Kleine Löwenohren am inneren Gesicht
      for (const side of [-1, 1]) {
        ctx.fillStyle = animal.fill;
        circlePath(ctx, side * r * 0.45, -r * 0.45, r * 0.15);
        ctx.fill();
        ctx.stroke();
      }

      drawCheeks(ctx, -r * 0.38, r * 0.38, r * 0.18, r * 0.1, r * 0.06);
      drawEyes(ctx, -r * 0.24, r * 0.24, -r * 0.06, r * 0.075, { blink, worried });
      // Dreiecksnase + Schnauze
      ctx.fillStyle = '#fff0d6';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.22, r * 0.24, r * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5e2b0d';
      ctx.beginPath();
      ctx.moveTo(-r * 0.1, r * 0.11);
      ctx.lineTo(r * 0.1, r * 0.11);
      ctx.lineTo(0, r * 0.23);
      ctx.closePath();
      ctx.fill();
      drawSmile(ctx, 0, r * 0.26, r * 0.14, { worried, color: '#5e2b0d', lineWidth: Math.max(1.3, r * 0.036) });
      break;
    }

    case 'hippo': {
      // Kleine Ohren oben
      for (const side of [-1, 1]) {
        ctx.fillStyle = animal.fill;
        ctx.strokeStyle = outline;
        ctx.lineWidth = lw * 0.7;
        circlePath(ctx, side * r * 0.48, -r * 0.56, r * 0.17);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = animal.accent;
        circlePath(ctx, side * r * 0.48, -r * 0.56, r * 0.09);
        ctx.fill();
      }
      drawEyes(ctx, -r * 0.34, r * 0.34, -r * 0.24, r * 0.08, { blink, worried, lightSclera: true });
      // Breite runde Nilpferd-Schnauze
      ctx.fillStyle = animal.accent;
      ctx.strokeStyle = outline;
      ctx.lineWidth = lw * 0.75;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.24, r * 0.64, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Nasenlöcher
      ctx.fillStyle = animal.shade;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * r * 0.22, r * 0.12, r * 0.075, r * 0.11, side * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // Niedliche Zähnchen & Mund
      if (worried) {
        drawSmile(ctx, 0, r * 0.38, r * 0.2, { worried: true, color: animal.shade, lineWidth: Math.max(1.4, r * 0.035) });
      } else {
        ctx.strokeStyle = animal.shade;
        ctx.lineWidth = Math.max(1.5, r * 0.036);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, r * 0.24, r * 0.36, 0.16 * Math.PI, 0.84 * Math.PI);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.roundRect(side * r * 0.22 - r * 0.06, r * 0.48, r * 0.12, r * 0.11, r * 0.04);
          ctx.fill();
        }
      }
      break;
    }

    case 'elephant': {
      // Große Ohren seitlich im Kreis
      for (const side of [-1, 1]) {
        ctx.fillStyle = animal.fill;
        ctx.strokeStyle = outline;
        ctx.lineWidth = lw * 0.7;
        ctx.beginPath();
        ctx.ellipse(side * r * 0.62, -r * 0.05, r * 0.34, r * 0.52, side * -0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = animal.accent;
        ctx.beginPath();
        ctx.ellipse(side * r * 0.62, -r * 0.03, r * 0.21, r * 0.36, side * -0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      // Stirn-/Gesichts-Kontur
      ctx.fillStyle = animal.fill;
      circlePath(ctx, 0, -r * 0.02, r * 0.56);
      ctx.fill();

      drawCheeks(ctx, -r * 0.36, r * 0.36, r * 0.12, r * 0.1, r * 0.06);
      drawEyes(ctx, -r * 0.27, r * 0.27, -r * 0.14, r * 0.072, { blink, worried });

      // Kleine Stoßzähne
      ctx.fillStyle = '#fff9ee';
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1.2, r * 0.028);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * r * 0.14, r * 0.22);
        ctx.quadraticCurveTo(side * r * 0.36, r * 0.32, side * r * 0.28, r * 0.5);
        ctx.quadraticCurveTo(side * r * 0.22, r * 0.36, side * r * 0.1, r * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Rüssel geschwungen
      ctx.fillStyle = animal.fill;
      ctx.strokeStyle = outline;
      ctx.lineWidth = lw * 0.7;
      ctx.beginPath();
      ctx.moveTo(-r * 0.13, r * 0.06);
      ctx.quadraticCurveTo(-r * 0.14, r * 0.64, r * 0.2, r * 0.68);
      ctx.arc(r * 0.2, r * 0.58, r * 0.1, Math.PI * 0.5, -Math.PI * 0.5, true);
      ctx.quadraticCurveTo(r * 0.04, r * 0.5, r * 0.13, r * 0.06);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'whale': {
      // Heller Wellenbauch im unteren Drittel
      ctx.fillStyle = animal.accent;
      ctx.beginPath();
      ctx.moveTo(-r, r * 0.24);
      ctx.quadraticCurveTo(-r * 0.5, r * 0.12, 0, r * 0.26);
      ctx.quadraticCurveTo(r * 0.5, r * 0.4, r, r * 0.22);
      ctx.lineTo(r, r);
      ctx.lineTo(-r, r);
      ctx.closePath();
      ctx.fill();

      // Kleine Wasserfontäne als Krone oben
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, r * 0.055);
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.56);
        ctx.quadraticCurveTo(side * r * 0.14, -r * 0.84, side * r * 0.28, -r * 0.74);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      circlePath(ctx, 0, -r * 0.8, r * 0.055);
      ctx.fill();

      drawCheeks(ctx, -r * 0.52, r * 0.52, r * 0.1, r * 0.11, r * 0.065);
      drawEyes(ctx, -r * 0.42, r * 0.42, -r * 0.06, r * 0.072, { blink, worried, lightSclera: true });
      if (worried) {
        drawSmile(ctx, 0, r * 0.16, r * 0.18, { worried: true, color: animal.shade, lineWidth: Math.max(1.8, r * 0.036) });
      } else {
        ctx.strokeStyle = animal.shade;
        ctx.lineWidth = Math.max(2, r * 0.036);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, r * 0.02, r * 0.22, 0.2 * Math.PI, 0.8 * Math.PI);
        ctx.stroke();
      }
      break;
    }
  }

  if (worried) {
    drawSweatDrop(ctx, r * 0.52, -r * 0.42, Math.max(5, r * 0.18));
  }

  ctx.restore(); // clip

  // Sauberer äußerer Rand als Abschluss
  ctx.strokeStyle = outline;
  ctx.lineWidth = lw;
  circlePath(ctx, 0, 0, r - lw * 0.5);
  ctx.stroke();

  ctx.restore();
}
