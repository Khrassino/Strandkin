import { ContentValidationError } from './dataValidator';
import { resilientFetch } from './netFetch';
import {
  assertRawGrid,
  validateFixedMapData,
  type CampElementDef,
  type FallenLogDef,
  type FixedMapData,
  type FixedMapSpawn,
  type LuggageDef,
  type RavineBridgeDef,
  type RavineDef,
  type RavinePoint,
  type TerrainMapCatalog,
  type TerrainMapEntry,
  type VehiclePartDef,
  type WindfallClearingDef,
} from './mapValidator';

export type TextFetcher = (path: string) => Promise<string>;
export type BinaryFetcher = (path: string) => Promise<ArrayBuffer>;

export interface ZonaSourceJson {
  origem_recorte?: unknown;
  tamanho_recorte?: unknown;
  ravinas?: unknown;
  clareiras_de_vento?: unknown;
  queda?: unknown;
  acampamento?: unknown;
  [key: string]: unknown;
}

export const MAP_DATA_ROOT = 'data/maps';

export function mapDataDir(mapId: string): string {
  return `${MAP_DATA_ROOT}/${mapId}`;
}

export async function defaultBinaryFetcher(filePath: string): Promise<ArrayBuffer> {
  const response = await resilientFetch(`/${filePath}`, { cache: 'no-store' });
  if (!response.ok) {
    throw new ContentValidationError(
      filePath,
      '(file)',
      `Failed to load binary map file (HTTP ${response.status}).`
    );
  }
  return response.arrayBuffer();
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireObject(
  value: unknown,
  file: string,
  field: string
): Record<string, unknown> {
  if (!isPlainObject(value)) {
    throw new ContentValidationError(file, field, 'Expected an object.');
  }
  return value;
}

function requireArray(
  value: unknown,
  file: string,
  field: string
): unknown[] {
  if (!Array.isArray(value)) {
    throw new ContentValidationError(file, field, 'Expected an array.');
  }
  return value;
}

function requireNumber(
  value: unknown,
  file: string,
  field: string
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ContentValidationError(file, field, 'Expected a finite number.');
  }
  return value;
}

function requireString(
  value: unknown,
  file: string,
  field: string
): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ContentValidationError(file, field, 'Expected a non-empty string.');
  }
  return value;
}

function blockToWorldPx(
  block: number,
  originBlock: number,
  blockSizePx: number
): number {
  return (block - originBlock) * blockSizePx;
}

function readGridSize(
  zonaJson: ZonaSourceJson,
  file: string
): { widthBlocks: number; heightBlocks: number } {
  const size = requireArray(zonaJson.tamanho_recorte, file, 'tamanho_recorte');
  if (size.length !== 2) {
    throw new ContentValidationError(
      file,
      'tamanho_recorte',
      'Expected [widthBlocks, heightBlocks].'
    );
  }
  const widthBlocks = requireNumber(size[0], file, 'tamanho_recorte[0]');
  const heightBlocks = requireNumber(size[1], file, 'tamanho_recorte[1]');
  if (!Number.isInteger(widthBlocks) || !Number.isInteger(heightBlocks)) {
    throw new ContentValidationError(
      file,
      'tamanho_recorte',
      'Map dimensions must be integers.'
    );
  }
  return { widthBlocks, heightBlocks };
}

function readOrigin(
  zonaJson: ZonaSourceJson,
  file: string
): [number, number] {
  const origin = requireArray(zonaJson.origem_recorte, file, 'origem_recorte');
  if (origin.length !== 2) {
    throw new ContentValidationError(
      file,
      'origem_recorte',
      'Expected [xBlock, yBlock].'
    );
  }
  return [
    requireNumber(origin[0], file, 'origem_recorte[0]'),
    requireNumber(origin[1], file, 'origem_recorte[1]'),
  ];
}

