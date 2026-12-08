import * as Phaser from 'phaser';
import type { TreeSeasonId } from '../game/dataValidator';
import type {
  InteractionHudTargetSnapshot,
  InteractiveWorldVisualEntry,
} from '../game/interaction';
import { hash32 } from '../game/terrain/rng';
import {
  drawCaixotesItem,
  drawInteractivePickupItem,
  drawLuggageItem,
} from './FixedMapDecorRenderer';

const LUGGAGE_KINDS = new Set(['mala_grande', 'mala_pequena', 'mochila']);
const PICKUP_KINDS = new Set([
  'metal_canteen',
  'first_aid_pouch',
  'field_compass',
]);

function shouldRenderSpriteForEntry(entry: InteractiveWorldVisualEntry): boolean {
  if (entry.type === 'pickup') return PICKUP_KINDS.has(entry.visualKind);
  if (LUGGAGE_KINDS.has(entry.visualKind)) return true;
  if (entry.visualKind === 'caixotes') return true;
  if (entry.visualKind === 'supply_crate') return entry.open;
  return false;
}

function textureSpecForEntry(
  entry: InteractiveWorldVisualEntry,
  snowy: boolean
): { key: string; width: number; height: number } {
  const variantSeed =
    entry.visualKind === 'caixotes' || entry.visualKind === 'supply_crate'
      ? 0
      : hash32(Math.round(entry.x), Math.round(entry.y), 521) % 3;
  const openTag = entry.open ? 'open' : 'closed';
  const snowTag = snowy ? 'snow' : 'dry';
  const key = `strandkin-int-${entry.visualKind}-${variantSeed}-${openTag}-${snowTag}`;

  if (entry.visualKind === 'caixotes') {
    return { key, width: 164, height: 140 };
  }
  if (entry.visualKind === 'supply_crate') {
    return { key, width: 80, height: 64 };
  }
  if (entry.visualKind === 'mala_grande') {
    return { key, width: 92, height: 92 };
  }
  if (entry.visualKind === 'mala_pequena' || entry.visualKind === 'mochila') {
    return { key, width: 76, height: 76 };
  }
  return { key, width: 48, height: 48 };
}

function ensureInteractiveTexture(
  scene: Phaser.Scene,
  entry: InteractiveWorldVisualEntry,
  snowy: boolean
): string {
  const spec = textureSpecForEntry(entry, snowy);
  if (scene.textures.exists(spec.key)) {
    return spec.key;
  }

  const canvasTex = scene.textures.createCanvas(
    spec.key,
    spec.width,
    spec.height
  );
  if (!canvasTex) return spec.key;

  const ctx = canvasTex.context;
  ctx.clearRect(0, 0, spec.width, spec.height);
  ctx.save();
  ctx.translate(spec.width / 2, spec.height / 2);

  if (entry.visualKind === 'caixotes') {
    drawCaixotesItem(ctx, snowy, entry.open);
  } else if (entry.visualKind === 'supply_crate') {
    // Open interior overlay aligned over the static supply_crate_east obstacle rect
    ctx.fillStyle = '#15120F';
    ctx.fillRect(-27, -18, 54, 36);
    ctx.strokeStyle = '#52493F';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-27, -18, 54, 36);
    ctx.fillStyle = '#3B342D';
    ctx.fillRect(-30, -25, 60, 9);
    ctx.strokeStyle = '#0C0D0F';
    ctx.strokeRect(-30, -25, 60, 9);
  } else if (LUGGAGE_KINDS.has(entry.visualKind)) {
    const seed = hash32(Math.round(entry.x), Math.round(entry.y), 521);
    drawLuggageItem(ctx, entry.visualKind, seed, snowy, entry.open);
  } else {
    drawInteractivePickupItem(ctx, entry.visualKind, snowy);
  }

  ctx.restore();
  canvasTex.refresh();
  return spec.key;
}

export class InteractiveObjectRenderer {
  private readonly scene: Phaser.Scene;
  private readonly sprites = new Map<string, Phaser.GameObjects.Image>();
  private readonly reticle: Phaser.GameObjects.Graphics;
  private entries: InteractiveWorldVisualEntry[] = [];
  private activeTarget: InteractionHudTargetSnapshot | null = null;
  private season: TreeSeasonId;

  constructor(
    scene: Phaser.Scene,
    initialEntries: InteractiveWorldVisualEntry[],
    season: TreeSeasonId
  ) {
    this.scene = scene;
    this.season = season;
    this.reticle = scene.add.graphics().setDepth(8);
    this.setEntries(initialEntries);
  }

