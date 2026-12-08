import {
  ContentValidationError,
  type LocalizedText,
} from './dataValidator';
import type { TerrainMaterialName } from './terrain/terrainTypes';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MATERIAL_NAMES: readonly TerrainMaterialName[] = [
  'base',
  'moss',
  'soil',
  'litter',
];

export interface FixedMapRules {
  logRadiusM: number;
  bridgeWidthM: number;
  bridgeEveryM: number;
  bridgeFirstOffsetM: number;
  spawnDistanceM: number;
  wallDensityThreshold: number;
  wallSpacingM: number;
  wallJitterM: number;
}

export interface TerrainMapEntry {
  id: number;
  name: LocalizedText;
  material: TerrainMaterialName;
  blocks: boolean;
  hostsTrees: boolean;
  /** Optional per-id speed override; falls back to terrain_speed.json. */
  speedMultiplier?: number;
  color: string;
  colorStrength: number;
}

export interface TerrainMapCatalog {
  blockSizeM: number;
  rules: FixedMapRules;
  entries: Map<number, TerrainMapEntry>;
}

export interface FallenLogDef {
  id: string;
  /** World-pixel centre. */
  x: number;
  y: number;
  angle: number;
  lengthPx: number;
  radiusPx: number;
}

export interface RavinePoint {
  x: number;
  y: number;
}

export interface RavineBridgeDef {
  ravineId: string;
  x: number;
  y: number;
  angle: number;
  widthPx: number;
  lengthPx: number;
  /** Distance along the ravine polyline, in pixels. */
  arcPx: number;
}

export interface RavineDef {
  id: string;
  name: string;
  points: RavinePoint[];
  widthPx: number;
  bridges: RavineBridgeDef[];
  /** Cumulative arc length per point. */
  cumulativePx: number[];
  totalLengthPx: number;
}

export interface VehiclePartDef {
  type: string;
  x: number;
  y: number;
  angle: number;
}

export interface LuggageDef {
  id?: string;
  type: string;
  x: number;
  y: number;
  angle: number;
  loot?: string;
}

export interface CampElementDef {
  id?: string;
  type: string;
  x: number;
  y: number;
}

export interface WindfallClearingDef {
  id: string;
  x: number;
  y: number;
  radiusPx: number;
  density: number;
}

export interface FixedMapSpawn {
  x: number;
  y: number;
  facingAngle: number;
}

/**
 * Fully validated fixed-map payload. It is plain data (no Phaser, no DOM) so
 * the simulation, the renderer and node:test share exactly the same source.
 */
export interface FixedMapData {
  id: string;
  blockSizePx: number;
  widthBlocks: number;
  heightBlocks: number;
  widthPx: number;
  heightPx: number;
  terreno: Uint8Array;
  altura: Uint8Array;
  zona: Uint8Array;
  densidade: Uint8Array;
  /** Precomputed two-pass chamfer distance in 0.01-block (4 m) units to water (0, 1, 3, 4). */
  distWaterBlocks: Uint16Array;
  /** Precomputed two-pass chamfer distance in 0.01-block (4 m) units to beach/coast (0, 1, 2). */
  distBeachOrCoastBlocks: Uint16Array;
  /** Precomputed two-pass chamfer distance in 0.01-block (4 m) units to open clearing/field (6). */
  distFieldBlocks: Uint16Array;
  catalog: TerrainMapCatalog;
  rules: FixedMapRules;
  logs: FallenLogDef[];
  ravinas: RavineDef[];
  windfallClearings: WindfallClearingDef[];
  vehicleParts: VehiclePartDef[];
  luggage: LuggageDef[];
  camp: CampElementDef[];
  spawn: FixedMapSpawn;
  sourceFiles: {
    zona: string;
    objects: string;
    terreno: string;
    altura: string;
    zonaGrid: string;
    densidade: string;
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertObject(
  file: string,
  field: string,
  value: unknown
): Record<string, unknown> {
  if (!isPlainObject(value)) {
    throw new ContentValidationError(file, field, 'Expected an object.');
  }
  return value;
}

function assertArray(file: string, field: string, value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    throw new ContentValidationError(file, field, 'Expected an array.');
  }
  return value;
}

function assertFiniteNumber(
  file: string,
  field: string,
  value: unknown
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ContentValidationError(file, field, 'Expected a finite number.');
  }
  return value;
}

