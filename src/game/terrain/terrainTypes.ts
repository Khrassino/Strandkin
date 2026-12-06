import type {
  TreeSeasonId,
  ZoneDef,
  ZoneObstacleDef,
  ZonePropDef,
  ZoneTreeDef,
} from '../dataValidator';

export type TerrainMaterialId = 0 | 1 | 2 | 3;

export const TERRAIN_MATERIAL = {
  BASE: 0 as TerrainMaterialId,
  MOSS: 1 as TerrainMaterialId,
  SOIL: 2 as TerrainMaterialId,
  LITTER: 3 as TerrainMaterialId,
};

export type TerrainMaterialName = 'base' | 'moss' | 'soil' | 'litter';

export const TERRAIN_MATERIAL_NAMES: Record<TerrainMaterialId, TerrainMaterialName> = {
  0: 'base',
  1: 'moss',
  2: 'soil',
  3: 'litter',
};

export interface TerrainChunk {
  cx: number;
  cy: number;
  originX: number;
  originY: number;
  size: number;
  tileSize: number;
  tilesPerSide: number;
  /** Material index per tile (TERRAIN_MATERIAL). */
  materials: Uint8Array;
  /** Per-tile 0..255 smooth blend weight for moss overlay. */
  mossWeights: Uint8Array;
  /** Per-tile 0..255 smooth blend weight for exposed soil overlay. */
  soilWeights: Uint8Array;
  /** Per-tile 0..255 smooth blend weight for forest litter overlay. */
  litterWeights: Uint8Array;
  /** Per-tile 0..255 brightness modulation. */
  shades: Uint8Array;
  /** Per-tile 0..255 snow mask, multiplied by the season snow cover. */
  snowMask: Uint8Array;
  /**
   * Optional fixed-map tint overlay. When present, these per-tile RGBA bytes
   * are blended over the material colour so authored terrain ids (beach, dark
   * lake, burnt ground) keep distinct visuals while reusing the same shaders.
   */
  tintR?: Uint8Array;
  tintG?: Uint8Array;
  tintB?: Uint8Array;
  tintA?: Uint8Array;
  /**
   * Optional fixed-map terrain id per tile (`data/terrain_map.json`).
   * Used by the renderer to paint distinct burnt ground, water, and bog details.
   */
  terrainIds?: Uint8Array;
  trees: ZoneTreeDef[];
  props: ZonePropDef[];
  obstacles: ZoneObstacleDef[];
}

export interface TerrainSeasonPalette {
  base: string;
  accent: string;
  moss: string;
  soil: string;
  litter: string;
  snow: string;
}

export interface TerrainSeasonProfile {
  id: TreeSeasonId;
  palette: TerrainSeasonPalette;
  snowCover: number;
}

export interface TerrainStats {
  generatedChunks: number;
  authoredTrees: number;
  authoredProps: number;
  authoredObstacles: number;
  generatorEnabled: boolean;
  seed: number;
}
