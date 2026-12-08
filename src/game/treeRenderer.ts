import {
  type ShrubSpeciesId,
  TreeSeasonId,
  TreeSnowCover,
  TreeVariantId,
} from './dataValidator';

export interface TreeVariantPalette {
  deepShadow: string;
  shadow: string;
  mid: string;
  light: string;
  tipHighlight: string;
  ink: string;
  needleDensity: number;
  jaggedness: number;
}

export interface BareBranchPalette {
  lowerBark: string;
  upperBark: string;
  highlightBark: string;
  hubDark: string;
  hubLight: string;
  ink: string;
  density: number;
}

export interface RenderTreeCanopyOptions {
  season?: TreeSeasonId;
  winterBare?: boolean;
  trunkRadius?: number;
  snowCover?: TreeSnowCover;
  species?: ShrubSpeciesId;
}

export function sampleTreeSnowCover(u: number): TreeSnowCover {
  const clamped = u <= 0 ? 0 : u >= 1 ? 0.999999 : u;
  if (clamped < 0.24) return 'partial';
  if (clamped < 0.5) return 'heavy';
  if (clamped < 0.78) return 'almost_full';
  return 'full';
}

export function resolveTreeSnowCover(
  seed: number,
  explicit?: TreeSnowCover
): TreeSnowCover {
  if (explicit) return explicit;
  const mixed =
    ((Math.imul(Math.floor(seed) || 1, 2654435761) >>> 0) % 10000) / 10000;
  return sampleTreeSnowCover(mixed);
}

export const TREE_VARIANT_PALETTES: Record<TreeVariantId, TreeVariantPalette> = {
  forest_pine: {
    deepShadow: '#0F1B12',
    shadow: '#1B2E1E',
    mid: '#2A432B',
    light: '#3B5939',
    tipHighlight: '#50704A',
    ink: '#0A0F0B',
    needleDensity: 1.0,
    jaggedness: 0.96,
  },
  olive_pine: {
    deepShadow: '#131C10',
    shadow: '#222F18',
    mid: '#354624',
    light: '#4A5F32',
    tipHighlight: '#627842',
    ink: '#0C1009',
    needleDensity: 1.04,
    jaggedness: 1.0,
  },
  spruce_teal: {
    deepShadow: '#0C1A19',
    shadow: '#162C29',
    mid: '#23423D',
    light: '#335950',
    tipHighlight: '#477265',
    ink: '#09100F',
    needleDensity: 0.96,
    jaggedness: 0.98,
  },
  sage_conifer: {
    deepShadow: '#101C16',
    shadow: '#1D3025',
    mid: '#2E4838',
    light: '#41614B',
    tipHighlight: '#587A60',
    ink: '#0A100C',
    needleDensity: 1.0,
    jaggedness: 0.92,
  },
  emerald_pine: {
    deepShadow: '#0D1915',
    shadow: '#172A23',
    mid: '#253F35',
    light: '#375748',
    tipHighlight: '#4C705D',
    ink: '#090F0C',
    needleDensity: 0.98,
    jaggedness: 1.02,
  },
};

export const SEASONAL_TREE_PALETTES: Record<
  TreeSeasonId,
  Record<TreeVariantId, TreeVariantPalette>
> = {
  spring: {
    forest_pine: {
      deepShadow: '#0F1B12',
      shadow: '#1C301F',
      mid: '#2E4A2F',
      light: '#446840',
      tipHighlight: '#618854',
      ink: '#0A0F0B',
      needleDensity: 1.0,
      jaggedness: 0.96,
    },
    olive_pine: {
      deepShadow: '#141D10',
      shadow: '#233219',
      mid: '#384D26',
      light: '#516B37',
      tipHighlight: '#6E8949',
      ink: '#0C1009',
      needleDensity: 1.04,
      jaggedness: 1.0,
    },
    spruce_teal: {
      deepShadow: '#0C1B19',
      shadow: '#162F2B',
      mid: '#254841',
      light: '#39665B',
      tipHighlight: '#538677',
      ink: '#09100F',
      needleDensity: 0.98,
      jaggedness: 0.98,
    },
    sage_conifer: {
      deepShadow: '#111D16',
      shadow: '#1E3326',
      mid: '#314E3C',
      light: '#496D54',
      tipHighlight: '#678C6E',
      ink: '#0A100C',
      needleDensity: 1.0,
      jaggedness: 0.92,
    },
    emerald_pine: {
      deepShadow: '#0D1A15',
      shadow: '#172D25',
      mid: '#274539',
      light: '#3C6251',
      tipHighlight: '#57806A',
      ink: '#090F0C',
      needleDensity: 1.0,
      jaggedness: 1.02,
    },
  },
  summer: TREE_VARIANT_PALETTES,
  autumn: {
    forest_pine: {
      deepShadow: '#171810',
      shadow: '#28291A',
      mid: '#3D3E25',
      light: '#555433',
      tipHighlight: '#6F6A43',
      ink: '#0B0B08',
      needleDensity: 0.98,
      jaggedness: 0.98,
    },
    olive_pine: {
      deepShadow: '#19170E',
      shadow: '#2D2717',
      mid: '#453A21',
      light: '#60502D',
      tipHighlight: '#7B673D',
      ink: '#0C0A07',
      needleDensity: 1.02,
      jaggedness: 1.0,
    },
    spruce_teal: {
      deepShadow: '#121815',
      shadow: '#212B25',
      mid: '#334036',
      light: '#475749',
      tipHighlight: '#5F705E',
      ink: '#090C0A',
      needleDensity: 0.96,
      jaggedness: 1.0,
    },
    sage_conifer: {
      deepShadow: '#1A1811',
      shadow: '#302B1E',
      mid: '#4A412C',
      light: '#665A3C',
      tipHighlight: '#81734E',
      ink: '#0C0A07',
      needleDensity: 1.0,
      jaggedness: 0.95,
    },
    emerald_pine: {
      deepShadow: '#141812',
      shadow: '#242A1E',
      mid: '#37402C',
      light: '#4C583C',
      tipHighlight: '#64724E',
      ink: '#0A0B08',
      needleDensity: 0.98,
      jaggedness: 1.02,
    },
  },
  winter: {
    forest_pine: {
      deepShadow: '#111412',
      shadow: '#1F2521',
      mid: '#2F3832',
      light: '#424E45',
      tipHighlight: '#58665B',
      ink: '#080A09',
      needleDensity: 0.9,
      jaggedness: 1.04,
    },
    olive_pine: {
      deepShadow: '#151611',
      shadow: '#26271D',
      mid: '#393A2B',
      light: '#4F503C',
      tipHighlight: '#666750',
      ink: '#0A0A08',
      needleDensity: 0.94,
      jaggedness: 1.06,
    },
    spruce_teal: {
      deepShadow: '#0F1515',
      shadow: '#1C2626',
      mid: '#2B3A39',
      light: '#3E514F',
      tipHighlight: '#546A67',
      ink: '#080B0B',
      needleDensity: 0.88,
      jaggedness: 1.04,
    },
    sage_conifer: {
      deepShadow: '#141614',
      shadow: '#242823',
      mid: '#363C34',
      light: '#4B5348',
      tipHighlight: '#626C5E',
      ink: '#0A0B09',
      needleDensity: 0.92,
      jaggedness: 1.0,
    },
    emerald_pine: {
      deepShadow: '#111613',
      shadow: '#1F2822',
      mid: '#303C34',
      light: '#435348',
      tipHighlight: '#596B5E',
      ink: '#090B09',
      needleDensity: 0.9,
      jaggedness: 1.06,
    },
  },
  winter_snow: {
    forest_pine: {
      deepShadow: '#0E1416',
      shadow: '#1B2528',
      mid: '#2B393C',
      light: '#3F5053',
      tipHighlight: '#596D70',
      ink: '#080B0C',
      needleDensity: 0.92,
      jaggedness: 1.02,
    },
    olive_pine: {
      deepShadow: '#121613',
      shadow: '#212822',
      mid: '#333C33',
      light: '#495448',
      tipHighlight: '#637062',
      ink: '#090C0A',
      needleDensity: 0.94,
      jaggedness: 1.04,
    },
    spruce_teal: {
      deepShadow: '#0D1517',
      shadow: '#19282B',
      mid: '#283E42',
      light: '#3C575B',
      tipHighlight: '#567579',
      ink: '#070B0C',
      needleDensity: 0.9,
      jaggedness: 1.04,
    },
    sage_conifer: {
      deepShadow: '#101615',
      shadow: '#1F2927',
      mid: '#313F3C',
      light: '#475955',
      tipHighlight: '#627671',
      ink: '#080B0A',
      needleDensity: 0.92,
      jaggedness: 1.0,
    },
    emerald_pine: {
      deepShadow: '#0E1514',
      shadow: '#1B2725',
      mid: '#2B3C38',
      light: '#3F5550',
      tipHighlight: '#59716B',
      ink: '#080B0A',
      needleDensity: 0.92,
      jaggedness: 1.06,
    },
  },
};

