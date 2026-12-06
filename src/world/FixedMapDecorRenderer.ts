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

function drawFuselage(
  ctx: CanvasRenderingContext2D,
  snowy: boolean,
  autumnOrWinter: boolean
): void {
  // Impact skid gouge / churned ash trench beneath fuselage
  ctx.save();
  const trenchGrad = ctx.createLinearGradient(-290, 0, 290, 0);
  trenchGrad.addColorStop(0, 'rgba(14, 12, 10, 0.56)');
  trenchGrad.addColorStop(0.65, 'rgba(18, 15, 12, 0.42)');
  trenchGrad.addColorStop(1, 'rgba(18, 15, 12, 0)');
  ctx.fillStyle = trenchGrad;
  ctx.beginPath();
  ctx.ellipse(-35, 8, 295, 68, -0.02, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Ambient drop shadow
  drawShadowEllipse(ctx, 8, 11, 256, 56, 0.42);

  // Port & starboard sheared wing-root stubs protruding from center fuselage
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.fillStyle = '#5B6166';
    ctx.strokeStyle = '#181B1E';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-24, side * 42);
    ctx.lineTo(52, side * 42);
    ctx.lineTo(38, side * 72);
    ctx.lineTo(-10, side * 75);
    ctx.lineTo(-16, side * 66);
    ctx.lineTo(-26, side * 62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Zinc-chromate primer & torn spar ribs inside sheared stub edge
    ctx.strokeStyle = '#8F7E3D';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-12, side * 69);
    ctx.lineTo(34, side * 67);
    ctx.stroke();
    ctx.restore();
  }

  // Main aluminum airframe body (aft break at x=-225 .. nose cone at x=+272)
  const defineBodyPath = () => {
    ctx.beginPath();
    ctx.moveTo(-222, -39);
    // Jagged torn aft bulkhead
    ctx.lineTo(-234, -22);
    ctx.lineTo(-220, -6);
    ctx.lineTo(-236, 12);
    ctx.lineTo(-221, 34);
    ctx.lineTo(-210, 41);
    // Starboard flank forward to tapered nose
    ctx.lineTo(154, 46);
    ctx.quadraticCurveTo(234, 34, 272, 0);
    // Port flank back to aft break
    ctx.quadraticCurveTo(234, -34, 154, -46);
    ctx.lineTo(-222, -39);
    ctx.closePath();
  };

  defineBodyPath();
  const hullGrad = ctx.createLinearGradient(0, -48, 0, 48);
  hullGrad.addColorStop(0, '#4E5359');
  hullGrad.addColorStop(0.28, '#7A8087');
  hullGrad.addColorStop(0.5, '#969DA4');
  hullGrad.addColorStop(0.75, '#6C7278');
  hullGrad.addColorStop(1, '#44484D');
  ctx.fillStyle = hullGrad;
  ctx.fill();

  ctx.save();
  defineBodyPath();
  ctx.clip();

  // Olive-drab/slate fuselage trim stripe + center roof spine walkway
  ctx.fillStyle = 'rgba(54, 64, 52, 0.72)';
  ctx.fillRect(-235, -34, 415, 7);
  ctx.fillRect(-235, 27, 415, 7);

  // Darkened fuselage dorsal hatch & wing-box plate
  ctx.fillStyle = 'rgba(42, 46, 51, 0.78)';
  ctx.fillRect(-52, -24, 108, 48);
  ctx.strokeStyle = 'rgba(20, 22, 24, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(-52, -24, 108, 48);

  // Exposed internal stringers & floor ribs in torn aft bay
  ctx.fillStyle = '#242220';
  ctx.beginPath();
  ctx.ellipse(-215, 0, 28, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7F723B';
  ctx.lineWidth = 1.8;
  for (const ry of [-22, -10, 4, 18]) {
    ctx.beginPath();
    ctx.moveTo(-234, ry);
    ctx.lineTo(-194, ry * 0.85);
    ctx.stroke();
  }

  // Structural fuselage bulkhead rings / panel seams
  ctx.strokeStyle = 'rgba(24, 27, 30, 0.65)';
  ctx.lineWidth = 1.3;
  for (const sx of [-170, -118, -64, -10, 44, 98, 152, 204]) {
    ctx.beginPath();
    ctx.moveTo(sx, -48);
    ctx.lineTo(sx, 48);
    ctx.stroke();
  }
  // Longitudinal skin seam
  ctx.strokeStyle = 'rgba(24, 27, 30, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-210, -16);
  ctx.lineTo(195, -16);
  ctx.moveTo(-210, 16);
  ctx.lineTo(195, 16);
  ctx.stroke();

  // Rivet rows along major seams & dorsal crown
  ctx.fillStyle = 'rgba(218, 224, 230, 0.5)';
  for (const sx of [-167, -115, -61, 47, 101, 155]) {
    drawRivetsAlongLine(ctx, sx, -40, sx, 40, 10, 0.9);
  }
  drawRivetsAlongLine(ctx, -195, -18, 175, -18, 14, 0.85);
  drawRivetsAlongLine(ctx, -195, 18, 175, 18, 14, 0.85);

  // Cabin windows along port & starboard shoulders
  for (let wx = -152; wx <= 122; wx += 26) {
    for (const wy of [-32, 25]) {
      ctx.fillStyle = '#191E22';
      ctx.fillRect(wx, wy, 12, 7);
      ctx.strokeStyle = '#33383D';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(wx, wy, 12, 7);
    }
  }

  // Cockpit glazing & glare shield at nose (+166..+224)
  ctx.fillStyle = '#1B2228';
  ctx.beginPath();
  ctx.moveTo(168, -28);
  ctx.quadraticCurveTo(214, -22, 228, -4);
  ctx.lineTo(228, 4);
  ctx.quadraticCurveTo(214, 22, 168, 28);
  ctx.quadraticCurveTo(182, 0, 168, -28);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#39424B';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Window mullions & cracked glass glint
  ctx.strokeStyle = '#6A7178';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(186, -24);
  ctx.lineTo(222, -3);
  ctx.moveTo(186, 24);
  ctx.lineTo(222, 3);
  ctx.moveTo(174, 0);
  ctx.lineTo(229, 0);
  ctx.stroke();

  // Nose radome cone seam
  ctx.strokeStyle = '#25292E';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(240, -24);
  ctx.quadraticCurveTo(234, 0, 240, 24);
  ctx.stroke();

  // Fire & soot scorch blotches across starboard mid-hull and torn aft section
  const soot1 = ctx.createRadialGradient(-85, 14, 4, -85, 14, 72);
  soot1.addColorStop(0, 'rgba(18, 15, 12, 0.85)');
  soot1.addColorStop(0.55, 'rgba(26, 21, 16, 0.55)');
  soot1.addColorStop(1, 'rgba(26, 21, 16, 0)');
  ctx.fillStyle = soot1;
  ctx.fillRect(-165, -52, 160, 108);

  const soot2 = ctx.createRadialGradient(92, -6, 6, 92, -6, 56);
  soot2.addColorStop(0, 'rgba(16, 14, 12, 0.78)');
  soot2.addColorStop(0.65, 'rgba(30, 23, 17, 0.35)');
  soot2.addColorStop(1, 'rgba(30, 23, 17, 0)');
  ctx.fillStyle = soot2;
  ctx.fillRect(30, -52, 130, 104);

  if (snowy) {
    ctx.beginPath();
    ctx.ellipse(10, -14, 155, 22, 0.03, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.36);
    ctx.beginPath();
    ctx.ellipse(195, -6, 38, 15, 0, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.32);
  } else if (autumnOrWinter) {
    // Faint pine needle accumulation along lee flank
    ctx.fillStyle = 'rgba(72, 56, 34, 0.25)';
    ctx.beginPath();
    ctx.ellipse(-40, 24, 80, 10, 0.04, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Crisp exterior hull ink rim
  defineBodyPath();
  ctx.strokeStyle = '#15181B';
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawWing(ctx: CanvasRenderingContext2D, snowy: boolean): void {
  drawShadowEllipse(ctx, 5, 10, 172, 34, 0.38);

  const defineWingPath = () => {
    ctx.beginPath();
    // Sheared inner wing root (-174) tapering toward wingtip (+170)
    ctx.moveTo(-174, -22);
    ctx.lineTo(-162, -9);
    ctx.lineTo(-172, 6);
    ctx.lineTo(-164, 22);
    // Trailing edge with flap step
    ctx.lineTo(42, 24);
    ctx.lineTo(152, 14);
    ctx.quadraticCurveTo(174, 8, 172, -6);
    // Leading edge back to root
    ctx.lineTo(148, -22);
    ctx.lineTo(-174, -22);
    ctx.closePath();
  };

  defineWingPath();
  const grad = ctx.createLinearGradient(0, -24, 0, 26);
  grad.addColorStop(0, '#8A9096');
  grad.addColorStop(0.35, '#71777D');
  grad.addColorStop(0.85, '#545A60');
  grad.addColorStop(1, '#3D4247');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  defineWingPath();
  ctx.clip();

  // Leading edge anti-ice boot strip
  ctx.fillStyle = '#2B2F33';
  ctx.fillRect(-176, -24, 345, 7);

  // Flap & aileron panel divisions + actuator fairings
  ctx.strokeStyle = 'rgba(22, 25, 28, 0.72)';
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

  // Olive-red hazard stencil stripe near wing root
  ctx.fillStyle = 'rgba(116, 52, 42, 0.68)';
  ctx.fillRect(-142, -8, 68, 4);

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
  ctx.fillStyle = 'rgba(218, 224, 230, 0.45)';
  drawRivetsAlongLine(ctx, -155, -14, 145, -14, 14, 0.85);
  drawRivetsAlongLine(ctx, -155, 8, 150, 3, 14, 0.85);

  // Scorch marks
  const soot = ctx.createRadialGradient(-90, 2, 4, -90, 2, 64);
  soot.addColorStop(0, 'rgba(18, 15, 12, 0.8)');
  soot.addColorStop(1, 'rgba(18, 15, 12, 0)');
  ctx.fillStyle = soot;
  ctx.fillRect(-165, -28, 140, 56);

  if (snowy) {
    ctx.beginPath();
    ctx.ellipse(20, -4, 110, 12, -0.04, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.34);
  }

  ctx.restore();

  defineWingPath();
  ctx.strokeStyle = '#16191C';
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

  // Soft scorched soil halo under metal fragments
  drawShadowEllipse(ctx, 2, 3, 24, 14, 0.3);

  if (variant === 0) {
    // Twisted corrugated fuselage sheet with rivet holes & soot
    ctx.fillStyle = '#6C7176';
    ctx.strokeStyle = '#1A1C1E';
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
    ctx.strokeStyle = 'rgba(28, 30, 32, 0.65)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-16, -4);
    ctx.lineTo(18, -5);
    ctx.moveTo(-15, 3);
    ctx.lineTo(17, 4);
    ctx.stroke();
    ctx.fillStyle = 'rgba(18, 15, 12, 0.55)';
    ctx.beginPath();
    ctx.arc(8, 2, 9, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 1) {
    // Torn passenger seat cushion + bent tubular aluminum frame
    ctx.strokeStyle = '#4A4E54';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-16, -9);
    ctx.lineTo(16, -9);
    ctx.lineTo(18, 10);
    ctx.lineTo(-14, 10);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#3B4249';
    ctx.strokeStyle = '#17191C';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-13, -7, 25, 15);
    ctx.strokeRect(-13, -7, 25, 15);
    // Exposed foam rip
    ctx.fillStyle = '#9C8F6A';
    ctx.beginPath();
    ctx.ellipse(2, -1, 5, 3, 0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 2) {
    // Crushed inspection hatch / baggage door with olive stripe & latch
    ctx.fillStyle = '#60666B';
    ctx.strokeStyle = '#171A1D';
    ctx.lineWidth = 1.6;
    ctx.fillRect(-19, -12, 38, 24);
    ctx.strokeRect(-19, -12, 38, 24);
    ctx.fillStyle = '#7F7038';
    ctx.fillRect(-19, -12, 6, 24);
    ctx.fillStyle = '#25282B';
    ctx.fillRect(6, -3, 8, 6);
  } else if (variant === 3) {
    // Curved engine cowling shroud arc + charred cable loop
    ctx.strokeStyle = '#242220';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-16, 4);
    ctx.quadraticCurveTo(0, 14, 17, 2);
    ctx.stroke();
    ctx.fillStyle = '#53585D';
    ctx.strokeStyle = '#181B1E';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 8, 20, Math.PI * 1.15, Math.PI * 1.85);
    ctx.arc(0, 8, 11, Math.PI * 1.85, Math.PI * 1.15, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Sheared control tab + primer edge
    ctx.fillStyle = '#595E63';
    ctx.strokeStyle = '#181B1E';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-20, -7);
    ctx.lineTo(18, -4);
    ctx.lineTo(20, 6);
    ctx.lineTo(-14, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#8F7E3D';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-18, -6);
    ctx.lineTo(-14, 8);
    ctx.stroke();
  }

  if (snowy) {
    ctx.beginPath();
    ctx.ellipse(-2, -3, 10, 5, 0.2, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.34);
  }
}

function drawLuggageItem(
  ctx: CanvasRenderingContext2D,
  type: string,
  seed: number,
  snowy: boolean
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

  if (snowy) {
    ctx.beginPath();
    ctx.ellipse(-2, -2, 10, 6, 0.15, 0, Math.PI * 2);
    drawSnowDustingPath(ctx, 0.32);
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
    // Primary weathered wooden supply crate + secondary angled crate
    drawShadowEllipse(ctx, 3, 5, 52, 40, 0.36);

    ctx.fillStyle = '#5E4429';
    ctx.strokeStyle = '#241A0F';
    ctx.lineWidth = 2.2;
    ctx.fillRect(-46, -34, 66, 54);
    ctx.strokeRect(-46, -34, 66, 54);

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

    if (snowy) {
      ctx.beginPath();
      ctx.ellipse(-14, -8, 26, 16, 0, 0, Math.PI * 2);
      drawSnowDustingPath(ctx, 0.36);
    }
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
    const radius = part.type === 'fus' ? 320 : part.type === 'wing' ? 220 : 64;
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

  for (const element of decor.camp) {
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