function buildRavines(
  raw: unknown,
  origin: [number, number],
  blockSizePx: number,
  rules: TerrainMapCatalog['rules'],
  zonaFile: string
): RavineDef[] {
  const list = requireArray(raw, zonaFile, 'ravinas');
  return list.map((entry, index) => {
    const field = `ravinas[${index}]`;
    const obj = requireObject(entry, zonaFile, field);
    const id = requireString(obj.id, zonaFile, `${field}.id`);
    const name =
      typeof obj.nome === 'string' ? obj.nome : id;
    const line = requireArray(obj.linha, zonaFile, `${field}.linha`);
    if (line.length < 2) {
      throw new ContentValidationError(
        zonaFile,
        `${field}.linha`,
        'A ravine needs at least two points.'
      );
    }
    const points: RavinePoint[] = line.map((pt, ptIndex) => {
      const pair = requireArray(pt, zonaFile, `${field}.linha[${ptIndex}]`);
      if (pair.length !== 2) {
        throw new ContentValidationError(
          zonaFile,
          `${field}.linha[${ptIndex}]`,
          'Expected [xBlock, yBlock].'
        );
      }
      return {
        x: blockToWorldPx(
          requireNumber(pair[0], zonaFile, `${field}.linha[${ptIndex}][0]`),
          origin[0],
          blockSizePx
        ),
        y: blockToWorldPx(
          requireNumber(pair[1], zonaFile, `${field}.linha[${ptIndex}][1]`),
          origin[1],
          blockSizePx
        ),
      };
    });
    const widthPx =
      requireNumber(obj.largura_m, zonaFile, `${field}.largura_m`) * 40;
    if (widthPx <= 0) {
      throw new ContentValidationError(
        zonaFile,
        `${field}.largura_m`,
        'Ravine width must be positive.'
      );
    }

    const cumulativePx: number[] = [0];
    for (let i = 1; i < points.length; i++) {
      cumulativePx.push(
        cumulativePx[i - 1] +
          Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
      );
    }
    const totalLengthPx = cumulativePx[cumulativePx.length - 1];

    const bridgeEveryPx = rules.bridgeEveryM * 40;
    const firstOffsetPx = rules.bridgeFirstOffsetM * 40;
    const bridgeWidthPx = rules.bridgeWidthM * 40;
    const bridgeArcs: number[] = [];
    for (
      let arc = firstOffsetPx;
      arc <= totalLengthPx;
      arc += bridgeEveryPx
    ) {
      bridgeArcs.push(arc);
    }
    if (bridgeArcs.length === 0 && totalLengthPx > 0) {
      bridgeArcs.push(totalLengthPx / 2);
    }

    const bridges: RavineBridgeDef[] = bridgeArcs.map((arc) => {
      const sample = pointAtArc(points, cumulativePx, arc);
      return {
        ravineId: id,
        x: sample.x,
        y: sample.y,
        angle: sample.angle,
        widthPx: bridgeWidthPx,
        lengthPx: widthPx + bridgeWidthPx,
        arcPx: arc,
      };
    });

    return {
      id,
      name,
      points,
      widthPx,
      bridges,
      cumulativePx,
      totalLengthPx,
    };
  });
}