  setSeason(season: TreeSeasonId): void {
    if (this.season === season) return;
    this.season = season;
    this.syncSprites();
  }

  setEntries(entries: InteractiveWorldVisualEntry[]): void {
    this.entries = entries;
    this.syncSprites();
  }

  setTarget(target: InteractionHudTargetSnapshot | null): void {
    this.activeTarget = target;
    this.redrawReticle();
  }

  private syncSprites(): void {
    const snowy = this.season === 'winter_snow';
    const nextIds = new Set<string>();

    for (const entry of this.entries) {
      if (!shouldRenderSpriteForEntry(entry)) continue;
      nextIds.add(entry.id);
      const texKey = ensureInteractiveTexture(this.scene, entry, snowy);
      const existing = this.sprites.get(entry.id);
      if (existing) {
        if (existing.texture.key !== texKey) {
          existing.setTexture(texKey);
        }
        existing
          .setPosition(entry.x, entry.y)
          .setRotation(entry.angle)
          .setVisible(true);
      } else {
        const sprite = this.scene.add
          .image(entry.x, entry.y, texKey)
          .setRotation(entry.angle)
          .setDepth(7);
        this.sprites.set(entry.id, sprite);
      }
    }

    for (const [id, sprite] of this.sprites.entries()) {
      if (!nextIds.has(id)) {
        sprite.destroy();
        this.sprites.delete(id);
      }
    }

    this.redrawReticle();
  }

  private redrawReticle(): void {
    this.reticle.clear();
    const t = this.activeTarget;
    if (!t) return;

    const half =
      t.visualKind === 'fuselagem_aviao'
        ? 78
        : t.visualKind === 'asa_aviao'
          ? 70
          : t.visualKind === 'barraca_de_pe_rasgada'
            ? 64
            : t.visualKind === 'caixotes' || t.visualKind === 'fogueira_antiga'
              ? 44
              : t.visualKind === 'supply_crate'
                ? 38
                : t.type === 'pickup'
                  ? 20
                  : 28;
    const arm = 8;
    const isSearching = t.searchStatus === 'searching';
    const isPausedSearch = t.searchStatus === 'paused';
    const isCompletedSearch = t.searchStatus === 'completed';
    const color = isSearching
      ? 0xd6b36a
      : isCompletedSearch
        ? 0x8fb88a
        : t.open && t.requiresOpenToSearch
          ? 0x8fb88a
          : 0xd6b36a;
    this.reticle.lineStyle(isSearching ? 2 : 1.6, color, isSearching ? 0.94 : 0.86);

    const cx = t.x;
    const cy = t.y;
    // Four discreet top-down corner brackets around the targeted object
    this.reticle.beginPath();
    this.reticle.moveTo(cx - half, cy - half + arm);
    this.reticle.lineTo(cx - half, cy - half);
    this.reticle.lineTo(cx - half + arm, cy - half);

    this.reticle.moveTo(cx + half - arm, cy - half);
    this.reticle.lineTo(cx + half, cy - half);
    this.reticle.lineTo(cx + half, cy - half + arm);

    this.reticle.moveTo(cx + half, cy + half - arm);
    this.reticle.lineTo(cx + half, cy + half);
    this.reticle.lineTo(cx + half - arm, cy + half);

    this.reticle.moveTo(cx - half + arm, cy + half);
    this.reticle.lineTo(cx - half, cy + half);
    this.reticle.lineTo(cx - half, cy + half - arm);
    this.reticle.strokePath();

    // Discreet world-space progress bar above reticle during or paused search
    if (t.searchable && (isSearching || isPausedSearch)) {
      const barWidth = Math.max(36, Math.min(72, half * 1.4));
      const barHeight = 4;
      const bx = cx - barWidth / 2;
      const by = cy - half - 10;
      this.reticle.fillStyle(0x090a0c, 0.88);
      this.reticle.fillRect(bx - 1, by - 1, barWidth + 2, barHeight + 2);
      this.reticle.fillStyle(0xffffff, 0.14);
      this.reticle.fillRect(bx, by, barWidth, barHeight);
      const fillWidth = Math.max(0, Math.min(barWidth, barWidth * t.searchProgressRatio));
      if (fillWidth > 0) {
        this.reticle.fillStyle(isSearching ? 0xd6b36a : 0x9a9e9f, 0.92);
        this.reticle.fillRect(bx, by, fillWidth, barHeight);
      }
    }
  }

  destroy(): void {
    for (const sprite of this.sprites.values()) {
      sprite.destroy();
    }
    this.sprites.clear();
    this.reticle.destroy();
  }
}