function assertNonEmptyString(
  file: string,
  field: string,
  value: unknown
): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ContentValidationError(file, field, 'Expected a non-empty string.');
  }
  return value;
}

function assertHexColor(file: string, field: string, value: unknown): string {
  const text = assertNonEmptyString(file, field, value);
  if (!HEX_COLOR_RE.test(text)) {
    throw new ContentValidationError(
      file,
      field,
      'Expected a #RRGGBB colour.'
    );
  }
  return text;
}

function assertLocalizedText(
  file: string,
  field: string,
  value: unknown
): LocalizedText {
  const obj = assertObject(file, field, value);
  return {
    'pt-BR': assertNonEmptyString(file, `${field}['pt-BR']`, obj['pt-BR']),
    en: assertNonEmptyString(file, `${field}.en`, obj.en),
  };
}

function assertPositive(
  file: string,
  field: string,
  value: unknown,
  allowZero = false
): number {
  const parsed = assertFiniteNumber(file, field, value);
  if (allowZero ? parsed < 0 : parsed <= 0) {
    throw new ContentValidationError(
      file,
      field,
      allowZero ? 'Value must be >= 0.' : 'Value must be positive.'
    );
  }
  return parsed;
}

function assertUnitInterval(
  file: string,
  field: string,
  value: unknown
): number {
  const parsed = assertFiniteNumber(file, field, value);
  if (parsed < 0 || parsed > 1) {
    throw new ContentValidationError(file, field, 'Value must be within 0..1.');
  }
  return parsed;
}

export function validateTerrainMapCatalog(
  raw: unknown,
  file = 'data/terrain_map.json'
): TerrainMapCatalog {
  const root = assertObject(file, '(root)', raw);
  const blockSizeM = assertPositive(file, 'blockSizeM', root.blockSizeM);
  const rulesRaw = assertObject(file, 'rules', root.rules);
  const rules: FixedMapRules = {
    logRadiusM: assertPositive(file, 'rules.logRadiusM', rulesRaw.logRadiusM),
    bridgeWidthM: assertPositive(
      file,
      'rules.bridgeWidthM',
      rulesRaw.bridgeWidthM
    ),
    bridgeEveryM: assertPositive(
      file,
      'rules.bridgeEveryM',
      rulesRaw.bridgeEveryM
    ),
    bridgeFirstOffsetM: assertPositive(
      file,
      'rules.bridgeFirstOffsetM',
      rulesRaw.bridgeFirstOffsetM,
      true
    ),
    spawnDistanceM: assertPositive(
      file,
      'rules.spawnDistanceM',
      rulesRaw.spawnDistanceM
    ),
    wallDensityThreshold: assertPositive(
      file,
      'rules.wallDensityThreshold',
      rulesRaw.wallDensityThreshold
    ),
    wallSpacingM: assertPositive(
      file,
      'rules.wallSpacingM',
      rulesRaw.wallSpacingM
    ),
    wallJitterM: assertPositive(
      file,
      'rules.wallJitterM',
      rulesRaw.wallJitterM,
      true
    ),
  };

  if (rules.wallJitterM * 2 >= rules.wallSpacingM) {
    throw new ContentValidationError(
      file,
      'rules.wallJitterM',
      'Wall jitter must be smaller than half the wall spacing.'
    );
  }

  const entriesRaw = assertArray(file, 'entries', root.entries);
  if (entriesRaw.length === 0) {
    throw new ContentValidationError(
      file,
      'entries',
      'At least one terrain entry is required.'
    );
  }

  const entries = new Map<number, TerrainMapEntry>();
  entriesRaw.forEach((entry, index) => {
    const field = `entries[${index}]`;
    const obj = assertObject(file, field, entry);
    const id = assertFiniteNumber(file, `${field}.id`, obj.id);
    if (!Number.isInteger(id) || id < 0 || id > 255) {
      throw new ContentValidationError(
        file,
        `${field}.id`,
        'Terrain id must be an integer within 0..255.'
      );
    }
    if (entries.has(id)) {
      throw new ContentValidationError(
        file,
        `${field}.id`,
        `Duplicate terrain id "${id}".`
      );
    }
    const material = assertNonEmptyString(
      file,
      `${field}.material`,
      obj.material
    ) as TerrainMaterialName;
    if (!MATERIAL_NAMES.includes(material)) {
      throw new ContentValidationError(
        file,
        `${field}.material`,
        `Unsupported material "${material}". Expected ${MATERIAL_NAMES.join(
          ', '
        )}.`
      );
    }
    if (typeof obj.blocks !== 'boolean') {
      throw new ContentValidationError(
        file,
        `${field}.blocks`,
        'Expected a boolean.'
      );
    }
    if (typeof obj.hostsTrees !== 'boolean') {
      throw new ContentValidationError(
        file,
        `${field}.hostsTrees`,
        'Expected a boolean.'
      );
    }
    const speedMultiplier =
      obj.speedMultiplier === undefined
        ? undefined
        : assertPositive(
            file,
            `${field}.speedMultiplier`,
            obj.speedMultiplier
          );

    entries.set(id, {
      id,
      name: assertLocalizedText(file, `${field}.name`, obj.name),
      material,
      blocks: obj.blocks,
      hostsTrees: obj.hostsTrees,
      ...(speedMultiplier === undefined ? {} : { speedMultiplier }),
      color: assertHexColor(file, `${field}.color`, obj.color),
      colorStrength: assertUnitInterval(
        file,
        `${field}.colorStrength`,
        obj.colorStrength
      ),
    });
  });

  return { blockSizeM, rules, entries };
}