function pointAtArc(
  points: RavinePoint[],
  cumulativePx: number[],
  arc: number
): { x: number; y: number; angle: number } {
  let segment = 0;
  while (
    segment < points.length - 2 &&
    cumulativePx[segment + 1] < arc
  ) {
    segment++;
  }
  const a = points[segment];
  const b = points[segment + 1] ?? points[segment];
  const segLength = Math.max(1e-6, cumulativePx[segment + 1] - cumulativePx[segment]);
  const t = Math.max(0, Math.min(1, (arc - cumulativePx[segment]) / segLength));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

function buildLogs(
  objectsJson: unknown,
  origin: [number, number],
  blockSizePx: number,
  logRadiusPx: number,
  objectsFile: string
): FallenLogDef[] {
  const root = requireObject(objectsJson, objectsFile, '(root)');
  if (root.troncos_caidos === undefined) return [];
  const list = requireArray(root.troncos_caidos, objectsFile, 'troncos_caidos');
  return list.map((entry, index) => {
    const field = `troncos_caidos[${index}]`;
    const obj = requireObject(entry, objectsFile, field);
    const lengthM = requireNumber(obj.len_m, objectsFile, `${field}.len_m`);
    return {
      id: `log_${index}`,
      x: blockToWorldPx(
        requireNumber(obj.x, objectsFile, `${field}.x`),
        origin[0],
        blockSizePx
      ),
      y: blockToWorldPx(
        requireNumber(obj.y, objectsFile, `${field}.y`),
        origin[1],
        blockSizePx
      ),
      angle: requireNumber(obj.a, objectsFile, `${field}.a`),
      lengthPx: lengthM * 40,
      radiusPx: logRadiusPx,
    };
  });
}

function buildVehicleParts(
  queda: unknown,
  origin: [number, number],
  blockSizePx: number,
  zonaFile: string
): { parts: VehiclePartDef[]; luggage: LuggageDef[]; fuselage: VehiclePartDef | null } {
  const obj = requireObject(queda, zonaFile, 'queda');
  const partsRaw = requireArray(obj.partes, zonaFile, 'queda.partes');
  const parts: VehiclePartDef[] = partsRaw.map((entry, index) => {
    const field = `queda.partes[${index}]`;
    const p = requireObject(entry, zonaFile, field);
    return {
      type:
        typeof p.type === 'string'
          ? p.type
          : typeof p.t === 'string'
            ? p.t
            : 'junk',
      x: blockToWorldPx(
        requireNumber(p.x, zonaFile, `${field}.x`),
        origin[0],
        blockSizePx
      ),
      y: blockToWorldPx(
        requireNumber(p.y, zonaFile, `${field}.y`),
        origin[1],
        blockSizePx
      ),
      angle:
        p.a === undefined
          ? 0
          : requireNumber(p.a, zonaFile, `${field}.a`),
    };
  });
  const fuselage = parts.find((part) => part.type === 'fus') ?? parts[0] ?? null;

  const luggage: LuggageDef[] = [];
  if (obj.bagagens !== undefined) {
    const bags = requireArray(obj.bagagens, zonaFile, 'queda.bagagens');
    bags.forEach((entry, index) => {
      const field = `queda.bagagens[${index}]`;
      const bag = requireObject(entry, zonaFile, field);
      luggage.push({
        id:
          typeof bag.id === 'string' && bag.id.length > 0
            ? bag.id
            : `zona1_bag_${index}`,
        type: typeof bag.t === 'string' ? bag.t : 'bagagem',
        x: blockToWorldPx(
          requireNumber(bag.x, zonaFile, `${field}.x`),
          origin[0],
          blockSizePx
        ),
        y: blockToWorldPx(
          requireNumber(bag.y, zonaFile, `${field}.y`),
          origin[1],
          blockSizePx
        ),
        angle:
          bag.a === undefined
            ? 0
            : requireNumber(bag.a, zonaFile, `${field}.a`),
        ...(typeof bag.loot === 'string' && bag.loot.length > 0
          ? { loot: bag.loot }
          : {}),
      });
    });
  }

  return { parts, luggage, fuselage };
}

function buildCamp(
  raw: unknown,
  origin: [number, number],
  blockSizePx: number,
  zonaFile: string
): CampElementDef[] {
  if (raw === undefined) return [];
  const camp = requireObject(raw, zonaFile, 'acampamento');
  const centerX = requireNumber(camp.x, zonaFile, 'acampamento.x');
  const centerY = requireNumber(camp.y, zonaFile, 'acampamento.y');
  const elements = requireArray(
    camp.elementos,
    zonaFile,
    'acampamento.elementos'
  );
  return elements.map((entry, index) => {
    const field = `acampamento.elementos[${index}]`;
    const obj = requireObject(entry, zonaFile, field);
    const dx = obj.dx_m === undefined ? 0 : requireNumber(obj.dx_m, zonaFile, `${field}.dx_m`);
    const dy = obj.dy_m === undefined ? 0 : requireNumber(obj.dy_m, zonaFile, `${field}.dy_m`);
    const type = typeof obj.t === 'string' ? obj.t : 'elemento';
    return {
      id:
        typeof obj.id === 'string' && obj.id.length > 0
          ? obj.id
          : `zona1_camp_${index}_${type}`,
      type,
      x: blockToWorldPx(centerX, origin[0], blockSizePx) + dx * 40,
      y: blockToWorldPx(centerY, origin[1], blockSizePx) + dy * 40,
    };
  });
}

function buildWindfallClearings(
  raw: unknown,
  origin: [number, number],
  blockSizePx: number,
  zonaFile: string
): WindfallClearingDef[] {
  if (raw === undefined) return [];
  const list = requireArray(raw, zonaFile, 'clareiras_de_vento');
  return list.map((entry, index) => {
    const field = `clareiras_de_vento[${index}]`;
    const obj = requireObject(entry, zonaFile, field);
    const id = typeof obj.id === 'string' ? obj.id : `C${index + 1}`;
    const center = requireArray(obj.centro, zonaFile, `${field}.centro`);
    const radiusM = requireNumber(obj.raio_m, zonaFile, `${field}.raio_m`);
    const density =
      obj.densidade === undefined
        ? 0.15
        : requireNumber(obj.densidade, zonaFile, `${field}.densidade`);
    return {
      id,
      x: blockToWorldPx(
        requireNumber(center[0], zonaFile, `${field}.centro[0]`),
        origin[0],
        blockSizePx
      ),
      y: blockToWorldPx(
        requireNumber(center[1], zonaFile, `${field}.centro[1]`),
        origin[1],
        blockSizePx
      ),
      radiusPx: radiusM * 40,
      density,
    };
  });
}

async function readText(
  fetcher: TextFetcher,
  file: string
): Promise<unknown> {
  const text = await fetcher(file);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ContentValidationError(file, '(json)', 'Invalid JSON syntax.');
  }
}

