import type { TreeSeasonId } from '../game/dataValidator';
import { hash32, mulberry32 } from '../game/terrain/rng';
import type { FixedMapChunkDecor } from '../game/terrain/terrainWorld';

export interface FixedDecorRenderOptions {
  originX: number;
  originY: number;
  localOffset: number;
  textureSize: number;
  season: TreeSeasonId;
  showLogs: boolean;
  skipInteractiveContainers?: boolean;
}

function drawShadowEllipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha = 0.34
): void {
  ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawSnowDustingPath(
  ctx: CanvasRenderingContext2D,
  alpha = 0.32
): void {
  ctx.fillStyle = `rgba(222, 234, 245, ${alpha})`;
  ctx.fill();
}

function drawRivetsAlongLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stepPx: number,
  radius = 1.05
): void {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const count = Math.max(2, Math.floor(len / stepPx));
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const rx = x0 + (x1 - x0) * t;
    const ry = y0 + (y1 - y0) * t;
    ctx.beginPath();
    ctx.arc(rx, ry, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCivilHullBase(
  ctx: CanvasRenderingContext2D,
  definePath: () => void,
  halfWidth: number,
  xStart: number,
  xEnd: number
): void {
  definePath();
  const hullGrad = ctx.createLinearGradient(0, -halfWidth, 0, halfWidth);
  hullGrad.addColorStop(0, '#7B828A');
  hullGrad.addColorStop(0.22, '#B6BDC4');
  hullGrad.addColorStop(0.5, '#D7DCE1');
  hullGrad.addColorStop(0.76, '#A3AAB2');
  hullGrad.addColorStop(1, '#686F76');
  ctx.fillStyle = hullGrad;
  ctx.fill();

  ctx.save();
  definePath();
  ctx.clip();

  // Subtle dorsal crown sheen + civil regional livery cheatline (burgundy/ochre)
  ctx.fillStyle = 'rgba(245, 248, 250, 0.22)';
  ctx.fillRect(xStart, -12, xEnd - xStart, 24);

  ctx.fillStyle = 'rgba(138, 58, 43, 0.84)';
  ctx.fillRect(xStart, -31, xEnd - xStart, 6);
  ctx.fillRect(xStart, 25, xEnd - xStart, 6);

  ctx.fillStyle = 'rgba(176, 132, 68, 0.72)';
  ctx.fillRect(xStart, -24.5, xEnd - xStart, 2.2);
  ctx.fillRect(xStart, 22.3, xEnd - xStart, 2.2);

  // Structural panel seams & skin rivets
  ctx.strokeStyle = 'rgba(32, 36, 40, 0.42)';
  ctx.lineWidth = 1.1;
  for (let sx = Math.ceil(xStart / 46) * 46; sx < xEnd; sx += 46) {
    ctx.beginPath();
    ctx.moveTo(sx, -halfWidth - 2);
    ctx.lineTo(sx, halfWidth + 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(240, 244, 248, 0.45)';
  drawRivetsAlongLine(ctx, xStart + 12, -16, xEnd - 12, -16, 14, 0.85);
  drawRivetsAlongLine(ctx, xStart + 12, 16, xEnd - 12, 16, 14, 0.85);
}

function drawOvalCabinWindows(
  ctx: CanvasRenderingContext2D,
  xs: number[],
  offsetsY: number[] = [-31, 25]
): void {
  for (const wx of xs) {
    for (const wy of offsetsY) {
      ctx.fillStyle = '#181E24';
      ctx.beginPath();
      ctx.ellipse(wx, wy + 3, 5.5, 3.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4B5259';
      ctx.lineWidth = 1.05;
      ctx.stroke();
    }
  }
}

function drawFuselage(
  ctx: CanvasRenderingContext2D,
  snowy: boolean,
  autumnOrWinter: boolean
): void {
  // Subtle impact skid gouge / churned earth beneath broken airframe sections
  ctx.save();
  const trenchGrad = ctx.createLinearGradient(-350, 0, 320, 0);
  trenchGrad.addColorStop(0, 'rgba(14, 12, 10, 0)');
  trenchGrad.addColorStop(0.2, 'rgba(16, 13, 11, 0.48)');
  trenchGrad.addColorStop(0.75, 'rgba(14, 12, 10, 0.56)');
  trenchGrad.addColorStop(1, 'rgba(18, 15, 12, 0)');
  ctx.fillStyle = trenchGrad;
  ctx.beginPath();
  ctx.ellipse(-20, 8, 345, 62, -0.02, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // --- SECTION 1: Settled aft cabin & sheared empennage stub ---
  ctx.save();
  ctx.translate(-228, -10);
  ctx.rotate(-0.14);
  drawShadowEllipse(ctx, 4, 8, 86, 38, 0.38);

  // Sheared horizontal stabilizer stub on port side
  ctx.fillStyle = '#AEB5BC';
  ctx.strokeStyle = '#181C20';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-64, -18);
  ctx.lineTo(-22, -26);
  ctx.lineTo(-32, -62);
  ctx.lineTo(-58, -56);
  ctx.lineTo(-68, -42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const defineAftPath = () => {
    ctx.beginPath();
    ctx.moveTo(-78, -22);
    ctx.lineTo(-84, -6);
    ctx.lineTo(-76, 14);
    ctx.lineTo(-68, 24);
    ctx.lineTo(64, 38);
    ctx.lineTo(74, 16);
    ctx.lineTo(62, -4);
    ctx.lineTo(72, -24);
    ctx.lineTo(58, -36);
    ctx.closePath();
  };
  drawCivilHullBase(ctx, defineAftPath, 40, -86, 78);
  drawOvalCabinWindows(ctx, [-30, 0, 30], [-27, 21]);

  // Torn forward break ribs
  ctx.fillStyle = '#232220';
  ctx.beginPath();
  ctx.ellipse(66, 0, 14, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8F7E3D';
  ctx.lineWidth = 1.6;
  for (const ry of [-18, -6, 6, 18]) {
    ctx.beginPath();
    ctx.moveTo(52, ry);
    ctx.lineTo(72, ry * 0.9);
    ctx.stroke();
  }
  // Vertical stabilizer fin root shadow along aft dorsal spine
  ctx.fillStyle = '#8A3A2B';
  ctx.fillRect(-72, -5, 42, 10);
  ctx.strokeStyle = '#191C20';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-72, -5, 42, 10);

  if (snowy) {
    ctx.beginPath();
    ctx.ellipse(-6, -12, 48, 12, 0.05, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.34);
  }
  ctx.restore();
  defineAftPath();
  ctx.strokeStyle = '#181B1E';
  ctx.lineWidth = 2.1;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();

  // --- SECTION 2: Center wing-box cabin section ---
  ctx.save();
  ctx.translate(-32, 2);
  ctx.rotate(0.03);
  drawShadowEllipse(ctx, 6, 10, 118, 52, 0.42);

  // Port & starboard sheared civil wing-root stubs
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.fillStyle = '#9BA2A9';
    ctx.strokeStyle = '#181B1E';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-30, side * 40);
    ctx.lineTo(42, side * 40);
    ctx.lineTo(30, side * 69);
    ctx.lineTo(-18, side * 72);
    ctx.lineTo(-24, side * 61);
    ctx.lineTo(-34, side * 56);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#8F7E3D';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(-18, side * 66);
    ctx.lineTo(26, side * 64);
    ctx.stroke();
    ctx.restore();
  }

  const defineMidPath = () => {
    ctx.beginPath();
    ctx.moveTo(-102, -39);
    ctx.lineTo(-114, -18);
    ctx.lineTo(-100, 0);
    ctx.lineTo(-112, 20);
    ctx.lineTo(-98, 40);
    ctx.lineTo(94, 42);
    ctx.lineTo(106, 22);
    ctx.lineTo(92, 0);
    ctx.lineTo(104, -22);
    ctx.lineTo(92, -41);
    ctx.closePath();
  };
  drawCivilHullBase(ctx, defineMidPath, 44, -118, 110);

  // Overwing emergency exit hatch & wing-box roof fairing
  ctx.fillStyle = 'rgba(196, 202, 209, 0.72)';
  ctx.fillRect(-38, -22, 76, 44);
  ctx.strokeStyle = 'rgba(30, 34, 38, 0.7)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-38, -22, 76, 44);

  // Exposed interior ribs at both torn cabin ends
  for (const endX of [-102, 95]) {
    ctx.fillStyle = '#22211F';
    ctx.beginPath();
    ctx.ellipse(endX, 0, 14, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8B7B3F';
    ctx.lineWidth = 1.6;
    for (const ry of [-20, -7, 7, 20]) {
      ctx.beginPath();
      ctx.moveTo(endX - 10, ry);
      ctx.lineTo(endX + 10, ry * 0.9);
      ctx.stroke();
    }
  }

  drawOvalCabinWindows(ctx, [-68, -42, -16, 10, 36, 62]);

  // Soot & fire charring on starboard mid-cabin
  const sootMid = ctx.createRadialGradient(-24, 18, 4, -24, 18, 56);
  sootMid.addColorStop(0, 'rgba(18, 15, 12, 0.84)');
  sootMid.addColorStop(0.58, 'rgba(28, 22, 17, 0.45)');
  sootMid.addColorStop(1, 'rgba(28, 22, 17, 0)');
  ctx.fillStyle = sootMid;
  ctx.fillRect(-90, -45, 130, 96);

  if (snowy) {
    ctx.beginPath();
    ctx.ellipse(2, -10, 74, 16, 0.02, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.36);
  } else if (autumnOrWinter) {
    ctx.fillStyle = 'rgba(72, 56, 34, 0.22)';
    ctx.beginPath();
    ctx.ellipse(-10, 22, 58, 9, 0.04, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  defineMidPath();
  ctx.strokeStyle = '#171A1D';
  ctx.lineWidth = 2.3;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();

  // --- SECTION 3: Forward cabin & civil cockpit nose ---
  ctx.save();
  ctx.translate(182, 10);
  ctx.rotate(-0.08);
  drawShadowEllipse(ctx, 5, 8, 98, 44, 0.4);

  const defineNosePath = () => {
    ctx.beginPath();
    ctx.moveTo(-78, -40);
    ctx.lineTo(-90, -20);
    ctx.lineTo(-76, 2);
    ctx.lineTo(-88, 22);
    ctx.lineTo(-74, 41);
    ctx.lineTo(14, 42);
    ctx.quadraticCurveTo(84, 31, 112, 0);
    ctx.quadraticCurveTo(84, -31, 14, -42);
    ctx.closePath();
  };
  drawCivilHullBase(ctx, defineNosePath, 44, -92, 114);

  // Torn aft break of nose section
  ctx.fillStyle = '#23211F';
  ctx.beginPath();
  ctx.ellipse(-78, 0, 14, 33, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8F7E3D';
  ctx.lineWidth = 1.6;
  for (const ry of [-20, -7, 7, 20]) {
    ctx.beginPath();
    ctx.moveTo(-88, ry);
    ctx.lineTo(-68, ry * 0.88);
    ctx.stroke();
  }

  // Forward passenger windows & open L1 boarding door threshold
  drawOvalCabinWindows(ctx, [-44, -18]);
  ctx.fillStyle = '#282D32';
  ctx.fillRect(-4, -42, 16, 12);
  ctx.strokeStyle = '#535B63';
  ctx.lineWidth = 1.1;
  ctx.strokeRect(-4, -42, 16, 12);

  // Civil airliner / commuter cockpit glazing
  ctx.fillStyle = '#1B242B';
  ctx.beginPath();
  ctx.moveTo(22, -26);
  ctx.quadraticCurveTo(64, -20, 76, -4);
  ctx.lineTo(76, 4);
  ctx.quadraticCurveTo(64, 20, 22, 26);
  ctx.quadraticCurveTo(34, 0, 22, -26);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#4B555F';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Window mullions & cracked glass highlight
  ctx.strokeStyle = '#8B949D';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(38, -22);
  ctx.lineTo(70, -3);
  ctx.moveTo(38, 22);
  ctx.lineTo(70, 3);
  ctx.moveTo(28, 0);
  ctx.lineTo(77, 0);
  ctx.stroke();

  // Weather radar radome nose cap
  ctx.fillStyle = '#33383E';
  ctx.beginPath();
  ctx.moveTo(86, -21);
  ctx.quadraticCurveTo(106, -12, 112, 0);
  ctx.quadraticCurveTo(106, 12, 86, 21);
  ctx.quadraticCurveTo(80, 0, 86, -21);
  ctx.closePath();
  ctx.fill();

  const sootNose = ctx.createRadialGradient(-30, -12, 5, -30, -12, 46);
  sootNose.addColorStop(0, 'rgba(18, 15, 12, 0.72)');
  sootNose.addColorStop(1, 'rgba(18, 15, 12, 0)');
  ctx.fillStyle = sootNose;
  ctx.fillRect(-85, -45, 95, 76);

  if (snowy) {
    ctx.beginPath();
    ctx.ellipse(24, -6, 42, 14, 0, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.34);
  }
  ctx.restore();
  defineNosePath();
  ctx.strokeStyle = '#171A1D';
  ctx.lineWidth = 2.3;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawWing(ctx: CanvasRenderingContext2D, snowy: boolean): void {
  drawShadowEllipse(ctx, 5, 10, 172, 34, 0.38);

  const defineWingPath = () => {
    ctx.beginPath();
    // Sheared inner wing root (-174) tapering toward civil wingtip (+170)
    ctx.moveTo(-174, -22);
    ctx.lineTo(-162, -9);
    ctx.lineTo(-172, 6);
    ctx.lineTo(-164, 22);
    ctx.lineTo(42, 24);
    ctx.lineTo(152, 14);
    ctx.quadraticCurveTo(174, 8, 172, -6);
    ctx.lineTo(148, -22);
    ctx.lineTo(-174, -22);
    ctx.closePath();
  };

  defineWingPath();
  const grad = ctx.createLinearGradient(0, -24, 0, 26);
  grad.addColorStop(0, '#CBD0D6');
  grad.addColorStop(0.35, '#AEB5BC');
  grad.addColorStop(0.85, '#828991');
  grad.addColorStop(1, '#5D636A');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  defineWingPath();
  ctx.clip();

  // Leading edge black de-ice boot strip
  ctx.fillStyle = '#25282C';
  ctx.fillRect(-176, -24, 345, 6);

  // Flap & aileron divisions + actuator fairings
  ctx.strokeStyle = 'rgba(26, 29, 32, 0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-162, 10);
  ctx.lineTo(164, 4);
  ctx.stroke();

  for (const rx of [-125, -75, -25, 25, 75, 125]) {
    ctx.beginPath();
    ctx.moveTo(rx, -24);
    ctx.lineTo(rx - 4, 26);
    ctx.stroke();
  }

  // Civil wingtip trim & registration accent
  ctx.fillStyle = 'rgba(138, 58, 43, 0.78)';
  ctx.fillRect(122, -16, 48, 30);
  ctx.fillStyle = 'rgba(138, 58, 43, 0.58)';
  ctx.fillRect(-142, -8, 64, 4);

  // Zinc-chromate exposed spar ribs along sheared root break
  ctx.strokeStyle = '#92813F';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-168, -14);
  ctx.lineTo(-148, -14);
  ctx.moveTo(-168, 0);
  ctx.lineTo(-144, 0);
  ctx.moveTo(-166, 13);
  ctx.lineTo(-150, 13);
  ctx.stroke();

  // Rivets
  ctx.fillStyle = 'rgba(240, 244, 248, 0.45)';
  drawRivetsAlongLine(ctx, -155, -14, 145, -14, 14, 0.85);
  drawRivetsAlongLine(ctx, -155, 8, 150, 3, 14, 0.85);

  // Subtle fuel soot near wing root break
  const soot = ctx.createRadialGradient(-105, 2, 4, -105, 2, 54);
  soot.addColorStop(0, 'rgba(18, 15, 12, 0.76)');
  soot.addColorStop(1, 'rgba(18, 15, 12, 0)');
  ctx.fillStyle = soot;
  ctx.fillRect(-165, -28, 120, 56);

  if (snowy) {
    ctx.beginPath();
    ctx.ellipse(20, -4, 110, 12, -0.04, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.34);
  }

  ctx.restore();

  defineWingPath();
  ctx.strokeStyle = '#181B1E';
  ctx.lineWidth = 2.1;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawJunkPiece(
  ctx: CanvasRenderingContext2D,
  seed: number,
  snowy: boolean
): void {
  const rng = mulberry32(seed);
  const variant = Math.floor(rng() * 5);
  const scale = 0.88 + rng() * 0.32;
  ctx.scale(scale, scale);

  drawShadowEllipse(ctx, 2, 3, 24, 14, 0.3);

  if (variant === 0) {
    // Torn white/silver civil cabin skin panel with burgundy livery stripe
    ctx.fillStyle = '#B8BFC6';
    ctx.strokeStyle = '#1C1F22';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-22, -10);
    ctx.lineTo(14, -13);
    ctx.lineTo(24, -2);
    ctx.lineTo(16, 12);
    ctx.lineTo(-18, 9);
    ctx.lineTo(-24, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8A3A2B';
    ctx.fillRect(-19, -3, 36, 4);
    ctx.fillStyle = 'rgba(18, 15, 12, 0.45)';
    ctx.beginPath();
    ctx.arc(8, 2, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 1) {
    // Double passenger cabin seat assembly
    ctx.strokeStyle = '#53585E';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(-16, -10, 32, 20);
    ctx.fillStyle = '#334556';
    ctx.strokeStyle = '#17191C';
    ctx.lineWidth = 1.3;
    ctx.fillRect(-14, -8, 12, 16);
    ctx.strokeRect(-14, -8, 12, 16);
    ctx.fillRect(2, -8, 12, 16);
    ctx.strokeRect(2, -8, 12, 16);
    ctx.fillStyle = '#9E906B';
    ctx.beginPath();
    ctx.ellipse(6, -1, 4, 2.5, 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 2) {
    // Civil cabin emergency exit door with oval viewport
    ctx.fillStyle = '#C0C6CC';
    ctx.strokeStyle = '#191C1F';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-18, -11, 36, 22, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8A3A2B';
    ctx.fillRect(-18, 4, 36, 4);
    ctx.fillStyle = '#1B2228';
    ctx.beginPath();
    ctx.ellipse(-4, -3, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2A2D30';
    ctx.fillRect(8, -6, 6, 4);
  } else if (variant === 3) {
    // Split turboprop/cowling fairing & coiled wiring harness
    ctx.strokeStyle = '#242220';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-16, 4);
    ctx.quadraticCurveTo(0, 14, 17, 2);
    ctx.stroke();
    ctx.fillStyle = '#AEB5BC';
    ctx.strokeStyle = '#181B1E';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 8, 20, Math.PI * 1.15, Math.PI * 1.85);
    ctx.arc(0, 8, 11, Math.PI * 1.85, Math.PI * 1.15, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Burst open hard-shell suitcase & spilled clothes fold
    ctx.fillStyle = '#4B3E36';
    ctx.strokeStyle = '#1A1614';
    ctx.lineWidth = 1.5;
    ctx.fillRect(-16, -10, 18, 20);
    ctx.strokeRect(-16, -10, 18, 20);
    ctx.fillStyle = '#5E4F45';
    ctx.fillRect(1, -9, 14, 18);
    ctx.strokeRect(1, -9, 14, 18);
    ctx.fillStyle = '#8C7E6D';
    ctx.fillRect(-11, -5, 10, 10);
  }

  if (snowy) {
    ctx.beginPath();
    ctx.ellipse(-2, -3, 10, 5, 0.2, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.34);
  }
}

export function drawLuggageItem(
  ctx: CanvasRenderingContext2D,
  type: string,
  seed: number,
  snowy: boolean,
  isOpen = false
): void {
  const rng = mulberry32(seed);

  if (type === 'mochila') {
    // Expedition field backpack (top-down)
    drawShadowEllipse(ctx, 2, 4, 18, 16, 0.34);
    const bodyColors = ['#4B563F', '#5E4B39', '#3D474A'];
    const base = bodyColors[Math.floor(rng() * bodyColors.length)];

    // Twin rolled side pouches
    ctx.fillStyle = '#363D30';
    ctx.strokeStyle = '#171916';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-16, -8, 5, 16);
    ctx.strokeRect(-16, -8, 5, 16);
    ctx.fillRect(11, -8, 5, 16);
    ctx.strokeRect(11, -8, 5, 16);

    // Main sack
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.roundRect(-12, -13, 24, 26, 6);
    ctx.fill();
    ctx.stroke();

    if (isOpen) {
      // Exposed dark pack throat & unbuckled storm flap folded back
      ctx.fillStyle = '#141512';
      ctx.beginPath();
      ctx.roundRect(-9, -6, 18, 15, 4);
      ctx.fill();
      ctx.strokeStyle = '#2B2D26';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = base;
      ctx.strokeStyle = '#171916';
      ctx.beginPath();
      ctx.roundRect(-11, -21, 22, 13, 4);
      ctx.fill();
      ctx.stroke();
    } else {
      // Top storm flap + compression straps
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      ctx.roundRect(-11, -11, 22, 14, 4);
      ctx.fill();
      ctx.strokeStyle = '#20221E';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-6, -12);
      ctx.lineTo(-6, 12);
      ctx.moveTo(6, -12);
      ctx.lineTo(6, 12);
      ctx.stroke();

      // Brass buckles + bedroll lashed at bottom
      ctx.fillStyle = '#A8915C';
      ctx.fillRect(-7.5, 2, 3, 3);
      ctx.fillRect(4.5, 2, 3, 3);
    }

    ctx.fillStyle = '#6B5C47';
    ctx.strokeStyle = '#1C1814';
    ctx.lineWidth = 1.2;
    ctx.fillRect(-10, -16, 20, 5);
    ctx.strokeRect(-10, -16, 20, 5);
  } else {
    const big = type === 'mala_grande';
    const w = big ? 48 : 35;
    const h = big ? 31 : 23;
    const hw = w / 2;
    const hh = h / 2;

    drawShadowEllipse(ctx, 3, 4, hw + 3, hh + 3, 0.34);

    const casePalettes = big
      ? ['#3A4656', '#4D3C34', '#39463E']
      : ['#5D3F34', '#4B4439', '#3D4854'];
    const shell = casePalettes[Math.floor(rng() * casePalettes.length)];

    // Side grip handle
    ctx.strokeStyle = '#1D1F22';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-7, -hh - 3, 14, 5, 2);
    ctx.stroke();

    // Case shell
    ctx.fillStyle = shell;
    ctx.strokeStyle = '#181A1D';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, w, h, 4);
    ctx.fill();
    ctx.stroke();

    if (isOpen) {
      // Open dark interior bay + hinged lid propped back
      ctx.fillStyle = '#141517';
      ctx.fillRect(-hw + 3, -hh + 3, w - 6, h - 6);
      ctx.strokeStyle = '#3B3934';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-hw + 3, -hh + 3, w - 6, h - 6);

      // Fabric liner fold inside open case
      ctx.fillStyle = '#6D6557';
      ctx.fillRect(-hw + 5, -hh + 5, w * 0.42, h - 10);

      // Propped lid shifted upward
      ctx.fillStyle = shell;
      ctx.strokeStyle = '#181A1D';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-hw + 1, -hh - h * 0.58, w - 2, h * 0.6, 3);
      ctx.fill();
      ctx.stroke();
    } else {
      // Molded ribs / leather corner straps
      ctx.strokeStyle = 'rgba(20, 22, 24, 0.45)';
      ctx.lineWidth = 1.4;
      for (const rx of [-hw * 0.42, 0, hw * 0.42]) {
        ctx.beginPath();
        ctx.moveTo(rx, -hh + 3);
        ctx.lineTo(rx, hh - 3);
        ctx.stroke();
      }

      // Center belt strap & metal latches
      ctx.fillStyle = '#2B241E';
      ctx.fillRect(-hw + 3, -2, w - 6, 4);
      ctx.fillStyle = '#B8A575';
      ctx.fillRect(-hw * 0.52, -3, 4, 6);
      ctx.fillRect(hw * 0.52 - 4, -3, 4, 6);

      // Cream baggage claim tag near corner
      ctx.fillStyle = '#C9BF9D';
      ctx.fillRect(hw - 10, -hh + 3, 6, 4);
    }
  }

  if (snowy && !isOpen) {
    ctx.beginPath();
    ctx.ellipse(-2, -2, 10, 6, 0.15, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.32);
  }
}

export function drawCaixotesItem(
  ctx: CanvasRenderingContext2D,
  snowy: boolean,
  isOpen = false
): void {
  // Primary weathered wooden supply crate + secondary angled crate
  drawShadowEllipse(ctx, 3, 5, 52, 40, 0.36);

  ctx.fillStyle = '#5E4429';
  ctx.strokeStyle = '#241A0F';
  ctx.lineWidth = 2.2;
  ctx.fillRect(-46, -34, 66, 54);
  ctx.strokeRect(-46, -34, 66, 54);

  if (isOpen) {
    // Open interior dark recess
    ctx.fillStyle = '#181410';
    ctx.fillRect(-41, -29, 56, 44);
    ctx.strokeStyle = '#3B2B1B';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-41, -29, 56, 44);

    // Propped wooden lid shifted north-west
    ctx.save();
    ctx.translate(-6, -38);
    ctx.rotate(-0.18);
    ctx.fillStyle = '#6B4F31';
    ctx.strokeStyle = '#241A0F';
    ctx.lineWidth = 1.8;
    ctx.fillRect(-30, -10, 62, 18);
    ctx.strokeRect(-30, -10, 62, 18);
    ctx.restore();
  } else {
    // Individual lid slats & diagonal brace
    ctx.strokeStyle = '#332414';
    ctx.lineWidth = 1.5;
    for (const py of [-18, -2, 12]) {
      ctx.beginPath();
      ctx.moveTo(-46, py);
      ctx.lineTo(20, py);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-44, -32);
    ctx.lineTo(18, 18);
    ctx.stroke();
  }

  // Tilted smaller crate beside it
  ctx.save();
  ctx.translate(28, 10);
  ctx.rotate(0.28);
  ctx.fillStyle = '#4F3821';
  ctx.strokeStyle = '#22180E';
  ctx.lineWidth = 2;
  ctx.fillRect(-20, -18, 40, 36);
  ctx.strokeRect(-20, -18, 40, 36);
  ctx.fillStyle = '#8F8267';
  ctx.fillRect(-12, -4, 24, 5);
  ctx.restore();

  if (snowy && !isOpen) {
    ctx.beginPath();
    ctx.ellipse(-14, -8, 26, 16, 0, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.36);
  }
}

export function drawInteractivePickupItem(
  ctx: CanvasRenderingContext2D,
  visualKind: string,
  snowy: boolean
): void {
  drawShadowEllipse(ctx, 2, 3, 14, 11, 0.34);

  if (visualKind === 'metal_canteen') {
    ctx.fillStyle = '#3F4A37';
    ctx.strokeStyle = '#171B14';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-10, -8, 20, 16);
    ctx.strokeRect(-10, -8, 20, 16);

    ctx.fillStyle = '#9BA4AD';
    ctx.strokeStyle = '#1D2126';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-8, -10, 16, 19, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#2B3036';
    ctx.fillRect(-3.5, -14, 7, 5);
  } else if (visualKind === 'water_bottle') {
    ctx.fillStyle = 'rgba(136, 168, 184, 0.72)';
    ctx.strokeStyle = '#23323B';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(-6, -12, 12, 23, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#4B748B';
    ctx.fillRect(-5, -1, 10, 10);
    ctx.fillStyle = '#E0E5E8';
    ctx.fillRect(-3, -15, 6, 4);
  } else if (visualKind === 'first_aid_pouch') {
    ctx.fillStyle = '#7E352B';
    ctx.strokeStyle = '#1E110E';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-13, -10, 26, 20, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#E5DFD3';
    ctx.fillRect(-2, -6, 4, 12);
    ctx.fillRect(-6, -2, 12, 4);
  } else if (visualKind === 'bandage_roll') {
    ctx.fillStyle = '#DDD7CA';
    ctx.strokeStyle = '#3D3930';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#A8A295';
    ctx.beginPath();
    ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#DDD7CA';
    ctx.fillRect(4, 2, 8, 4);
  } else if (visualKind === 'protein_ration' || visualKind === 'canned_beans') {
    if (visualKind === 'canned_beans') {
      ctx.fillStyle = '#8F969C';
      ctx.strokeStyle = '#22262A';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7A4632';
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#6B5C45';
      ctx.strokeStyle = '#241D14';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-11, -7, 22, 14, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#C9BFA5';
      ctx.fillRect(-7, -3, 14, 6);
    }
  } else if (visualKind === 'pocket_flashlight') {
    ctx.fillStyle = '#2B2F34';
    ctx.strokeStyle = '#121417';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(-12, -4, 19, 8, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#535961';
    ctx.fillRect(6, -5.5, 6, 11);
    ctx.strokeRect(6, -5.5, 6, 11);
    ctx.fillStyle = '#D6C69C';
    ctx.fillRect(11, -4, 1.5, 8);
  } else if (visualKind === 'waterproof_matches') {
    ctx.fillStyle = '#8B4A2D';
    ctx.strokeStyle = '#24140D';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(-9, -5, 18, 10, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#241D1A';
    ctx.fillRect(-10, -5, 4, 10);
  } else if (visualKind === 'folding_knife') {
    ctx.fillStyle = '#3B3027';
    ctx.strokeStyle = '#17120E';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-12, -3.5, 14, 7, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#AEB6BD';
    ctx.beginPath();
    ctx.moveTo(2, -2.5);
    ctx.lineTo(14, -1);
    ctx.lineTo(11, 2.5);
    ctx.lineTo(2, 2.5);
    ctx.closePath();
    ctx.fill();
  } else if (visualKind === 'field_compass') {
    ctx.strokeStyle = '#2B2620';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-10, 6);
    ctx.quadraticCurveTo(-15, 13, -6, 14);
    ctx.stroke();

    ctx.fillStyle = 'rgba(204, 214, 220, 0.72)';
    ctx.strokeStyle = '#202428';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-10, -7, 20, 14);
    ctx.strokeRect(-10, -7, 20, 14);

    ctx.fillStyle = '#1B2024';
    ctx.beginPath();
    ctx.arc(2, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#B86A54';
    ctx.fillRect(1.2, -4, 1.6, 4);
  } else if (visualKind === 'frayed_rope') {
    ctx.strokeStyle = '#8F7B58';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 7, 0.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#6E5D40';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.5, 4, 0.25, 0, Math.PI * 2);
    ctx.stroke();
  } else if (visualKind === 'thermal_blanket') {
    ctx.fillStyle = '#B7BFC4';
    ctx.strokeStyle = '#363C40';
    ctx.lineWidth = 1.3;
    ctx.fillRect(-11, -8, 22, 16);
    ctx.strokeRect(-11, -8, 22, 16);
    ctx.fillStyle = '#D6B36A';
    ctx.fillRect(-11, -8, 5, 16);
  } else if (visualKind === 'illegible_notebook' || visualKind === 'old_map') {
    ctx.fillStyle = visualKind === 'old_map' ? '#C7BEA5' : '#4C4339';
    ctx.strokeStyle = '#1E1A15';
    ctx.lineWidth = 1.3;
    ctx.fillRect(-10, -11, 20, 22);
    ctx.strokeRect(-10, -11, 20, 22);
    ctx.strokeStyle = 'rgba(72, 62, 48, 0.55)';
    ctx.beginPath();
    ctx.moveTo(-6, -5);
    ctx.lineTo(6, -5);
    ctx.moveTo(-6, 1);
    ctx.lineTo(5, 1);
    ctx.moveTo(-6, 6);
    ctx.lineTo(3, 6);
    ctx.stroke();
  } else if (visualKind === 'field_backpack') {
    ctx.fillStyle = '#4B563F';
    ctx.strokeStyle = '#171A14';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-12, -14, 24, 28, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3A4331';
    ctx.beginPath();
    ctx.roundRect(-10, -12, 20, 11, 4);
    ctx.fill();
    ctx.fillStyle = '#8E7D60';
    ctx.fillRect(-6, -1, 3, 5);
    ctx.fillRect(3, -1, 3, 5);
  } else if (
    visualKind === 'casual_jacket' ||
    visualKind === 'warm_coat' ||
    visualKind === 'cargo_pants' ||
    visualKind === 'wool_hat' ||
    visualKind === 'wool_scarf' ||
    visualKind === 'work_gloves' ||
    visualKind === 'trail_boots' ||
    visualKind === 'field_glasses'
  ) {
    const garmentColors: Record<string, string> = {
      casual_jacket: '#4F5A4B',
      warm_coat: '#3C474B',
      cargo_pants: '#585143',
      wool_hat: '#595E54',
      wool_scarf: '#6B5C4D',
      work_gloves: '#6E543B',
      trail_boots: '#4C3B2D',
      field_glasses: '#8B9AA4',
    };
    ctx.fillStyle = garmentColors[visualKind] ?? '#555A5E';
    ctx.strokeStyle = '#191B1E';
    ctx.lineWidth = 1.4;
    if (visualKind === 'field_glasses') {
      ctx.strokeRect(-10, -4, 8, 7);
      ctx.strokeRect(2, -4, 8, 7);
      ctx.beginPath();
      ctx.moveTo(-2, -1);
      ctx.lineTo(2, -1);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.roundRect(-12, -9, 24, 18, 4);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-8, -2);
      ctx.lineTo(8, -2);
      ctx.stroke();
    }
  } else {
    // Rusted utensils / generic folded kit
    ctx.fillStyle = '#73797F';
    ctx.strokeStyle = '#1E2226';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-10, -8, 20, 16, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#4A4E54';
    ctx.fillRect(-6, -4, 12, 8);
  }

  if (snowy) {
    ctx.beginPath();
    ctx.ellipse(-2, -3, 6, 3.5, 0.1, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.28);
  }
}

function drawCampElement(
  ctx: CanvasRenderingContext2D,
  type: string,
  seed: number,
  snowy: boolean
): void {
  const rng = mulberry32(seed);

  if (type === 'barraca_de_pe_rasgada') {
    const rot = (rng() - 0.5) * 0.28;
    ctx.rotate(rot);
    const w = 152;
    const h = 104;
    const hw = w / 2;
    const hh = h / 2;

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.moveTo(-hw + 8, -hh + 10);
    ctx.lineTo(hw + 12, -hh + 8);
    ctx.lineTo(hw + 10, hh + 12);
    ctx.lineTo(-hw + 6, hh + 12);
    ctx.closePath();
    ctx.fill();

    // Guy ropes & stakes anchored in forest floor
    ctx.strokeStyle = 'rgba(170, 158, 128, 0.65)';
    ctx.lineWidth = 1.2;
    const corners: Array<[number, number, number, number]> = [
      [-hw, -hh, -hw - 18, -hh - 14],
      [hw, -hh, hw + 18, -hh - 14],
      [-hw, hh, -hw - 18, hh + 14],
      [hw, hh, hw + 18, hh + 14],
    ];
    for (const [cx0, cy0, cx1, cy1] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx0, cy0);
      ctx.lineTo(cx1, cy1);
      ctx.stroke();
      ctx.fillStyle = '#3B2C1D';
      ctx.beginPath();
      ctx.arc(cx1, cy1, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Two pitched canvas roof slopes (north lighter, south shadowed)
    ctx.fillStyle = '#606647';
    ctx.beginPath();
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(hw, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(-hw, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#4B5036';
    ctx.beginPath();
    ctx.moveTo(-hw, 0);
    ctx.lineTo(hw, 0);
    ctx.lineTo(hw, hh);
    ctx.lineTo(-hw, hh);
    ctx.closePath();
    ctx.fill();

    // Canvas stitching & exterior outline
    ctx.strokeStyle = '#25281B';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(-hw, -hh, w, h);

    // Gaping tear across the southern slope exposing interior groundsheet & rolled bag
    ctx.fillStyle = '#181713';
    ctx.beginPath();
    ctx.moveTo(-18, 6);
    ctx.lineTo(42, 16);
    ctx.lineTo(14, 44);
    ctx.lineTo(-28, 34);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2A2B20';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Folded torn flap curled back
    ctx.fillStyle = '#6D7352';
    ctx.beginPath();
    ctx.moveTo(14, 44);
    ctx.lineTo(42, 16);
    ctx.lineTo(48, 36);
    ctx.closePath();
    ctx.fill();

    // Exposed faded sleeping pad inside tear
    ctx.fillStyle = '#3B4854';
    ctx.fillRect(-16, 17, 26, 13);

    // Ridge pole spine & front doorway zipper flap
    ctx.strokeStyle = '#2D3020';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-hw - 4, 0);
    ctx.lineTo(hw + 4, 0);
    ctx.stroke();

    // Open entrance vestibule at right gable
    ctx.fillStyle = '#1A1A15';
    ctx.beginPath();
    ctx.moveTo(hw, -22);
    ctx.lineTo(hw + 16, 0);
    ctx.lineTo(hw, 22);
    ctx.closePath();
    ctx.fill();

    if (snowy) {
      ctx.beginPath();
      ctx.ellipse(-18, -22, 48, 15, 0.05, 0, Math.PI * 2);
      drawSnowDustingPath(ctx, 0.42);
    }
  } else if (type === 'barraca_caida') {
    const rot = (rng() - 0.5) * 1.4;
    ctx.rotate(rot);
    drawShadowEllipse(ctx, 4, 6, 78, 52, 0.34);

    // Crumpled collapsed canvas silhouette
    ctx.fillStyle = '#4B5038';
    ctx.strokeStyle = '#23261A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-72, -18);
    ctx.quadraticCurveTo(-24, -56, 36, -34);
    ctx.quadraticCurveTo(78, -8, 66, 28);
    ctx.quadraticCurveTo(18, 54, -44, 38);
    ctx.quadraticCurveTo(-80, 18, -72, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fabric folds & mud discoloration
    ctx.strokeStyle = 'rgba(26, 28, 19, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-48, -8);
    ctx.quadraticCurveTo(-6, 12, 42, -16);
    ctx.moveTo(-26, 26);
    ctx.quadraticCurveTo(16, 2, 54, 18);
    ctx.stroke();

    ctx.fillStyle = 'rgba(54, 42, 28, 0.48)';
    ctx.beginPath();
    ctx.ellipse(12, 14, 30, 16, 0.4, 0, Math.PI * 2);
    ctx.fill();

    // Bent snapped pole poking out of torn fold
    ctx.strokeStyle = '#73777C';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-18, -12);
    ctx.lineTo(68, -44);
    ctx.stroke();

    if (snowy) {
      ctx.beginPath();
      ctx.ellipse(-10, -8, 42, 22, -0.2, 0, Math.PI * 2);
      drawSnowDustingPath(ctx, 0.36);
    }
  } else if (type === 'fogueira_antiga') {
    // Cold ash bed & blackened earth apron
    const ashGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, 44);
    ashGrad.addColorStop(0, '#5A5852');
    ashGrad.addColorStop(0.45, '#2A2824');
    ashGrad.addColorStop(0.85, 'rgba(24, 21, 18, 0.85)');
    ashGrad.addColorStop(1, 'rgba(24, 21, 18, 0)');
    ctx.fillStyle = ashGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.fill();

    // Charred unburned log ends crossing over cold ash (no flame!)
    const logAngles = [0.35, -0.95, 2.25];
    for (const a of logAngles) {
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = '#3B2B1D';
      ctx.strokeStyle = '#14110E';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-32, -4.5, 36, 9);
      ctx.strokeRect(-32, -4.5, 36, 9);
      // Blackened charcoal tip toward center
      ctx.fillStyle = '#181715';
      ctx.fillRect(-10, -4.5, 16, 9);
      ctx.fillStyle = 'rgba(130, 128, 122, 0.45)';
      ctx.fillRect(0, -2.5, 5, 5);
      ctx.restore();
    }

    // Scattered cold charcoal bits
    ctx.fillStyle = '#141311';
    for (let c = 0; c < 12; c++) {
      const ca = rng() * Math.PI * 2;
      const cr = 4 + rng() * 20;
      ctx.fillRect(Math.cos(ca) * cr, Math.sin(ca) * cr, 3, 2);
    }

    // Ring of varied soot-rimmed fieldstones
    const stoneCount = 10;
    for (let i = 0; i < stoneCount; i++) {
      const a = (i / stoneCount) * Math.PI * 2 + (rng() - 0.5) * 0.16;
      const dist = 35 + (rng() - 0.5) * 3;
      const rx = 8 + rng() * 4;
      const ry = 6 + rng() * 3.5;
      const sx = Math.cos(a) * dist;
      const sy = Math.sin(a) * dist;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(a + rng() * 0.5);
      drawShadowEllipse(ctx, 1.5, 2, rx + 1, ry + 1, 0.35);
      ctx.fillStyle = i % 2 === 0 ? '#5D5B54' : '#4C4A43';
      ctx.strokeStyle = '#1E1D1A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Soot smudge on inner face
      ctx.fillStyle = 'rgba(18, 16, 14, 0.55)';
      ctx.beginPath();
      ctx.ellipse(-rx * 0.35, 0, rx * 0.45, ry * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (type === 'pilha_lenha_podre') {
    drawShadowEllipse(ctx, 4, 5, 52, 34, 0.35);
    // Stacked rotting split logs
    for (let row = 0; row < 5; row++) {
      const y = -22 + row * 11;
      const len = 76 - Math.abs(row - 2) * 8;
      ctx.fillStyle = row % 2 === 0 ? '#4A3927' : '#3E2F20';
      ctx.strokeStyle = '#1F170F';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-len / 2 + (rng() - 0.5) * 6, y, len, 10);
      ctx.strokeRect(-len / 2, y, len, 10);
      // Moss / rot patches
      ctx.fillStyle = 'rgba(72, 92, 48, 0.42)';
      ctx.fillRect(-len * 0.25, y + 2, len * 0.32, 5);
    }
    if (snowy) {
      ctx.beginPath();
      ctx.ellipse(0, -6, 30, 14, 0, 0, Math.PI * 2);
      drawSnowDustingPath(ctx, 0.36);
    }
  } else if (type === 'caixotes') {
    drawCaixotesItem(ctx, snowy, false);
  } else if (type === 'placa_vardenia') {
    // Fallen / leaning survey sign post + painted metal/enamel plate
    ctx.rotate(-0.22);
    drawShadowEllipse(ctx, 2, 4, 48, 18, 0.3);
    // Timber post lying flat
    ctx.fillStyle = '#453423';
    ctx.strokeStyle = '#1D150D';
    ctx.lineWidth = 1.8;
    ctx.fillRect(-46, -5, 92, 10);
    ctx.strokeRect(-46, -5, 92, 10);
    // Rusted faded cream survey plate
    ctx.fillStyle = '#9D9788';
    ctx.strokeStyle = '#2C2A24';
    ctx.lineWidth = 1.6;
    ctx.fillRect(-34, -18, 68, 22);
    ctx.strokeRect(-34, -18, 68, 22);
    ctx.fillStyle = '#4A3928';
    ctx.fillRect(-24, -11, 48, 3);
    ctx.fillRect(-24, -5, 34, 3);
  } else if (type === 'latrina') {
    drawShadowEllipse(ctx, 3, 5, 34, 36, 0.34);
    ctx.fillStyle = '#4F4231';
    ctx.strokeStyle = '#211B13';
    ctx.lineWidth = 2.2;
    ctx.fillRect(-26, -30, 52, 60);
    ctx.strokeRect(-26, -30, 52, 60);
    // Plank seams
    ctx.strokeStyle = '#2C2419';
    ctx.lineWidth = 1.4;
    for (const px of [-10, 6]) {
      ctx.beginPath();
      ctx.moveTo(px, -30);
      ctx.lineTo(px, 30);
      ctx.stroke();
    }
    // Dark seat opening
    ctx.fillStyle = '#161411';
    ctx.beginPath();
    ctx.ellipse(0, 2, 11, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    drawShadowEllipse(ctx, 2, 3, 22, 22, 0.3);
    ctx.fillStyle = '#4E4638';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawFixedMapDecor(
  ctx: CanvasRenderingContext2D,
  decor: FixedMapChunkDecor,
  options: FixedDecorRenderOptions
): void {
  const { originX, originY, localOffset, textureSize, season, showLogs } = options;
  const margin = 360;
  const snowy = season === 'winter_snow';
  const autumnOrWinter = season === 'autumn' || season === 'winter' || snowy;

  const toLocalX = (x: number) => localOffset + x - originX;
  const toLocalY = (y: number) => localOffset + y - originY;
  const visible = (x: number, y: number, radius: number) =>
    x + radius + margin > 0 &&
    y + radius + margin > 0 &&
    x - radius - margin < textureSize &&
    y - radius - margin < textureSize;

  for (const bridge of decor.bridges) {
    const x = toLocalX(bridge.x);
    const y = toLocalY(bridge.y);
    const radius = bridge.lengthPx;
    if (!visible(x, y, radius)) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(bridge.angle + Math.PI / 2);
    const halfW = bridge.lengthPx / 2;
    const halfH = bridge.widthPx / 2;

    // Deep ravine drop shadow beneath log deck
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.fillRect(-halfW + 5, -halfH + 8, bridge.lengthPx, bridge.widthPx);

    // Side stringer logs
    ctx.fillStyle = '#46311D';
    ctx.strokeStyle = '#24180D';
    ctx.lineWidth = 2;
    ctx.fillRect(-halfW, -halfH - 5, bridge.lengthPx, 8);
    ctx.strokeRect(-halfW, -halfH - 5, bridge.lengthPx, 8);
    ctx.fillRect(-halfW, halfH - 3, bridge.lengthPx, 8);
    ctx.strokeRect(-halfW, halfH - 3, bridge.lengthPx, 8);

    // Deck planks with alternating tone & lashings
    const plankRng = mulberry32(hash32(Math.round(bridge.x), Math.round(bridge.y), 613));
    for (let px = -halfW; px < halfW; px += 12) {
      const pw = Math.min(11, halfW - px);
      const shade = 0.88 + plankRng() * 0.24;
      const r = Math.round(92 * shade);
      const g = Math.round(66 * shade);
      const b = Math.round(41 * shade);
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(px, -halfH, pw, bridge.widthPx);
      ctx.strokeStyle = '#2D1E10';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(px, -halfH, pw, bridge.widthPx);
    }

    // Rope lashings at bridge ends & center
    ctx.strokeStyle = '#8F7B58';
    ctx.lineWidth = 2.4;
    for (const lx of [-halfW + 10, 0, halfW - 10]) {
      ctx.beginPath();
      ctx.moveTo(lx, -halfH - 5);
      ctx.lineTo(lx, -halfH + 4);
      ctx.moveTo(lx, halfH - 4);
      ctx.lineTo(lx, halfH + 5);
      ctx.stroke();
    }

    if (snowy) {
      ctx.fillStyle = 'rgba(220, 234, 245, 0.28)';
      ctx.fillRect(-halfW + 6, -halfH + 4, bridge.lengthPx - 12, bridge.widthPx * 0.35);
    }
    ctx.restore();
  }

  if (showLogs) {
    for (const log of decor.logs) {
      const x = toLocalX(log.x);
      const y = toLocalY(log.y);
      const radius = log.lengthPx / 2 + log.radiusPx;
      if (!visible(x, y, radius)) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(log.angle);
      const halfLen = log.lengthPx / 2;
      const r = log.radiusPx;
      const logRng = mulberry32(hash32(Math.round(log.x), Math.round(log.y), 907));

      // Contact shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.ellipse(3, 5, halfLen + r, r + 2.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cylindrical log body gradient
      const logGrad = ctx.createLinearGradient(0, -r, 0, r);
      logGrad.addColorStop(0, '#5E442C');
      logGrad.addColorStop(0.45, '#4A3420');
      logGrad.addColorStop(1, '#2D1E11');
      ctx.fillStyle = logGrad;
      ctx.beginPath();
      ctx.moveTo(-halfLen, -r);
      ctx.lineTo(halfLen, -r);
      ctx.arc(halfLen, 0, r, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(-halfLen, r);
      ctx.arc(-halfLen, 0, r, Math.PI / 2, -Math.PI / 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1E140B';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Longitudinal bark fissures
      ctx.strokeStyle = 'rgba(28, 18, 9, 0.68)';
      ctx.lineWidth = 1.2;
      for (let g = 0; g < 3; g++) {
        const gy = (g - 1) * r * 0.42;
        const gx0 = -halfLen * (0.4 + logRng() * 0.4);
        const gx1 = halfLen * (0.4 + logRng() * 0.4);
        ctx.beginPath();
        ctx.moveTo(gx0, gy);
        ctx.lineTo(gx1, gy);
        ctx.stroke();
      }

      // Moss cushion on northern ridge
      ctx.fillStyle = snowy ? 'rgba(218, 232, 244, 0.48)' : 'rgba(78, 104, 52, 0.56)';
      ctx.beginPath();
      ctx.ellipse(-halfLen * 0.15, -r * 0.4, halfLen * 0.36, r * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  for (const part of decor.vehicleParts) {
    const x = toLocalX(part.x);
    const y = toLocalY(part.y);
    const radius = part.type === 'fus' ? 420 : part.type === 'wing' ? 220 : 64;
    if (!visible(x, y, radius)) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(part.angle);
    if (part.type === 'fus') {
      drawFuselage(ctx, snowy, autumnOrWinter);
    } else if (part.type === 'wing') {
      drawWing(ctx, snowy);
    } else {
      const seed = hash32(Math.round(part.x), Math.round(part.y), 419);
      drawJunkPiece(ctx, seed, snowy);
    }
    ctx.restore();
  }

  if (!options.skipInteractiveContainers) {
    for (const bag of decor.luggage) {
      const x = toLocalX(bag.x);
      const y = toLocalY(bag.y);
      if (!visible(x, y, 60)) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(bag.angle);
      const seed = hash32(Math.round(bag.x), Math.round(bag.y), 521);
      drawLuggageItem(ctx, bag.type, seed, snowy);
      ctx.restore();
    }
  }

  for (const element of decor.camp) {
    if (options.skipInteractiveContainers && element.type === 'caixotes') {
      continue;
    }
    const x = toLocalX(element.x);
    const y = toLocalY(element.y);
    if (!visible(x, y, 180)) continue;
    ctx.save();
    ctx.translate(x, y);
    const seed = hash32(Math.round(element.x), Math.round(element.y), 743);
    drawCampElement(ctx, element.type, seed, snowy);
    ctx.restore();
  }
}