export const BARE_WINTER_PALETTES: Record<TreeVariantId, BareBranchPalette> = {
  forest_pine: {
    lowerBark: '#31261D',
    upperBark: '#4A3A2D',
    highlightBark: '#64503E',
    hubDark: '#261D16',
    hubLight: '#5C4A3B',
    ink: '#090706',
    density: 1.0,
  },
  olive_pine: {
    lowerBark: '#35281C',
    upperBark: '#523D2B',
    highlightBark: '#72563C',
    hubDark: '#2A1F15',
    hubLight: '#634A34',
    ink: '#0A0806',
    density: 1.08,
  },
  spruce_teal: {
    lowerBark: '#2E2924',
    upperBark: '#474038',
    highlightBark: '#61584D',
    hubDark: '#231F1B',
    hubLight: '#574E44',
    ink: '#080707',
    density: 0.95,
  },
  sage_conifer: {
    lowerBark: '#362E25',
    upperBark: '#524638',
    highlightBark: '#6E5F4D',
    hubDark: '#29231C',
    hubLight: '#625445',
    ink: '#090807',
    density: 1.04,
  },
  emerald_pine: {
    lowerBark: '#2C251F',
    upperBark: '#44382F',
    highlightBark: '#5D4E41',
    hubDark: '#211B16',
    hubLight: '#54463B',
    ink: '#080706',
    density: 0.98,
  },
};