export interface LoadFixedMapOptions {
  textFetcher: TextFetcher;
  binaryFetcher: BinaryFetcher;
  catalog: TerrainMapCatalog;
}

/**
 * Loads a fixed map folder: four uint8 grids, the authored map JSON and the
 * fallen-log list. All `.raw` files are read as ArrayBuffer, never as images.
 */
export async function loadFixedMap(
  mapId: string,
  options: LoadFixedMapOptions
): Promise<FixedMapData> {
  const dir = mapDataDir(mapId);
  const zonaFile = `${dir}/${mapId}.json`;
  const objectsFile = `${dir}/objects.json`;
  const terrenoFile = `${dir}/terreno.raw`;
  const alturaFile = `${dir}/altura.raw`;
  const zonaGridFile = `${dir}/zona.raw`;
  const densidadeFile = `${dir}/densidade.raw`;

  const [zonaRaw, objectsRaw, terrenoBuf, alturaBuf, zonaBuf, densidadeBuf] =
    await Promise.all([
      readText(options.textFetcher, zonaFile),
      readText(options.textFetcher, objectsFile),
      options.binaryFetcher(terrenoFile),
      options.binaryFetcher(alturaFile),
      options.binaryFetcher(zonaGridFile),
      options.binaryFetcher(densidadeFile),
    ]);

  const zonaJson = requireObject(zonaRaw, zonaFile, '(root)');
  const { widthBlocks, heightBlocks } = readGridSize(zonaJson, zonaFile);
  const origin = readOrigin(zonaJson, zonaFile);
  const blockSizePx = options.catalog.blockSizeM * 40;
  const rules = options.catalog.rules;

  const terreno = assertRawGrid(
    terrenoFile,
    'byteLength',
    terrenoBuf,
    widthBlocks,
    heightBlocks
  );
  const altura = assertRawGrid(
    alturaFile,
    'byteLength',
    alturaBuf,
    widthBlocks,
    heightBlocks
  );
  const zona = assertRawGrid(
    zonaGridFile,
    'byteLength',
    zonaBuf,
    widthBlocks,
    heightBlocks
  );
  const densidade = assertRawGrid(
    densidadeFile,
    'byteLength',
    densidadeBuf,
    widthBlocks,
    heightBlocks
  );

  const logs = buildLogs(
    objectsRaw,
    origin,
    blockSizePx,
    rules.logRadiusM * 40,
    objectsFile
  );
  const ravinas = buildRavines(
    zonaJson.ravinas,
    origin,
    blockSizePx,
    rules,
    zonaFile
  );
  const { parts, luggage, fuselage } = buildVehicleParts(
    zonaJson.queda,
    origin,
    blockSizePx,
    zonaFile
  );
  const camp = buildCamp(
    zonaJson.acampamento,
    origin,
    blockSizePx,
    zonaFile
  );
  const windfallClearings = buildWindfallClearings(
    zonaJson.clareiras_de_vento,
    origin,
    blockSizePx,
    zonaFile
  );

  const distWaterBlocks = computeChamferDistanceBlocks(
    terreno,
    widthBlocks,
    heightBlocks,
    (id) => id === 0 || id === 1 || id === 3 || id === 4
  );
  const distBeachOrCoastBlocks = computeChamferDistanceBlocks(
    terreno,
    widthBlocks,
    heightBlocks,
    (id) => id === 0 || id === 1 || id === 2
  );
  const distFieldBlocks = computeChamferDistanceBlocks(
    terreno,
    widthBlocks,
    heightBlocks,
    (id) => id === 6
  );

  const map: FixedMapData = {
    id: mapId,
    blockSizePx,
    widthBlocks,
    heightBlocks,
    widthPx: widthBlocks * blockSizePx,
    heightPx: heightBlocks * blockSizePx,
    terreno,
    altura,
    zona,
    densidade,
    distWaterBlocks,
    distBeachOrCoastBlocks,
    distFieldBlocks,
    catalog: options.catalog,
    rules,
    logs,
    ravinas,
    windfallClearings,
    vehicleParts: parts,
    luggage,
    camp,
    spawn: fuselage
      ? { x: fuselage.x, y: fuselage.y, facingAngle: fuselage.angle }
      : { x: 0, y: 0, facingAngle: 0 },
    sourceFiles: {
      zona: zonaFile,
      objects: objectsFile,
      terreno: terrenoFile,
      altura: alturaFile,
      zonaGrid: zonaGridFile,
      densidade: densidadeFile,
    },
  };

  map.spawn = computeSpawn(map, rules.spawnDistanceM * 40);
  validateFixedMapData(map, options.catalog);
  return map;
}