/** Validates a raw uint8 grid and returns a private copy. */
export function assertRawGrid(
  file: string,
  field: string,
  source: ArrayBuffer | Uint8Array,
  widthBlocks: number,
  heightBlocks: number
): Uint8Array {
  const bytes =
    source instanceof Uint8Array
      ? source
      : new Uint8Array(source);
  const expected = widthBlocks * heightBlocks;
  if (bytes.byteLength !== expected) {
    throw new ContentValidationError(
      file,
      field,
      `Expected ${expected} bytes (${widthBlocks} x ${heightBlocks}), got ${bytes.byteLength}.`
    );
  }
  return new Uint8Array(bytes);
}

export function validateFixedMapData(
  map: FixedMapData,
  catalog: TerrainMapCatalog
): FixedMapData {
  if (map.widthBlocks <= 0 || map.heightBlocks <= 0) {
    throw new ContentValidationError(
      map.sourceFiles.zona,
      'tamanho_recorte',
      'Map dimensions must be positive.'
    );
  }
  if (map.blockSizePx !== catalog.blockSizeM * 40) {
    throw new ContentValidationError(
      map.sourceFiles.zona,
      'blockSizeM',
      `Block size mismatch: catalog says ${catalog.blockSizeM} m but map declares ${map.blockSizePx} px.`
    );
  }

  const size = map.widthBlocks * map.heightBlocks;
  const grids: Array<[string, string, Uint8Array]> = [
    [map.sourceFiles.terreno, 'terreno', map.terreno],
    [map.sourceFiles.altura, 'altura', map.altura],
    [map.sourceFiles.zonaGrid, 'zona', map.zona],
    [map.sourceFiles.densidade, 'densidade', map.densidade],
  ];
  for (const [file, field, grid] of grids) {
    if (grid.byteLength !== size) {
      throw new ContentValidationError(
        file,
        field,
        `Expected ${size} bytes, got ${grid.byteLength}.`
      );
    }
  }

  for (let i = 0; i < map.terreno.length; i++) {
    const terrainId = map.terreno[i];
    if (!catalog.entries.has(terrainId)) {
      throw new ContentValidationError(
        map.sourceFiles.terreno,
        'byte',
        `Unknown terrain id ${terrainId} at byte ${i}.`
      );
    }
  }

  if (
    map.spawn.x < 0 ||
    map.spawn.y < 0 ||
    map.spawn.x > map.widthPx ||
    map.spawn.y > map.heightPx
  ) {
    throw new ContentValidationError(
      map.sourceFiles.zona,
      'spawn',
      'Spawn lies outside the map bounds.'
    );
  }

  for (const log of map.logs) {
    if (log.lengthPx <= 0 || log.radiusPx <= 0) {
      throw new ContentValidationError(
        map.sourceFiles.objects,
        'troncos_caidos',
        `Invalid log "${log.id}".`
      );
    }
  }

  return map;
}