function mulberry32(seed: number): () => number {
  let state = (Math.floor(seed) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Renders a soft radial shadow directly on the ground underneath a pine canopy or bare crown.
 * Expects ctx centered at (0, 0).
 */
export function renderTreeGroundShadow(
  ctx: CanvasRenderingContext2D,
  canopyRadius: number,
  isBare = false
): void {
  const outer = canopyRadius * (isBare ? 1.08 : 1.18);
  const grad = ctx.createRadialGradient(0, 0, canopyRadius * 0.14, 0, 0, outer);
  if (isBare) {
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.38)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
    grad.addColorStop(0.84, 'rgba(0, 0, 0, 0.08)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  } else {
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
    grad.addColorStop(0.58, 'rgba(0, 0, 0, 0.34)');
    grad.addColorStop(0.84, 'rgba(0, 0, 0, 0.12)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  }

  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, outer, outer * 0.96, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Renders a round top-down wooden trunk with root buttresses, ridged dark bark,
 * and subtle wood ring / grain detail proportional to trunkRadius.
 * Expects ctx centered at (0, 0).
 */
export function renderWoodTrunk(
  ctx: CanvasRenderingContext2D,
  trunkRadius: number,
  seed: number
): void {
  const rng = mulberry32(seed * 31 + 17);
  ctx.save();

  // 1. Subtle ground contact occlusion under the base
  const contactGrad = ctx.createRadialGradient(
    0,
    0,
    trunkRadius * 0.55,
    0,
    0,
    trunkRadius * 1.48
  );
  contactGrad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  contactGrad.addColorStop(0.68, 'rgba(0, 0, 0, 0.24)');
  contactGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = contactGrad;
  ctx.beginPath();
  ctx.arc(0, 0, trunkRadius * 1.48, 0, Math.PI * 2);
  ctx.fill();

  // 2. Modest organic root flares hugging the trunk base
  const rootCount = trunkRadius >= 22 ? 6 : 5;
  const rootOffsets: Array<{ angle: number; reach: number; width: number }> = [];
  for (let i = 0; i < rootCount; i++) {
    const baseAngle = (i / rootCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    rootOffsets.push({
      angle: baseAngle,
      reach: trunkRadius * (1.1 + rng() * 0.16),
      width: 0.22 + rng() * 0.12,
    });
  }

  ctx.fillStyle = '#332116';
  ctx.strokeStyle = '#0B0907';
  ctx.lineWidth = Math.max(1.2, trunkRadius * 0.08);
  ctx.lineJoin = 'round';
  for (const root of rootOffsets) {
    const a1 = root.angle - root.width;
    const a2 = root.angle + root.width;
    const tipX = Math.cos(root.angle) * root.reach;
    const tipY = Math.sin(root.angle) * root.reach;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a1) * trunkRadius * 0.72, Math.sin(a1) * trunkRadius * 0.72);
    ctx.quadraticCurveTo(
      Math.cos(root.angle - root.width * 0.45) * (root.reach * 0.94),
      Math.sin(root.angle - root.width * 0.45) * (root.reach * 0.94),
      tipX,
      tipY
    );
    ctx.quadraticCurveTo(
      Math.cos(root.angle + root.width * 0.45) * (root.reach * 0.94),
      Math.sin(root.angle + root.width * 0.45) * (root.reach * 0.94),
      Math.cos(a2) * trunkRadius * 0.72,
      Math.sin(a2) * trunkRadius * 0.72
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 3. Outer ridged bark circle (strictly matching trunkRadius collision circle)
  const barkSegments = Math.max(18, Math.round(trunkRadius * 1.1));
  const barkPoints: Array<{ x: number; y: number; angle: number; r: number }> = [];
  for (let i = 0; i < barkSegments; i++) {
    const angle = (i / barkSegments) * Math.PI * 2;
    const wobble = 1 + (rng() - 0.5) * 0.09;
    const r = trunkRadius * wobble;
    barkPoints.push({
      x: Math.cos(angle) * r,
      y: Math.sin(angle) * r,
      angle,
      r,
    });
  }

  const barkGrad = ctx.createRadialGradient(
    -trunkRadius * 0.25,
    -trunkRadius * 0.25,
    trunkRadius * 0.12,
    0,
    0,
    trunkRadius * 1.06
  );
  barkGrad.addColorStop(0, '#5E402B');
  barkGrad.addColorStop(0.68, '#462E1E');
  barkGrad.addColorStop(1, '#291A10');

  ctx.beginPath();
  for (let i = 0; i < barkPoints.length; i++) {
    const curr = barkPoints[i];
    const next = barkPoints[(i + 1) % barkPoints.length];
    const midX = (curr.x + next.x) * 0.5;
    const midY = (curr.y + next.y) * 0.5;
    if (i === 0) {
      const prev = barkPoints[barkPoints.length - 1];
      ctx.moveTo((prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
    }
    ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
  }
  ctx.closePath();
  ctx.fillStyle = barkGrad;
  ctx.fill();

  ctx.lineWidth = Math.max(1.5, trunkRadius * 0.095);
  ctx.strokeStyle = '#0B0907';
  ctx.stroke();

  // 4. Radial bark fissures along the collar
  const fissureCount = Math.max(8, Math.round(trunkRadius * 0.55));
  ctx.strokeStyle = 'rgba(13, 9, 6, 0.72)';
  ctx.lineWidth = Math.max(0.9, trunkRadius * 0.05);
  ctx.lineCap = 'round';
  for (let i = 0; i < fissureCount; i++) {
    const angle = (i / fissureCount) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const rStart = trunkRadius * (0.64 + rng() * 0.1);
    const rEnd = trunkRadius * (0.94 + rng() * 0.04);
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * rStart, Math.sin(angle) * rStart);
    ctx.lineTo(
      Math.cos(angle + (rng() - 0.5) * 0.08) * rEnd,
      Math.sin(angle + (rng() - 0.5) * 0.08) * rEnd
    );
    ctx.stroke();
  }

  // 5. Inner round wood heart / crown core so wood grain is immediately legible
  const innerRadius = trunkRadius * 0.68;
  const heartGrad = ctx.createRadialGradient(
    -innerRadius * 0.26,
    -innerRadius * 0.26,
    innerRadius * 0.08,
    0,
    0,
    innerRadius
  );
  heartGrad.addColorStop(0, '#8A6345');
  heartGrad.addColorStop(0.55, '#6F4D34');
  heartGrad.addColorStop(1, '#4E3422');

  ctx.beginPath();
  ctx.arc(0, 0, innerRadius, 0, Math.PI * 2);
  ctx.fillStyle = heartGrad;
  ctx.fill();

  ctx.lineWidth = Math.max(0.85, trunkRadius * 0.045);
  ctx.strokeStyle = 'rgba(20, 12, 8, 0.72)';
  ctx.stroke();

  // Concentric wood growth rings
  const ringRadii = [0.46, 0.28, 0.13];
  ctx.strokeStyle = 'rgba(34, 21, 13, 0.42)';
  ctx.lineWidth = Math.max(0.6, trunkRadius * 0.032);
  for (const mult of ringRadii) {
    ctx.beginPath();
    ctx.arc(
      (rng() - 0.5) * trunkRadius * 0.05,
      (rng() - 0.5) * trunkRadius * 0.05,
      trunkRadius * mult,
      0,
      Math.PI * 2
    );
    ctx.stroke();
  }

  // Fine radial heartwood checks
  const checkCount = trunkRadius >= 20 ? 3 : 2;
  ctx.strokeStyle = 'rgba(18, 11, 7, 0.56)';
  ctx.lineWidth = Math.max(0.7, trunkRadius * 0.036);
  for (let c = 0; c < checkCount; c++) {
    const a = rng() * Math.PI * 2;
    const len = innerRadius * (0.45 + rng() * 0.42);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.stroke();
  }

  ctx.restore();
}

interface BranchSegment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  width: number;
  depth: number;
}

function collectCrookedBranchSegments(
  startX: number,
  startY: number,
  angle: number,
  length: number,
  startWidth: number,
  depth: number,
  maxDepth: number,
  rng: () => number,
  out: BranchSegment[]
): void {
  const stepCount = depth === 0 ? 4 : depth === 1 ? 3 : 2;
  let cx = startX;
  let cy = startY;
  let curAngle = angle;
  const segLen = length / stepCount;

  for (let s = 0; s < stepCount; s++) {
    curAngle += (rng() - 0.5) * (depth === 0 ? 0.34 : 0.46);
    const nx = cx + Math.cos(curAngle) * segLen;
    const ny = cy + Math.sin(curAngle) * segLen;
    const t = (s + 0.5) / stepCount;
    const segWidth = Math.max(0.95, startWidth * (1 - t * 0.38));

    out.push({
      x0: cx,
      y0: cy,
      x1: nx,
      y1: ny,
      width: segWidth,
      depth,
    });

    // Occasional early lateral spur twig along major limbs
    if (depth < maxDepth && s > 0 && s < stepCount - 1 && rng() < 0.55) {
      const sideSign = rng() < 0.5 ? -1 : 1;
      collectCrookedBranchSegments(
        nx,
        ny,
        curAngle + sideSign * (0.42 + rng() * 0.35),
        length * (0.42 + rng() * 0.2),
        Math.max(1.0, segWidth * 0.62),
        depth + 1,
        maxDepth,
        rng,
        out
      );
    }

    cx = nx;
    cy = ny;
  }

  // Bifurcate into forked limbs at tip
  if (depth < maxDepth) {
    const forkCount = depth === 0 ? 2 : rng() < 0.72 ? 2 : 1;
    const baseSpread = depth === 0 ? 0.38 : 0.44;
    for (let f = 0; f < forkCount; f++) {
      const sign = forkCount === 1 ? (rng() < 0.5 ? -1 : 1) : f === 0 ? -1 : 1;
      const childAngle = curAngle + sign * (baseSpread * (0.72 + rng() * 0.52));
      const childLen = length * (0.56 + rng() * 0.2);
      const childWidth = Math.max(1.0, startWidth * 0.56);
      collectCrookedBranchSegments(
        cx,
        cy,
        childAngle,
        childLen,
        childWidth,
        depth + 1,
        maxDepth,
        rng,
        out
      );
    }
  }
}

function strokeBranchSegments(
  ctx: CanvasRenderingContext2D,
  segments: BranchSegment[],
  inkColor: string,
  barkColor: string,
  highlightColor: string | null,
  inkPad: number
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Pass 1: Continuous dark hand-inked contours so Y-forks merge cleanly
  ctx.strokeStyle = inkColor;
  for (const seg of segments) {
    ctx.lineWidth = seg.width + inkPad * 2;
    ctx.beginPath();
    ctx.moveTo(seg.x0, seg.y0);
    ctx.lineTo(seg.x1, seg.y1);
    ctx.stroke();
  }

  // Pass 2: Weathered wood fill inside contour
  ctx.strokeStyle = barkColor;
  for (const seg of segments) {
    ctx.lineWidth = seg.width;
    ctx.beginPath();
    ctx.moveTo(seg.x0, seg.y0);
    ctx.lineTo(seg.x1, seg.y1);
    ctx.stroke();
  }

  // Pass 3: Subtle weathered bark highlight ridge along main & mid boughs
  if (highlightColor) {
    ctx.strokeStyle = hexToRgba(highlightColor, 0.56);
    for (const seg of segments) {
      if (seg.width < 1.5) continue;
      ctx.lineWidth = Math.max(0.65, seg.width * 0.34);
      ctx.beginPath();
      ctx.moveTo(seg.x0 - 0.35, seg.y0 - 0.35);
      ctx.lineTo(seg.x1 - 0.35, seg.y1 - 0.35);
      ctx.stroke();
    }
  }
}

/**
 * Renders exposed crooked dead wooden twigs poking between autumn/winter frond tiers,
 * nestled inside and flush with the outer foliage contour.
 */
function renderProtrudingDeadBranches(
  ctx: CanvasRenderingContext2D,
  canopyRadius: number,
  angles: number[],
  startRatio: number,
  reachRatio: number,
  rng: () => number
): void {
  const segments: BranchSegment[] = [];
  const baseWidth = Math.max(1.7, canopyRadius * 0.044);

  for (const angle of angles) {
    const sx = Math.cos(angle) * (canopyRadius * startRatio);
    const sy = Math.sin(angle) * (canopyRadius * startRatio);
    const len = canopyRadius * (reachRatio * (0.82 + rng() * 0.24));
    collectCrookedBranchSegments(
      sx,
      sy,
      angle + (rng() - 0.5) * 0.16,
      len,
      baseWidth,
      1,
      2,
      rng,
      segments
    );
  }

  strokeBranchSegments(
    ctx,
    segments,
    '#0A0807',
    '#4B3A2C',
    '#6B5440',
    Math.max(0.75, canopyRadius * 0.011)
  );
}

/**
 * Paints asymmetric, broken snow accumulation clinging along upper-facing ridges and forks
 * of bare winter limbs while keeping gnarled bark, knots, and outer twigs clearly exposed.
 */
function renderBareBranchSnow(
  ctx: CanvasRenderingContext2D,
  segments: BranchSegment[],
  hubR: number,
  rng: () => number,
  snowCover: TreeSnowCover = 'partial'
): void {
  const snowPatches: Array<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    width: number;
  }> = [];

  const maxDepth = snowCover === 'partial' ? 1 : 2;
  const baseKeep0 =
    snowCover === 'full'
      ? 0.94
      : snowCover === 'almost_full'
        ? 0.86
        : snowCover === 'heavy'
          ? 0.72
          : 0.54;
  const baseKeep1 =
    snowCover === 'full'
      ? 0.88
      : snowCover === 'almost_full'
        ? 0.76
        : snowCover === 'heavy'
          ? 0.58
          : 0.36;
  const widthScale =
    snowCover === 'full'
      ? 0.94
      : snowCover === 'almost_full'
        ? 0.82
        : snowCover === 'heavy'
          ? 0.66
          : 0.44;

  for (const seg of segments) {
    if (seg.depth > maxDepth || seg.width < (snowCover === 'partial' ? 1.25 : 0.95)) {
      continue;
    }

    // Windward bias (slight preference for upper/left facing boughs) + coverage scaling
    const midY = (seg.y0 + seg.y1) * 0.5;
    const midX = (seg.x0 + seg.x1) * 0.5;
    const windBias = (midY < 0 ? 0.1 : -0.05) + (midX < 0 ? 0.05 : -0.03);
    const baseChance = seg.depth === 0 ? baseKeep0 : seg.depth === 1 ? baseKeep1 : baseKeep1 * 0.82;
    const keepChance = Math.min(0.98, baseChance + windBias);
    if (rng() > keepChance) continue;

    // Longer cohesive snow ridges on heavy/almost_full/full branches
    const fullLength = snowCover === 'full' || snowCover === 'almost_full';
    const t0 = fullLength
      ? rng() * 0.12
      : seg.depth === 0
        ? 0.14 + rng() * 0.24
        : 0.05 + rng() * 0.22;
    const t1 = fullLength
      ? Math.min(0.98, t0 + 0.68 + rng() * 0.28)
      : Math.min(0.95, t0 + 0.42 + rng() * 0.38);
    if (t1 - t0 < 0.2) continue;

    const dx = seg.x1 - seg.x0;
    const dy = seg.y1 - seg.y0;
    snowPatches.push({
      x0: seg.x0 + dx * t0,
      y0: seg.y0 + dy * t0,
      x1: seg.x0 + dx * t1,
      y1: seg.y0 + dy * t1,
      width: Math.max(1.05, seg.width * (widthScale + rng() * 0.2)),
    });
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Pass 1: Subtle dark contact rim separating snow ridge from weathered bark
  ctx.strokeStyle = 'rgba(10, 14, 18, 0.6)';
  for (const patch of snowPatches) {
    ctx.lineWidth = patch.width + 1.25;
    ctx.beginPath();
    ctx.moveTo(patch.x0 - 0.35, patch.y0 - 0.75);
    ctx.lineTo(patch.x1 - 0.35, patch.y1 - 0.75);
    ctx.stroke();
  }

  // Pass 2: Cool shadowed snow base
  ctx.strokeStyle = '#8FA7BC';
  for (const patch of snowPatches) {
    ctx.lineWidth = patch.width + 0.25;
    ctx.beginPath();
    ctx.moveTo(patch.x0 - 0.35, patch.y0 - 0.7);
    ctx.lineTo(patch.x1 - 0.35, patch.y1 - 0.7);
    ctx.stroke();
  }

  // Pass 3: Muted winter snow crest resting along upper limb rim
  ctx.strokeStyle = '#E6EFF7';
  for (const patch of snowPatches) {
    ctx.lineWidth = Math.max(0.8, patch.width * 0.72);
    ctx.beginPath();
    ctx.moveTo(patch.x0 - 0.45, patch.y0 - 1.05);
    ctx.lineTo(patch.x1 - 0.45, patch.y1 - 1.05);
    ctx.stroke();
  }

  // Central snow cap over the trunk crown junction on heavy/almost_full/full bare trees
  if (snowCover !== 'partial') {
    const capR = hubR * (snowCover === 'full' ? 1.15 : snowCover === 'almost_full' ? 0.95 : 0.72);
    const hubGrad = ctx.createRadialGradient(-capR * 0.2, -capR * 0.2, 0, 0, 0, capR);
    hubGrad.addColorStop(0, '#EDF4FA');
    hubGrad.addColorStop(0.65, '#C4D6E5');
    hubGrad.addColorStop(1, '#849CB2');
    ctx.fillStyle = hubGrad;
    ctx.strokeStyle = 'rgba(10, 15, 20, 0.68)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(-0.4, -0.8, capR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Renders a completely leafless gnarled winter tree crown matching the bare reference:
 * two overlapping tiers of forked crooked limbs radiating seamlessly from a central trunk junction,
 * with optional snow drifts clinging along upper branch ridges.
 */
export function renderBareBranchCrown(
  ctx: CanvasRenderingContext2D,
  canopyRadius: number,
  variant: TreeVariantId,
  seed: number,
  trunkRadius?: number,
  snowy = false,
  snowCover: TreeSnowCover = 'partial'
): void {
  const palette = BARE_WINTER_PALETTES[variant];
  const rng = mulberry32(seed * 131 + 29);
  const inkPad = Math.max(0.85, Math.min(1.45, canopyRadius * 0.016));
  const hubR = Math.max(
    trunkRadius ? trunkRadius * 0.44 : canopyRadius * 0.11,
    canopyRadius * 0.095
  );

  ctx.save();

  // Base bark core underneath everything so branches fuse organically into the trunk crown
  const baseHubGrad = ctx.createRadialGradient(-hubR * 0.2, -hubR * 0.2, 0, 0, 0, hubR * 1.15);
  baseHubGrad.addColorStop(0, palette.upperBark);
  baseHubGrad.addColorStop(0.7, palette.lowerBark);
  baseHubGrad.addColorStop(1, palette.hubDark);
  ctx.fillStyle = baseHubGrad;
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = Math.max(1.1, inkPad);
  ctx.beginPath();
  ctx.arc(0, 0, hubR * 0.88, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Lower tier boughs (dense spreading lower limbs, darker shadowed bark)
  const lowerLimbCount = Math.round((canopyRadius >= 65 ? 13 : 10) * palette.density);
  const lowerSegments: BranchSegment[] = [];
  const lowerStep = (Math.PI * 2) / lowerLimbCount;
  const lowerOffset = rng() * lowerStep;

  for (let i = 0; i < lowerLimbCount; i++) {
    const a = lowerOffset + i * lowerStep + (rng() - 0.5) * lowerStep * 0.34;
    const len = canopyRadius * (0.47 + rng() * 0.13);
    const w = Math.max(2.3, hubR * (0.44 + rng() * 0.14));
    collectCrookedBranchSegments(
      Math.cos(a) * hubR * 0.26,
      Math.sin(a) * hubR * 0.26,
      a,
      len,
      w,
      0,
      2,
      rng,
      lowerSegments
    );
  }

  strokeBranchSegments(ctx, lowerSegments, palette.ink, palette.lowerBark, null, inkPad);

  // Soft ambient occlusion in the deep center between lower and upper branch tiers
  const innerAo = ctx.createRadialGradient(0, 0, hubR * 0.35, 0, 0, canopyRadius * 0.55);
  innerAo.addColorStop(0, 'rgba(6, 5, 4, 0.58)');
  innerAo.addColorStop(0.55, 'rgba(6, 5, 4, 0.24)');
  innerAo.addColorStop(1, 'rgba(6, 5, 4, 0)');
  ctx.fillStyle = innerAo;
  ctx.beginPath();
  ctx.arc(0, 0, canopyRadius * 0.55, 0, Math.PI * 2);
  ctx.fill();

  // Upper tier boughs (knotted upper limbs radiating seamlessly out of the center spire)
  const upperLimbCount = Math.round((canopyRadius >= 65 ? 10 : 8) * palette.density);
  const upperSegments: BranchSegment[] = [];
  const upperStep = (Math.PI * 2) / upperLimbCount;
  const upperOffset = lowerOffset + upperStep * 0.45;

  for (let i = 0; i < upperLimbCount; i++) {
    const a = upperOffset + i * upperStep + (rng() - 0.5) * upperStep * 0.32;
    const len = canopyRadius * (0.4 + rng() * 0.12);
    const w = Math.max(2.1, hubR * (0.4 + rng() * 0.14));
    collectCrookedBranchSegments(
      0,
      0,
      a,
      len,
      w,
      0,
      2,
      rng,
      upperSegments
    );
  }

  // Short upright crown leader twigs near center so the apex looks gnarled rather than capped
  const crownSpurCount = canopyRadius >= 65 ? 5 : 4;
  for (let c = 0; c < crownSpurCount; c++) {
    const a = (c / crownSpurCount) * Math.PI * 2 + rng() * 0.6;
    collectCrookedBranchSegments(
      0,
      0,
      a,
      canopyRadius * (0.19 + rng() * 0.08),
      Math.max(1.8, hubR * 0.32),
      1,
      2,
      rng,
      upperSegments
    );
  }

  strokeBranchSegments(
    ctx,
    upperSegments,
    palette.ink,
    palette.upperBark,
    palette.highlightBark,
    inkPad
  );

  if (snowy) {
    renderBareBranchSnow(ctx, upperSegments, hubR, rng, snowCover);
  }

  ctx.restore();
}

interface FrondPoint {
  x: number;
  y: number;
}

interface BoughTip {
  angle: number;
  radius: number;
}

/**
 * Generates an organic conifer bough tier with 4 control points per bough:
 * [valley, leftShoulder, tip, rightShoulder]. Uses gentle valleys and wide shoulders
 * so tracing midpoints produces rounded, layered boreal spruce/pine boughs rather
 * than sharp star-spikes.
 */
function buildPineTierGeometry(
  tierRadius: number,
  boughCount: number,
  jaggedness: number,
  thinFactor: number,
  rng: () => number
): { points: FrondPoint[]; tips: BoughTip[] } {
  const points: FrondPoint[] = [];
  const tips: BoughTip[] = [];
  const step = (Math.PI * 2) / boughCount;
  const baseOffset = rng() * step;

  for (let i = 0; i < boughCount; i++) {
    const angle = baseOffset + i * step + (rng() - 0.5) * step * 0.14;
    const tipR = tierRadius * (0.93 + rng() * 0.09) * (1 - thinFactor * (rng() * 0.08));
    const valleyDepth =
      (0.8 + rng() * 0.07) * (1 - (jaggedness - 0.96) * 0.06 - thinFactor * 0.08);
    const valleyAngle = angle - step * (0.49 + (rng() - 0.5) * 0.04);
    const shoulderRadius = tipR * (0.95 + rng() * 0.04);

    // 0: soft inner cleft between adjacent boughs
    points.push({
      x: Math.cos(valleyAngle) * tierRadius * valleyDepth,
      y: Math.sin(valleyAngle) * tierRadius * valleyDepth,
    });
    // 1: left rounded bough lobe
    points.push({
      x: Math.cos(angle - step * 0.24) * shoulderRadius,
      y: Math.sin(angle - step * 0.24) * shoulderRadius,
    });
    // 2: rounded outer bough crown
    points.push({
      x: Math.cos(angle) * tipR,
      y: Math.sin(angle) * tipR,
    });
    tips.push({ angle, radius: tipR });
    // 3: right rounded bough lobe
    points.push({
      x: Math.cos(angle + step * 0.24) * shoulderRadius,
      y: Math.sin(angle + step * 0.24) * shoulderRadius,
    });
  }

  return { points, tips };
}

function tracePolygonPath(ctx: CanvasRenderingContext2D, points: FrondPoint[]): void {
  if (points.length === 0) return;
  const n = points.length;
  ctx.beginPath();
  const startMidX = (points[n - 1].x + points[0].x) * 0.5;
  const startMidY = (points[n - 1].y + points[0].y) * 0.5;
  ctx.moveTo(startMidX, startMidY);
  for (let i = 0; i < n; i++) {
    const curr = points[i];
    const next = points[(i + 1) % n];
    ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
  }
  ctx.closePath();
}

/**
 * Paints the sculpted snow apex rosette crowning a snowy conifer spire.
 */
function renderSnowCrownStar(
  ctx: CanvasRenderingContext2D,
  canopyRadius: number,
  tierRadius: number,
  scale: number,
  rng: () => number
): void {
  const lobeCount = 5;
  const outerR = Math.max(2.6, tierRadius * 0.34 * scale);
  const innerR = outerR * 0.62;
  const baseRot = rng() * Math.PI * 2;
  const pts: FrondPoint[] = [];
  for (let i = 0; i < lobeCount * 2; i++) {
    const r =
      i % 2 === 0
        ? outerR * (0.9 + rng() * 0.16)
        : innerR * (0.9 + rng() * 0.14);
    const a = baseRot + (i * Math.PI) / lobeCount;
    pts.push({
      x: Math.cos(a) * r - canopyRadius * 0.008,
      y: Math.sin(a) * r - canopyRadius * 0.014,
    });
  }

  ctx.beginPath();
  const firstMidX = (pts[pts.length - 1].x + pts[0].x) * 0.5;
  const firstMidY = (pts[pts.length - 1].y + pts[0].y) * 0.5;
  ctx.moveTo(firstMidX, firstMidY);
  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % pts.length];
    ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
  }
  ctx.closePath();

  const capGrad = ctx.createRadialGradient(
    -outerR * 0.2,
    -outerR * 0.2,
    0,
    0,
    0,
    outerR
  );
  capGrad.addColorStop(0, '#F0F6FB');
  capGrad.addColorStop(0.65, '#C8D8E6');
  capGrad.addColorStop(1, '#849BB1');
  ctx.fillStyle = capGrad;
  ctx.strokeStyle = 'rgba(11, 16, 22, 0.55)';
  ctx.lineWidth = Math.max(0.7, canopyRadius * 0.01);
  ctx.fill();
  ctx.stroke();
}

/**
 * Paints a sculpted snow mantle tier for `almost_full` or `full` snow coverage:
 * - `full`: completely covers the conifer tier contour with layered glacier-blue shadows,
 *   crisp snow crests, radial ridge strokes, and slate contour.
 * - `almost_full`: envelops ~90% of the conifer tier in a cohesive snow blanket while pulling
 *   back selectively on ~15-22% of lower/outer needle tips so dark evergreen boughs peek out.
 */
function renderBlanketedSnowTier(
  ctx: CanvasRenderingContext2D,
  canopyRadius: number,
  tierRadius: number,
  tierIdx: number,
  tierCount: number,
  boughCount: number,
  points: FrondPoint[],
  tips: BoughTip[],
  snowCover: 'almost_full' | 'full',
  rng: () => number
): void {
  const tierNorm = tierIdx / Math.max(1, tierCount - 1);
  let snowPoints = points;

  if (snowCover === 'almost_full') {
    const vertsPerBough = 4;
    const exposedChance = tierIdx === 0 ? 0.24 : tierIdx < tierCount - 1 ? 0.16 : 0.06;
    const exposedBoughs: boolean[] = [];
    for (let b = 0; b < boughCount; b++) {
      const tip = tips[b];
      const leeward = tip ? Math.cos(tip.angle + Math.PI * 0.65) < 0.05 : false;
      exposedBoughs.push(rng() < (leeward ? exposedChance * 1.35 : exposedChance * 0.6));
    }

    snowPoints = points.map((pt, idx) => {
      const boughIdx = Math.floor(idx / vertsPerBough);
      const localIdx = idx % vertsPerBough;
      const isExposedBough = exposedBoughs[boughIdx] === true;
      let shrink = 0.94 + rng() * 0.04;
      if (isExposedBough) {
        if (localIdx === 2) shrink = 0.68 + rng() * 0.09;
        else if (localIdx === 1 || localIdx === 3) shrink = 0.78 + rng() * 0.08;
        else shrink = 0.88 + rng() * 0.06;
      } else if (localIdx === 0) {
        shrink = 0.96;
      }
      return {
        x: pt.x * shrink - canopyRadius * 0.004,
        y: pt.y * shrink - canopyRadius * 0.008,
      };
    });
  }

  if (snowCover === 'full' && tierIdx > 0) {
    ctx.save();
    ctx.translate(-canopyRadius * 0.024, canopyRadius * 0.04);
    tracePolygonPath(ctx, snowPoints);
    ctx.fillStyle = 'rgba(20, 36, 52, 0.36)';
    ctx.fill();
    ctx.restore();
  }

  tracePolygonPath(ctx, snowPoints);
  const grad = ctx.createRadialGradient(
    -tierRadius * 0.16,
    -tierRadius * 0.18,
    tierRadius * 0.12,
    0,
    0,
    tierRadius * 1.06
  );

  if (tierIdx === 0) {
    grad.addColorStop(0, '#6B849C');
    grad.addColorStop(0.54, '#8BA4BA');
    grad.addColorStop(0.84, '#BDD0E0');
    grad.addColorStop(1, '#E2ECF5');
  } else if (tierIdx < tierCount - 1) {
    grad.addColorStop(0, '#7F98AE');
    grad.addColorStop(0.42, '#AAC0D4');
    grad.addColorStop(0.8, '#D4E3EF');
    grad.addColorStop(1, '#EEF5FB');
  } else {
    grad.addColorStop(0, '#9FB6CA');
    grad.addColorStop(0.48, '#D2E1EE');
    grad.addColorStop(1, '#F5F9FD');
  }

  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  tracePolygonPath(ctx, snowPoints);
  ctx.clip();

  for (const tip of tips) {
    const ribAngle = tip.angle + Math.PI / boughCount;
    ctx.strokeStyle = 'rgba(62, 86, 110, 0.32)';
    ctx.lineWidth = Math.max(0.85, canopyRadius * 0.014);
    ctx.beginPath();
    ctx.moveTo(
      Math.cos(ribAngle) * tierRadius * 0.28,
      Math.sin(ribAngle) * tierRadius * 0.28
    );
    ctx.lineTo(
      Math.cos(ribAngle) * tierRadius * 0.72,
      Math.sin(ribAngle) * tierRadius * 0.72
    );
    ctx.stroke();

    const isLit = Math.cos(tip.angle + Math.PI * 0.65) > -0.25;
    ctx.strokeStyle = isLit
      ? `rgba(255, 255, 255, ${0.38 + tierNorm * 0.26})`
      : 'rgba(218, 232, 244, 0.28)';
    ctx.lineWidth = Math.max(0.85, canopyRadius * 0.014);
    ctx.lineCap = 'round';

    const ridgeCount = canopyRadius >= 65 ? 2 : 1;
    for (let s = 0; s < ridgeCount; s++) {
      const fanAngle = tip.angle + (s === 0 ? 0 : (rng() - 0.5) * 0.1);
      const r0 = tip.radius * (0.44 + rng() * 0.14);
      const r1 = tip.radius * (0.78 + rng() * 0.08);
      ctx.beginPath();
      ctx.moveTo(Math.cos(fanAngle) * r0, Math.sin(fanAngle) * r0);
      ctx.lineTo(Math.cos(fanAngle) * r1, Math.sin(fanAngle) * r1);
      ctx.stroke();
    }
  }
  ctx.restore();

  tracePolygonPath(ctx, snowPoints);
  ctx.lineJoin = 'round';
  const isBaseTier = tierIdx === 0;
  ctx.lineWidth = isBaseTier
    ? Math.max(1.1, Math.min(1.85, canopyRadius * 0.018))
    : Math.max(0.8, canopyRadius * 0.011);
  ctx.strokeStyle =
    snowCover === 'full'
      ? isBaseTier
        ? '#101B24'
        : 'rgba(16, 27, 36, 0.42)'
      : 'rgba(11, 18, 25, 0.56)';
  ctx.stroke();

  if (tierIdx === tierCount - 1) {
    renderSnowCrownStar(
      ctx,
      canopyRadius,
      tierRadius,
      snowCover === 'full' ? 1.2 : 1.12,
      rng
    );
  }
}

/**
 * Paints smooth, scalloped snow cushions clinging along conifer bough spines
 * for `partial` and `heavy` snow coverage levels.
 */
function renderTierSnowPatches(
  ctx: CanvasRenderingContext2D,
  canopyRadius: number,
  tierRadius: number,
  tierIdx: number,
  tierCount: number,
  tips: BoughTip[],
  rng: () => number,
  snowCover: 'partial' | 'heavy' = 'partial'
): void {
  const tierNorm = tierIdx / Math.max(1, tierCount - 1);
  const isHeavy = snowCover === 'heavy';
  const baseSnowChance = isHeavy
    ? tierIdx === 0
      ? 0.62
      : tierIdx < tierCount - 1
        ? 0.78
        : 0.94
    : tierIdx === 0
      ? 0.28
      : tierIdx < tierCount - 1
        ? 0.48
        : 0.68;

  for (const tip of tips) {
    const windDot = Math.cos(tip.angle + Math.PI * 0.65);
    const maxChance = isHeavy ? 0.97 : 0.86;
    const minChance = isHeavy ? 0.44 : 0.14;
    const localChance = Math.min(
      maxChance,
      Math.max(minChance, baseSnowChance + windDot * 0.16)
    );
    if (rng() > localChance) continue;

    const rOuter = tip.radius * ((isHeavy ? 0.88 : 0.84) + rng() * 0.06);
    const rInner = tip.radius * ((isHeavy ? 0.36 : 0.48) + rng() * 0.14);
    const halfSpread =
      ((isHeavy ? 0.13 : 0.095) + rng() * 0.04) * (1 - tierNorm * 0.1);
    const skew = (rng() - 0.5) * 0.025;

    const aL = tip.angle - halfSpread + skew;
    const aR = tip.angle + halfSpread + skew;
    const rMid = rInner + (rOuter - rInner) * 0.55;

    const baseX = Math.cos(tip.angle) * rInner;
    const baseY = Math.sin(tip.angle) * rInner - 0.4;
    const tipX = Math.cos(tip.angle + skew * 0.4) * rOuter;
    const tipY = Math.sin(tip.angle + skew * 0.4) * rOuter - 0.6;
    const leftX = Math.cos(aL) * rMid;
    const leftY = Math.sin(aL) * rMid - 0.5;
    const rightX = Math.cos(aR) * rMid;
    const rightY = Math.sin(aR) * rMid - 0.5;

    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.quadraticCurveTo(leftX, leftY, tipX, tipY);
    ctx.quadraticCurveTo(rightX, rightY, baseX, baseY);
    ctx.closePath();

    const grad = ctx.createLinearGradient(baseX, baseY, tipX, tipY);
    grad.addColorStop(0, '#859DB2');
    grad.addColorStop(0.45, '#CBD9E6');
    grad.addColorStop(1, '#E6EFF7');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(0.65, canopyRadius * 0.009);
    ctx.strokeStyle = 'rgba(11, 16, 22, 0.48)';
    ctx.stroke();

    if (rng() < (isHeavy ? 0.6 : 0.35)) {
      const sideSign = rng() < 0.5 ? -1 : 1;
      const fleckAngle = tip.angle + sideSign * (halfSpread * 1.45);
      const fleckR0 = tip.radius * 0.6;
      const fleckR1 = tip.radius * 0.8;
      ctx.strokeStyle = '#DCE8F2';
      ctx.lineWidth = Math.max(1.0, canopyRadius * (isHeavy ? 0.017 : 0.014));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(
        Math.cos(fleckAngle) * fleckR0,
        Math.sin(fleckAngle) * fleckR0 - 0.4
      );
      ctx.lineTo(
        Math.cos(fleckAngle) * fleckR1,
        Math.sin(fleckAngle) * fleckR1 - 0.4
      );
      ctx.stroke();
    }
  }

  if (tierIdx === tierCount - 1) {
    renderSnowCrownStar(ctx, canopyRadius, tierRadius, isHeavy ? 1.15 : 1.0, rng);
  }
}

/**
 * Renders a layered organic top-down conifer canopy supporting Spring, Summer,
 * Autumn, Winter, Winter Snow (4 cover levels), and Winter Bare.
 * Expects ctx centered at (0, 0).
 */
export function renderPineCanopy(
  ctx: CanvasRenderingContext2D,
  canopyRadius: number,
  variant: TreeVariantId,
  seed: number,
  options: RenderTreeCanopyOptions = {}
): void {
  const season: TreeSeasonId = options.season ?? 'summer';
  const winterBare = Boolean(options.winterBare);
  const snowCover: TreeSnowCover = options.snowCover ?? 'partial';
  const isWinter = season === 'winter' || season === 'winter_snow';
  const isSnowy = season === 'winter_snow';

  if (isWinter && winterBare) {
    renderBareBranchCrown(
      ctx,
      canopyRadius,
      variant,
      seed,
      options.trunkRadius,
      isSnowy,
      snowCover
    );
    return;
  }

  const palette = SEASONAL_TREE_PALETTES[season][variant];
  const rng = mulberry32(seed * 97 + 43);

  ctx.save();

  const tierCount = canopyRadius >= 58 ? 5 : 4;
  const tierScaleRatios =
    tierCount === 5 ? [1.0, 0.8, 0.6, 0.4, 0.22] : [1.0, 0.74, 0.48, 0.25];
  const boughCounts =
    tierCount === 5 ? [12, 10, 8, 6, 5] : [10, 8, 6, 5];
  const thinFactor = isWinter ? 0.36 : season === 'autumn' ? 0.14 : 0;

  const fullSnowBlanket = isSnowy && snowCover === 'full';
  const almostFullSnow = isSnowy && snowCover === 'almost_full';

  const exposedBranchAngles: number[] = [];
  if (!fullSnowBlanket && (season === 'autumn' || isWinter)) {
    const branchClusterCount = almostFullSnow
      ? 2
      : isWinter
        ? canopyRadius >= 60
          ? 4
          : 3
        : canopyRadius >= 65
          ? 2
          : 1;
    const baseTwigAngle = rng() * Math.PI * 2;
    for (let b = 0; b < branchClusterCount; b++) {
      exposedBranchAngles.push(
        baseTwigAngle + b * ((Math.PI * 2) / branchClusterCount) + (rng() - 0.5) * 0.5
      );
    }
  }

  const branchInsertTier = tierCount === 5 ? 2 : 1;

  for (let tierIdx = 0; tierIdx < tierCount; tierIdx++) {
    if (exposedBranchAngles.length > 0 && tierIdx === branchInsertTier) {
      renderProtrudingDeadBranches(
        ctx,
        canopyRadius,
        exposedBranchAngles,
        0.18,
        isWinter ? 0.37 : 0.29,
        rng
      );
    }

    const ratio = tierScaleRatios[tierIdx];
    const tierRadius = canopyRadius * ratio;
    const boughCount = boughCounts[tierIdx];
    const tierNorm = tierIdx / Math.max(1, tierCount - 1);

    const { points, tips } = buildPineTierGeometry(
      tierRadius,
      boughCount,
      palette.jaggedness,
      fullSnowBlanket ? 0.1 : thinFactor,
      rng
    );

    const tierOffsetX = (tierNorm - 0.1) * canopyRadius * 0.015;
    const tierOffsetY = -tierNorm * canopyRadius * 0.025;

    ctx.save();
    ctx.translate(tierOffsetX, tierOffsetY);

    if (fullSnowBlanket) {
      renderBlanketedSnowTier(
        ctx,
        canopyRadius,
        tierRadius,
        tierIdx,
        tierCount,
        boughCount,
        points,
        tips,
        'full',
        rng
      );
      ctx.restore();
      continue;
    }

    // Soft inter-tier shadow onto underlying boughs creates natural conifer canopy depth
    if (tierIdx > 0) {
      ctx.save();
      ctx.translate(-canopyRadius * 0.022, canopyRadius * 0.038);
      tracePolygonPath(ctx, points);
      ctx.fillStyle = hexToRgba(palette.deepShadow, 0.52);
      ctx.fill();
      ctx.restore();
    }

    tracePolygonPath(ctx, points);
    const tierGrad = ctx.createRadialGradient(
      -tierRadius * 0.14,
      -tierRadius * 0.16,
      tierRadius * 0.16,
      0,
      0,
      tierRadius * 1.06
    );
    if (season === 'spring') {
      if (tierIdx === 0) {
        tierGrad.addColorStop(0, palette.deepShadow);
        tierGrad.addColorStop(0.55, palette.shadow);
        tierGrad.addColorStop(0.8, palette.mid);
        tierGrad.addColorStop(0.92, palette.light);
        tierGrad.addColorStop(1, palette.tipHighlight);
      } else if (tierIdx < tierCount - 1) {
        tierGrad.addColorStop(0, palette.shadow);
        tierGrad.addColorStop(0.44, palette.mid);
        tierGrad.addColorStop(0.78, palette.light);
        tierGrad.addColorStop(0.94, palette.tipHighlight);
        tierGrad.addColorStop(1, palette.tipHighlight);
      } else {
        tierGrad.addColorStop(0, palette.mid);
        tierGrad.addColorStop(0.48, palette.light);
        tierGrad.addColorStop(0.86, palette.tipHighlight);
        tierGrad.addColorStop(1, palette.tipHighlight);
      }
    } else if (tierIdx === 0) {
      tierGrad.addColorStop(0, palette.deepShadow);
      tierGrad.addColorStop(0.58, palette.shadow);
      tierGrad.addColorStop(0.86, palette.mid);
      tierGrad.addColorStop(1, palette.light);
    } else if (tierIdx < tierCount - 1) {
      tierGrad.addColorStop(0, palette.shadow);
      tierGrad.addColorStop(0.48, palette.mid);
      tierGrad.addColorStop(0.84, palette.light);
      tierGrad.addColorStop(1, palette.tipHighlight);
    } else {
      tierGrad.addColorStop(0, palette.mid);
      tierGrad.addColorStop(0.55, palette.light);
      tierGrad.addColorStop(1, palette.tipHighlight);
    }
    ctx.fillStyle = tierGrad;
    ctx.fill();

    // Subtle bough crease ribs and gentle spine highlights (no noisy crosshatching)
    ctx.save();
    tracePolygonPath(ctx, points);
    ctx.clip();

    const strokesPerTip = Math.max(
      2,
      Math.round((canopyRadius >= 65 ? 3 : 2) * palette.needleDensity)
    );

    for (const tip of tips) {
      const ribAngle = tip.angle + Math.PI / boughCount;
      ctx.strokeStyle = hexToRgba(palette.deepShadow, 0.38);
      ctx.lineWidth = Math.max(0.8, canopyRadius * 0.013);
      ctx.beginPath();
      ctx.moveTo(Math.cos(ribAngle) * tierRadius * 0.28, Math.sin(ribAngle) * tierRadius * 0.28);
      ctx.lineTo(Math.cos(ribAngle) * tierRadius * 0.72, Math.sin(ribAngle) * tierRadius * 0.72);
      ctx.stroke();

      const isLitQuadrant = Math.cos(tip.angle + Math.PI * 0.65) > -0.25;
      const strokeHex =
        season === 'spring' || tierIdx >= tierCount - 2 || isLitQuadrant
          ? palette.tipHighlight
          : palette.light;
      const strokeAlpha = season === 'spring' ? 0.34 + tierNorm * 0.28 : 0.24 + tierNorm * 0.26;
      ctx.strokeStyle = hexToRgba(strokeHex, strokeAlpha);
      ctx.lineWidth = Math.max(0.75, canopyRadius * 0.011);
      ctx.lineCap = 'round';

      for (let s = 0; s < strokesPerTip; s++) {
        const fanAngle = tip.angle + (s === 0 ? 0 : (rng() - 0.5) * 0.11);
        const innerR = tip.radius * (season === 'spring' ? 0.54 + rng() * 0.16 : 0.46 + rng() * 0.18);
        const outerR = tip.radius * (0.86 + rng() * 0.1);
        ctx.beginPath();
        ctx.moveTo(Math.cos(fanAngle) * innerR, Math.sin(fanAngle) * innerR);
        ctx.lineTo(Math.cos(fanAngle) * outerR, Math.sin(fanAngle) * outerR);
        ctx.stroke();
      }
    }

    ctx.restore();

    // Outer tier gets clear ink rim; upper tiers use restrained contour to prevent ring clutter
    tracePolygonPath(ctx, points);
    ctx.lineJoin = 'round';
    if (tierIdx === 0) {
      ctx.lineWidth = Math.max(1.1, Math.min(1.9, canopyRadius * 0.02));
      ctx.strokeStyle = hexToRgba(palette.ink, 0.78);
    } else {
      ctx.lineWidth = Math.max(0.85, Math.min(1.4, canopyRadius * 0.014));
      ctx.strokeStyle = hexToRgba(palette.ink, 0.36);
    }
    ctx.stroke();

    if (isSnowy) {
      if (almostFullSnow) {
        renderBlanketedSnowTier(
          ctx,
          canopyRadius,
          tierRadius,
          tierIdx,
          tierCount,
          boughCount,
          points,
          tips,
          'almost_full',
          rng
        );
      } else {
        renderTierSnowPatches(
          ctx,
          canopyRadius,
          tierRadius,
          tierIdx,
          tierCount,
          tips,
          rng,
          snowCover === 'heavy' ? 'heavy' : 'partial'
        );
      }
    }

    ctx.restore();
  }

  if (!fullSnowBlanket && !almostFullSnow && isWinter && exposedBranchAngles.length > 0) {
    renderProtrudingDeadBranches(
      ctx,
      canopyRadius,
      exposedBranchAngles.slice(0, 2),
      0.16,
      0.32,
      rng
    );
  }

  if (!isSnowy) {
    const crownDotR = Math.max(2.0, canopyRadius * 0.032);
    ctx.fillStyle = palette.tipHighlight;
    ctx.strokeStyle = hexToRgba(palette.ink, 0.62);
    ctx.lineWidth = Math.max(0.8, canopyRadius * 0.012);
    ctx.beginPath();
    ctx.arc(0, -canopyRadius * 0.02, crownDotR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Renders a soft contact ground shadow for a procedural shrub (1-2 m diameter).
 * Expects ctx centered at (0, 0).
 */
export function renderBushGroundShadow(
  ctx: CanvasRenderingContext2D,
  bushRadius: number
): void {
  const outer = bushRadius * 1.12;
  const grad = ctx.createRadialGradient(0, 0, bushRadius * 0.1, 0, 0, outer);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(0.62, 'rgba(0, 0, 0, 0.2)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, outer, outer * 0.94, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

interface ShrubStylePalette {
  shadow: string;
  mid: string;
  light: string;
  highlight: string;
  ink: string;
  berryColor?: string;
}

function resolveShrubPalette(
  species: ShrubSpeciesId | undefined,
  season: TreeSeasonId,
  fallback: TreeVariantPalette
): ShrubStylePalette {
  const winter = season === 'winter' || season === 'winter_snow';
  const autumn = season === 'autumn';
  const spring = season === 'spring';

  if (species === 'dwarf_birch') {
    if (autumn) {
      return {
        shadow: '#54351A',
        mid: '#7C4D21',
        light: '#A56A2B',
        highlight: '#C28436',
        ink: '#17110B',
      };
    }
    if (winter) {
      return {
        shadow: '#362B20',
        mid: '#4C3D2D',
        light: '#624F3A',
        highlight: '#78624A',
        ink: '#120E0B',
      };
    }
    return {
      shadow: '#273D1E',
      mid: spring ? '#41632D' : '#385427',
      light: spring ? '#5B803C' : '#4E6E35',
      highlight: spring ? '#789E4E' : '#658845',
      ink: '#0F150C',
    };
  }

  if (species === 'willow') {
    if (autumn) {
      return {
        shadow: '#3B3F22',
        mid: '#585C31',
        light: '#767840',
        highlight: '#929152',
        ink: '#14150E',
      };
    }
    if (winter) {
      return {
        shadow: '#2A332D',
        mid: '#3B463E',
        light: '#505C52',
        highlight: '#687469',
        ink: '#0E1210',
      };
    }
    return {
      shadow: '#1E3629',
      mid: '#2E503D',
      light: '#446E55',
      highlight: '#5E8A6E',
      ink: '#0B130F',
    };
  }

  if (species === 'juniper') {
    return {
      shadow: winter ? '#182422' : '#142622',
      mid: winter ? '#263834' : '#213B34',
      light: winter ? '#384F4A' : '#315349',
      highlight: winter ? '#4B6660' : '#436B5E',
      ink: '#09100E',
      berryColor: autumn || season === 'summer' ? '#36516E' : undefined,
    };
  }

  if (species === 'bilberry') {
    if (autumn) {
      return {
        shadow: '#4A1F1B',
        mid: '#6D2C24',
        light: '#8E3E31',
        highlight: '#AB5442',
        ink: '#1A0D0B',
        berryColor: '#25324E',
      };
    }
    if (winter) {
      return {
        shadow: '#2B241E',
        mid: '#3B3229',
        light: '#4E4337',
        highlight: '#615446',
        ink: '#100E0C',
      };
    }
    return {
      shadow: '#1D331B',
      mid: '#2F4F2B',
      light: '#446B3C',
      highlight: '#5C8550',
      ink: '#0C140B',
      berryColor: season === 'summer' ? '#25324E' : undefined,
    };
  }

  if (species === 'cranberry') {
    if (autumn) {
      return {
        shadow: '#431819',
        mid: '#612324',
        light: '#7F3232',
        highlight: '#9C4646',
        ink: '#170B0B',
        berryColor: '#9C2729',
      };
    }
    if (winter) {
      return {
        shadow: '#2A211F',
        mid: '#3A2E2B',
        light: '#4C3E39',
        highlight: '#5E4E48',
        ink: '#110D0C',
      };
    }
    return {
      shadow: '#22331E',
      mid: '#344C2D',
      light: '#48663D',
      highlight: '#5E804F',
      ink: '#0E140C',
      berryColor: season === 'summer' ? '#9C2729' : undefined,
    };
  }

  return {
    shadow: fallback.shadow,
    mid: fallback.mid,
    light: fallback.light,
    highlight: fallback.tipHighlight,
    ink: fallback.ink,
  };
}

/**
 * Renders a procedural top-down multi-lobed bush or berry ground-cover silhouette
 * supporting all 5 seasons and 5 boreal shrub species (`dwarf_birch`, `willow`,
 * `juniper`, `bilberry`, `cranberry`). Expects ctx centered at (0, 0).
 */
export function renderBushCanopy(
  ctx: CanvasRenderingContext2D,
  bushRadius: number,
  variant: TreeVariantId,
  seed: number,
  options: RenderTreeCanopyOptions = {}
): void {
  const season: TreeSeasonId = options.season ?? 'summer';
  const species = options.species;
  const fallbackPalette = SEASONAL_TREE_PALETTES[season][variant];
  const palette = resolveShrubPalette(species, season, fallbackPalette);
  const snowCover: TreeSnowCover = options.snowCover ?? 'partial';
  const isWinter = season === 'winter' || season === 'winter_snow';
  const isSnowy = season === 'winter_snow';
  const fullSnowBush = isSnowy && snowCover === 'full';
  const isGroundCarpet = species === 'bilberry' || species === 'cranberry';
  const rng = mulberry32(seed * 73 + 19);

  ctx.save();

  const lobeCount = isGroundCarpet ? 9 : bushRadius >= 30 ? 8 : 6;
  const step = (Math.PI * 2) / lobeCount;
  const baseRot = rng() * Math.PI * 2;
  const lobeData: Array<{
    angle: number;
    cx: number;
    cy: number;
    r: number;
  }> = [];

  for (let i = 0; i < lobeCount; i++) {
    const angle = baseRot + i * step + (rng() - 0.5) * step * 0.34;
    const dist = bushRadius * ((isGroundCarpet ? 0.48 : 0.42) + rng() * 0.16);
    const r =
      bushRadius *
      ((isGroundCarpet ? 0.38 : 0.44) + rng() * 0.12) *
      (isWinter && !fullSnowBush ? 0.88 : 1);
    lobeData.push({
      angle,
      cx: Math.cos(angle) * dist,
      cy: Math.sin(angle) * dist,
      r,
    });
  }

  // Winter exposed shrub twigs underneath upper leaf clusters (omitted when fully snowed under)
  if (!fullSnowBush && !isGroundCarpet && (isWinter || season === 'autumn')) {
    const twigCount = snowCover === 'almost_full' && isSnowy ? 3 : isWinter ? 6 : 3;
    ctx.strokeStyle = species === 'dwarf_birch' ? '#584B40' : '#3B2D22';
    ctx.lineWidth = Math.max(1.1, bushRadius * 0.052);
    ctx.lineCap = 'round';
    for (let t = 0; t < twigCount; t++) {
      const a = baseRot + (t / twigCount) * Math.PI * 2 + (rng() - 0.5) * 0.4;
      const len = bushRadius * (0.82 + rng() * 0.18);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.stroke();
    }
  }

  if (fullSnowBush) {
    for (const lobe of lobeData) {
      const lobeGrad = ctx.createRadialGradient(
        lobe.cx - lobe.r * 0.2,
        lobe.cy - lobe.r * 0.2,
        0,
        lobe.cx,
        lobe.cy,
        lobe.r
      );
      lobeGrad.addColorStop(0, '#E7F0F7');
      lobeGrad.addColorStop(0.65, '#BFD2E2');
      lobeGrad.addColorStop(1, '#849CB2');
      ctx.beginPath();
      ctx.arc(lobe.cx, lobe.cy, lobe.r, 0, Math.PI * 2);
      ctx.fillStyle = lobeGrad;
      ctx.fill();
      ctx.lineWidth = Math.max(1.05, bushRadius * 0.04);
      ctx.strokeStyle = '#0F1922';
      ctx.stroke();
    }

    const moundR = bushRadius * 0.72;
    const moundGrad = ctx.createRadialGradient(
      -moundR * 0.2,
      -moundR * 0.22,
      moundR * 0.08,
      0,
      0,
      moundR
    );
    moundGrad.addColorStop(0, '#F5F9FD');
    moundGrad.addColorStop(0.62, '#D3E2EE');
    moundGrad.addColorStop(1, '#9BB1C5');
    ctx.beginPath();
    ctx.arc(-bushRadius * 0.03, -bushRadius * 0.04, moundR, 0, Math.PI * 2);
    ctx.fillStyle = moundGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(0.8, bushRadius * 0.03);
    ctx.strokeStyle = 'rgba(15, 25, 34, 0.5)';
    ctx.stroke();

    ctx.restore();
    return;
  }

  // Outer inked leafy lobes (willow renders slightly elongated feathery tufts)
  for (const lobe of lobeData) {
    ctx.beginPath();
    if (species === 'willow') {
      ctx.ellipse(lobe.cx, lobe.cy, lobe.r * 1.12, lobe.r * 0.78, lobe.angle, 0, Math.PI * 2);
    } else {
      ctx.arc(lobe.cx, lobe.cy, lobe.r, 0, Math.PI * 2);
    }
    ctx.fillStyle = palette.shadow;
    ctx.fill();
    ctx.lineWidth = Math.max(0.95, bushRadius * (isGroundCarpet ? 0.036 : 0.046));
    ctx.strokeStyle = hexToRgba(palette.ink, isGroundCarpet ? 0.65 : 0.85);
    ctx.stroke();
  }

  // Inner mid-tone shrub body
  const coreR = bushRadius * (isGroundCarpet ? 0.62 : isWinter ? 0.66 : 0.72);
  const coreGrad = ctx.createRadialGradient(
    -coreR * 0.18,
    -coreR * 0.18,
    coreR * 0.1,
    0,
    0,
    coreR * 1.1
  );
  coreGrad.addColorStop(0, palette.light);
  coreGrad.addColorStop(0.65, palette.mid);
  coreGrad.addColorStop(1, palette.shadow);

  ctx.beginPath();
  ctx.arc(0, 0, coreR, 0, Math.PI * 2);
  ctx.fillStyle = coreGrad;
  ctx.fill();

  // Upper foliage highlight tufts
  const tuftCount = Math.max(4, Math.round(lobeCount * 0.85));
  for (let i = 0; i < tuftCount; i++) {
    const lobe = lobeData[i % lobeData.length];
    const tx = lobe.cx * 0.62 - bushRadius * 0.04;
    const ty = lobe.cy * 0.62 - bushRadius * 0.06;
    const tr = lobe.r * 0.54;
    ctx.beginPath();
    ctx.arc(tx, ty, tr, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(
      season === 'spring' || i % 2 === 0 ? palette.highlight : palette.light,
      season === 'spring' ? 0.66 : 0.54
    );
    ctx.fill();
  }

  // Subtle central crown cluster (more open on ground-carpet berry mats)
  if (!isGroundCarpet) {
    ctx.beginPath();
    ctx.arc(-bushRadius * 0.05, -bushRadius * 0.05, bushRadius * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(palette.highlight, isWinter ? 0.42 : 0.62);
    ctx.fill();
    ctx.lineWidth = Math.max(0.85, bushRadius * 0.036);
    ctx.strokeStyle = hexToRgba(palette.ink, 0.62);
    ctx.stroke();
  }

  // Sparse berries on bilberry, cranberry, and juniper shrubs
  if (palette.berryColor) {
    const berryCount = isGroundCarpet ? 9 : 6;
    ctx.fillStyle = palette.berryColor;
    for (let b = 0; b < berryCount; b++) {
      const ba = baseRot + b * 2.1 + rng() * 0.7;
      const br = bushRadius * (0.18 + rng() * 0.56);
      const bx = Math.cos(ba) * br;
      const by = Math.sin(ba) * br;
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(1.25, bushRadius * 0.055), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Snow patches clinging to upper shrub lobes
  if (isSnowy) {
    const keepLobeChance =
      snowCover === 'almost_full' ? 0.94 : snowCover === 'heavy' ? 0.82 : 0.62;
    const sizeScale =
      snowCover === 'almost_full' ? 0.72 : snowCover === 'heavy' ? 0.56 : 0.42;

    for (let i = 0; i < lobeData.length; i++) {
      if (rng() > keepLobeChance) continue;
      const lobe = lobeData[i];
      const sx = lobe.cx * (snowCover === 'almost_full' ? 0.82 : 0.7) - bushRadius * 0.04;
      const sy = lobe.cy * (snowCover === 'almost_full' ? 0.82 : 0.7) - bushRadius * 0.08;
      const sr = lobe.r * (sizeScale + rng() * 0.16);
      const snowGrad = ctx.createRadialGradient(sx - sr * 0.2, sy - sr * 0.2, 0, sx, sy, sr);
      snowGrad.addColorStop(0, '#EDF5FB');
      snowGrad.addColorStop(0.65, '#C8D8E6');
      snowGrad.addColorStop(1, '#849CB2');
      ctx.beginPath();
      ctx.ellipse(sx, sy, sr, sr * (snowCover === 'almost_full' ? 0.88 : 0.78), lobe.angle, 0, Math.PI * 2);
      ctx.fillStyle = snowGrad;
      ctx.fill();
      ctx.lineWidth = Math.max(0.65, bushRadius * 0.025);
      ctx.strokeStyle = 'rgba(11, 16, 22, 0.62)';
      ctx.stroke();
    }

    if (snowCover === 'heavy' || snowCover === 'almost_full') {
      const capR = bushRadius * (snowCover === 'almost_full' ? 0.62 : 0.42);
      const capGrad = ctx.createRadialGradient(
        -capR * 0.22,
        -capR * 0.22,
        0,
        -bushRadius * 0.03,
        -bushRadius * 0.05,
        capR
      );
      capGrad.addColorStop(0, '#F3F8FC');
      capGrad.addColorStop(0.65, '#CCE0EE');
      capGrad.addColorStop(1, '#8BA3B9');
      ctx.beginPath();
      ctx.arc(-bushRadius * 0.03, -bushRadius * 0.05, capR, 0, Math.PI * 2);
      ctx.fillStyle = capGrad;
      ctx.fill();
      ctx.lineWidth = Math.max(0.7, bushRadius * 0.028);
      ctx.strokeStyle = 'rgba(11, 16, 22, 0.64)';
      ctx.stroke();
    }
  }

  ctx.restore();
}