const CHAMFER_INF = 65535;
const CHAMFER_ORTH = 100;
const CHAMFER_DIAG = 141;

/**
 * Two-pass 3-4 chamfer distance transform over the 4 m block grid.
 * Stored in 0.01-block units (100 = 1 block = 4 m). Computed once on zone load.
 */
export function computeChamferDistanceBlocks(
  terreno: Uint8Array,
  widthBlocks: number,
  heightBlocks: number,
  isSeed: (terrainId: number) => boolean
): Uint16Array {
  const total = widthBlocks * heightBlocks;
  const dist = new Uint16Array(total);
  for (let i = 0; i < total; i++) {
    dist[i] = isSeed(terreno[i]) ? 0 : CHAMFER_INF;
  }

  // Forward pass: top-to-bottom, left-to-right
  for (let y = 0; y < heightBlocks; y++) {
    const row = y * widthBlocks;
    for (let x = 0; x < widthBlocks; x++) {
      const i = row + x;
      let d = dist[i];
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, dist[i - 1] + CHAMFER_ORTH);
      if (y > 0) {
        const up = i - widthBlocks;
        d = Math.min(d, dist[up] + CHAMFER_ORTH);
        if (x > 0) d = Math.min(d, dist[up - 1] + CHAMFER_DIAG);
        if (x + 1 < widthBlocks) d = Math.min(d, dist[up + 1] + CHAMFER_DIAG);
      }
      dist[i] = d < CHAMFER_INF ? d : CHAMFER_INF;
    }
  }

  // Backward pass: bottom-to-top, right-to-left
  for (let y = heightBlocks - 1; y >= 0; y--) {
    const row = y * widthBlocks;
    for (let x = widthBlocks - 1; x >= 0; x--) {
      const i = row + x;
      let d = dist[i];
      if (d === 0) continue;
      if (x + 1 < widthBlocks) d = Math.min(d, dist[i + 1] + CHAMFER_ORTH);
      if (y + 1 < heightBlocks) {
        const down = i + widthBlocks;
        d = Math.min(d, dist[down] + CHAMFER_ORTH);
        if (x > 0) d = Math.min(d, dist[down - 1] + CHAMFER_DIAG);
        if (x + 1 < widthBlocks) d = Math.min(d, dist[down + 1] + CHAMFER_DIAG);
      }
      dist[i] = d < CHAMFER_INF ? d : CHAMFER_INF;
    }
  }

  return dist;
}

function sampleChamferMeters(
  map: FixedMapData,
  grid: Uint16Array,
  x: number,
  y: number
): number {
  const bxF = x / map.blockSizePx - 0.5;
  const byF = y / map.blockSizePx - 0.5;
  const x0 = Math.max(0, Math.min(map.widthBlocks - 1, Math.floor(bxF)));
  const y0 = Math.max(0, Math.min(map.heightBlocks - 1, Math.floor(byF)));
  const x1 = Math.min(map.widthBlocks - 1, x0 + 1);
  const y1 = Math.min(map.heightBlocks - 1, y0 + 1);
  const fx = Math.max(0, Math.min(1, bxF - x0));
  const fy = Math.max(0, Math.min(1, byF - y0));

  const d00 = grid[y0 * map.widthBlocks + x0];
  const d10 = grid[y0 * map.widthBlocks + x1];
  const d01 = grid[y1 * map.widthBlocks + x0];
  const d11 = grid[y1 * map.widthBlocks + x1];
  if (d00 >= CHAMFER_INF && d10 >= CHAMFER_INF && d01 >= CHAMFER_INF && d11 >= CHAMFER_INF) {
    return 10_000;
  }
  const top = d00 + (d10 - d00) * fx;
  const bottom = d01 + (d11 - d01) * fx;
  const blocks = (top + (bottom - top) * fy) / 100;
  return Math.max(0, (blocks - 0.5) * map.catalog.blockSizeM);
}

/** Distance in metres from `(x, y)` to water blocks (0, 1, 3, 4). */
export function getWaterDistanceM(
  map: FixedMapData,
  x: number,
  y: number
): number {
  return sampleChamferMeters(map, map.distWaterBlocks, x, y);
}

/** Distance in metres from `(x, y)` to beach/coast blocks (0, 1, 2). */
export function getBeachCoastDistanceM(
  map: FixedMapData,
  x: number,
  y: number
): number {
  return sampleChamferMeters(map, map.distBeachOrCoastBlocks, x, y);
}

/** Distance in metres from `(x, y)` to open field/clearing blocks (6). */
export function getFieldDistanceM(
  map: FixedMapData,
  x: number,
  y: number
): number {
  return sampleChamferMeters(map, map.distFieldBlocks, x, y);
}

/** Returns 0..1 proximity inside/along authored `clareiras_de_vento`. */
export function getWindfallClearingFactor(
  map: FixedMapData,
  x: number,
  y: number
): number {
  let maxFactor = 0;
  for (const clearing of map.windfallClearings) {
    const dist = Math.hypot(x - clearing.x, y - clearing.y);
    if (dist < clearing.radiusPx * 1.15) {
      const normalized = 1 - dist / (clearing.radiusPx * 1.15);
      if (normalized > maxFactor) maxFactor = normalized;
    }
  }
  return maxFactor;
}

export function isInsideFixedMap(
  map: FixedMapData,
  x: number,
  y: number
): boolean {
  return x >= 0 && y >= 0 && x < map.widthPx && y < map.heightPx;
}

export function blockIndexAt(
  map: FixedMapData,
  x: number,
  y: number
): number | null {
  if (!isInsideFixedMap(map, x, y)) return null;
  const bx = Math.floor(x / map.blockSizePx);
  const by = Math.floor(y / map.blockSizePx);
  return by * map.widthBlocks + bx;
}

export function sampleZona(
  map: FixedMapData,
  x: number,
  y: number
): number | null {
  const index = blockIndexAt(map, x, y);
  return index === null ? null : map.zona[index];
}

export function sampleTerrainId(
  map: FixedMapData,
  x: number,
  y: number
): number | null {
  const index = blockIndexAt(map, x, y);
  return index === null ? null : map.terreno[index];
}

export function sampleDensity(
  map: FixedMapData,
  x: number,
  y: number
): number | null {
  const index = blockIndexAt(map, x, y);
  return index === null ? null : map.densidade[index];
}

export function sampleHeight(
  map: FixedMapData,
  x: number,
  y: number
): number | null {
  const index = blockIndexAt(map, x, y);
  return index === null ? null : map.altura[index];
}

export function getTerrainEntry(
  map: FixedMapData,
  terrainId: number
): TerrainMapEntry | undefined {
  return map.catalog.entries.get(terrainId);
}

export function terrainHostsTrees(
  map: FixedMapData,
  terrainId: number | null
): boolean {
  if (terrainId === null) return false;
  return map.catalog.entries.get(terrainId)?.hostsTrees === true;
}

/**
 * Checks the entire canopy circle `(x, y, radiusPx)` against `hostsTrees === false`
 * (and out-of-zone / ravine rules) so no tree or bush canopy ever overhangs water or beach.
 */
export function isCanopyCircleAllowedOnFixedMap(
  map: FixedMapData,
  x: number,
  y: number,
  radiusPx: number
): boolean {
  if (!isInsideFixedMap(map, x, y)) return false;
  const r = Math.max(0, radiusPx);
  const minBx = Math.max(0, Math.floor((x - r) / map.blockSizePx));
  const maxBx = Math.min(map.widthBlocks - 1, Math.floor((x + r) / map.blockSizePx));
  const minBy = Math.max(0, Math.floor((y - r) / map.blockSizePx));
  const maxBy = Math.min(map.heightBlocks - 1, Math.floor((y + r) / map.blockSizePx));
  const r2 = r * r;

  for (let by = minBy; by <= maxBy; by++) {
    const cy0 = by * map.blockSizePx;
    const cy1 = cy0 + map.blockSizePx;
    const closestY = y < cy0 ? cy0 : y > cy1 ? cy1 : y;
    const dy = y - closestY;
    for (let bx = minBx; bx <= maxBx; bx++) {
      const cx0 = bx * map.blockSizePx;
      const cx1 = cx0 + map.blockSizePx;
      const closestX = x < cx0 ? cx0 : x > cx1 ? cx1 : x;
      const dx = x - closestX;
      if (dx * dx + dy * dy > r2) continue;

      const idx = by * map.widthBlocks + bx;
      if (map.zona[idx] !== 1) return false;
      const entry = map.catalog.entries.get(map.terreno[idx]);
      if (!entry || !entry.hostsTrees) return false;
    }
  }
  return true;
}

interface RavineSample {
  distance: number;
  arc: number;
}

function sampleRavine(
  ravine: RavineDef,
  x: number,
  y: number
): RavineSample {
  let bestDistance = Infinity;
  let bestArc = 0;
  for (let i = 0; i < ravine.points.length - 1; i++) {
    const a = ravine.points[i];
    const b = ravine.points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t =
      len2 > 0
        ? Math.max(
            0,
            Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2)
          )
        : 0;
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const distance = Math.hypot(x - px, y - py);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestArc =
        ravine.cumulativePx[i] +
        t * (ravine.cumulativePx[i + 1] - ravine.cumulativePx[i]);
    }
  }
  return { distance: bestDistance, arc: bestArc };
}

/** True when the point falls in a ravine band, including bridge cells. */
export function isInRavine(
  map: FixedMapData,
  x: number,
  y: number
): boolean {
  for (const ravine of map.ravinas) {
    const sample = sampleRavine(ravine, x, y);
    if (sample.distance < ravine.widthPx / 2) return true;
  }
  return false;
}

/** True when the point is inside a ravine band and also on a bridge. */
export function isOnRavineBridge(
  map: FixedMapData,
  x: number,
  y: number
): boolean {
  for (const ravine of map.ravinas) {
    const sample = sampleRavine(ravine, x, y);
    if (sample.distance >= ravine.widthPx / 2) continue;
    for (const bridge of ravine.bridges) {
      if (Math.abs(sample.arc - bridge.arcPx) <= bridge.widthPx / 2) {
        return true;
      }
    }
  }
  return false;
}

export function isRavineBlocking(
  map: FixedMapData,
  x: number,
  y: number
): boolean {
  return isInRavine(map, x, y) && !isOnRavineBridge(map, x, y);
}

/** Zone + terrain + ravine safety net shared by movement and tests. */
export function isFixedMapWalkable(
  map: FixedMapData,
  x: number,
  y: number
): boolean {
  if (!isInsideFixedMap(map, x, y)) return false;
  if (sampleZona(map, x, y) !== 1) return false;
  const terrainId = sampleTerrainId(map, x, y);
  if (terrainId === null) return false;
  const entry = getTerrainEntry(map, terrainId);
  if (!entry || entry.blocks) return false;
  if (isRavineBlocking(map, x, y)) return false;
  return true;
}

function computeSpawn(map: FixedMapData, preferredRadiusPx: number): FixedMapSpawn {
  const fuselage = map.vehicleParts.find((part) => part.type === 'fus');
  if (!fuselage) {
    return { x: map.widthPx / 2, y: map.heightPx / 2, facingAngle: 0 };
  }
  const angles = 72;
  for (let ring = 1; ring <= 4; ring++) {
    const radius = preferredRadiusPx * ring;
    for (let i = 0; i < angles; i++) {
      const angle = (i / angles) * Math.PI * 2;
      const x = fuselage.x + Math.cos(angle) * radius;
      const y = fuselage.y + Math.sin(angle) * radius;
      if (isFixedMapWalkable(map, x, y)) {
        return { x, y, facingAngle: fuselage.angle };
      }
    }
  }
  return {
    x: fuselage.x,
    y: fuselage.y,
    facingAngle: fuselage.angle,
  };
}
