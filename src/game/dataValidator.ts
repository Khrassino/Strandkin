import { BodyType, isValidBodyType } from './characterBody';
import {
  isValidPropSpriteId,
  PropLayerKind,
  PropSpriteId,
} from './propSprites';
import { LocaleId } from '../i18n/texts';
import type { FixedMapData, TerrainMapCatalog } from './mapValidator';

export interface LocalizedText {
  'pt-BR': string;
  en: string;
}

export interface SkinToneStop {
  position: number;
  base: string;
  light: string;
  midShadow: string;
  deepShadow: string;
}

export type HairCategoryId = 'none' | 'straight' | 'coily' | 'wavy';
export type HairGrowthStageId = 'shaved' | 'short' | 'medium' | 'long';
export type FacialHairRenderKind =
  | 'none'
  | 'stubble'
  | 'mustache'
  | 'goatee'
  | 'short_beard'
  | 'full_beard';

export interface HairGrowthStageDef {
  id: HairGrowthStageId;
  label: LocalizedText;
}

export interface HairTypeOptionDef {
  id: string;
  number: number;
  label: LocalizedText;
}

export interface HairCategoryDef {
  id: HairCategoryId;
  label: LocalizedText;
  types: HairTypeOptionDef[];
}

export interface HairColorDef {
  id: string;
  hex: string;
  shadowHex: string;
  highlightHex: string;
  label: LocalizedText;
}

export interface FacialHairStyleDef {
  id: string;
  renderKind: FacialHairRenderKind;
  label: LocalizedText;
}

export type AccessorySlotId = 'glasses' | 'hat' | 'scarf' | 'gloves';

export interface AccessoryVariationDef {
  id: string;
  number: number;
  label: LocalizedText;
}

export interface AccessorySlotDef {
  id: AccessorySlotId;
  label: LocalizedText;
  variations: AccessoryVariationDef[];
}

export interface ClothingColorDef {
  id: string;
  hex: string;
  label: LocalizedText;
}

export interface ClothingVariationDef {
  id: string;
  number: number;
  pointCost: number;
  label: LocalizedText;
}

export interface ClothingCategoryDef {
  id: string;
  label: LocalizedText;
  variations: ClothingVariationDef[];
}

export interface AppearanceDataCatalog {
  skinTone: {
    min: number;
    max: number;
    default: number;
    stops: SkinToneStop[];
  };
  hair: {
    defaultCategoryId: HairCategoryId;
    defaultTypeNumber: number;
    defaultColorId: string;
    growthStages: HairGrowthStageDef[];
    categories: HairCategoryDef[];
    colors: HairColorDef[];
  };
  facialHair: {
    availableForBodyTypes: BodyType[];
    defaultStyleId: string;
    styles: FacialHairStyleDef[];
  };
  accessories: {
    defaultEquipped: string[];
    slots: AccessorySlotDef[];
  };
  clothingTypes: {
    defaultCategoryId: string;
    defaultVariationId: string;
    defaultColorId: string;
    clothingSlotEmptyByDefault: true;
    colors: ClothingColorDef[];
    categories: ClothingCategoryDef[];
  };
}

export type TraitCategory = 'positive' | 'negative';

export interface TraitDef {
  id: string;
  category: TraitCategory;
  points: number;
  label: LocalizedText;
  description: LocalizedText;
  opposites: string[];
  flags: Record<string, PresetFlagValue>;
}

export interface TraitsDataCatalog {
  initialPoints: number;
  traits: TraitDef[];
}

export type PresetFlagValue = boolean | number | string;

export interface PresetExtraOptionDef {
  id: string;
  label: LocalizedText;
  flags: Record<string, PresetFlagValue>;
}

export interface PresetExtraConfigDef {
  originLabel: LocalizedText;
  summary: LocalizedText;
  options: PresetExtraOptionDef[];
}

export interface IdentityPresetDef {
  id: string;
  label: LocalizedText;
  story: LocalizedText;
  objective: LocalizedText;
  extraConfig: PresetExtraConfigDef;
  flags: Record<string, PresetFlagValue>;
}

export interface PresetsDataCatalog {
  defaultPresetId: string;
  presets: IdentityPresetDef[];
}

export interface RectObstacleDef {
  id: string;
  kind: 'rect';
  label: LocalizedText;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  stroke: string;
}

export interface CircleObstacleDef {
  id: string;
  kind: 'circle';
  label: LocalizedText;
  x: number;
  y: number;
  radius: number;
  color: string;
  stroke: string;
}

export type ZoneObstacleDef = RectObstacleDef | CircleObstacleDef;

export type TreeVariantId =
  | 'forest_pine'
  | 'olive_pine'
  | 'spruce_teal'
  | 'sage_conifer'
  | 'emerald_pine';

export type ShrubSpeciesId =
  | 'dwarf_birch'
  | 'willow'
  | 'juniper'
  | 'bilberry'
  | 'cranberry';

export type TreeSeasonId =
  | 'spring'
  | 'summer'
  | 'autumn'
  | 'winter'
  | 'winter_snow';

export type TreeSnowCover = 'partial' | 'heavy' | 'almost_full' | 'full';

export const TREE_SNOW_COVERS: readonly TreeSnowCover[] = [
  'partial',
  'heavy',
  'almost_full',
  'full',
];

export interface ZoneTreeDef {
  id: string;
  variant: TreeVariantId;
  /** Optional boreal shrub / ground-carpet species for non-tree elements. */
  species?: ShrubSpeciesId;
  x: number;
  y: number;
  /** Collision radius of the trunk, in world pixels. Canopies never collide. */
  trunkRadius: number;
  /** Visual canopy diameter in pixels. Falls back to `canopyRadius` (legacy). */
  canopyDiameter?: number;
  /** Visual trunk diameter in pixels. Falls back to `trunkRadius` (legacy). */
  trunkDiameter?: number;
  /** Legacy visual diameter field; kept so authored content stays compatible. */
  canopyRadius: number;
  seed: number;
  rotation: number;
  winterBare: boolean;
  snowCover?: TreeSnowCover;
  kind?: 'tree' | 'bush';
  blocksMovement?: boolean;
  /** 0..1 threshold used to nest density multipliers without regenerating. */
  densityRank?: number;
  source?: 'authored' | 'generated';
  /** Explicit exception to the generated spacing rule (test fixtures). */
  exception?: boolean;
}

export interface ZonePropDef {
  id: string;
  sprite: PropSpriteId;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  layer: PropLayerKind;
  seasonSprites?: Partial<Record<TreeSeasonId, PropSpriteId>>;
}

export interface ZoneSeasonGroundPaletteDef {
  base: string;
  accent: string;
  moss: string;
  soil: string;
  litter: string;
  snow: string;
}

/**
 * Optional procedural layer for a zone. Authored trees/props/obstacles remain
 * valid and are merged on top of the generated chunks; generated content only
 * appears outside `authoredRadius` around the spawn.
 */
export interface ZoneGeneratorDef {
  seed: number;
  chunkSize: number;
  tileSize: number;
  clearingRadius: number;
  authoredRadius: number;
  treesPerChunk: number;
  propsPerChunk: number;
  seasonPalettes: Record<TreeSeasonId, ZoneSeasonGroundPaletteDef>;
  snowCover: Partial<Record<TreeSeasonId, number>>;
}

export interface ZoneDef {
  id: string;
  name: LocalizedText;
  width: number;
  height: number;
  defaultSeason: TreeSeasonId;
  spawn: {
    x: number;
    y: number;
    facingAngle: number;
  };
  playerCollisionRadius: number;
  palette: {
    ground: string;
    groundAccent: string;
    grid: string;
    border: string;
  };
  obstacles: ZoneObstacleDef[];
  trees: ZoneTreeDef[];
  props: ZonePropDef[];
  generator?: ZoneGeneratorDef;
  /** When present, terrain comes from `data/maps/<mapId>` instead of noise. */
  mapId?: string;
}

export interface ZonesDataCatalog {
  defaultZoneId: string;
  zones: ZoneDef[];
}

export type InteractiveObjectKind = 'pickup' | 'container' | 'examinable';

export type InteractiveItemCategory =
  | 'water'
  | 'food'
  | 'medical'
  | 'tool'
  | 'light'
  | 'fuel'
  | 'material'
  | 'document'
  | 'clothing'
  | 'equipment';

export type EquipmentSlotId =
  | 'head'
  | 'glasses'
  | 'scarf'
  | 'torso'
  | 'hands'
  | 'legs'
  | 'feet'
  | 'backpack';

export const EQUIPMENT_SLOT_IDS: readonly EquipmentSlotId[] = [
  'head',
  'glasses',
  'scarf',
  'torso',
  'hands',
  'legs',
  'feet',
  'backpack',
];

export interface ItemCompartmentDef {
  id: string;
  label: LocalizedText;
  cols: number;
  rows: number;
  allowedCategories?: InteractiveItemCategory[];
}

export interface InteractionsSearchDefaultsDef {
  baseInspectSec: number;
  defaultItemRevealSec: number;
  emptyContainerSearchSec: number;
  minSearchSec: number;
  pauseOnOutOfRange: boolean;
  pauseOnClose: boolean;
}

export interface InteractionsDefaultsDef {
  pickupRangePx: number;
  containerRangePx: number;
  examinableRangePx: number;
  facingTiebreakEpsilonPx: number;
  search: InteractionsSearchDefaultsDef;
}

export interface InteractiveItemCatalogDef {
  id: string;
  category: InteractiveItemCategory;
  name: LocalizedText;
  description: LocalizedText;
  weightKg: number;
  stackable: boolean;
  /** Optional per-item stack ceiling; falls back to inventory.defaultStackLimit. */
  maxStack?: number;
  /** Optional visual grid footprint width in cells (defaults to 1). */
  gridWidth?: number;
  /** Optional visual grid footprint height in cells (defaults to 1). */
  gridHeight?: number;
  searchRevealSec?: number;
  equipSlot?: EquipmentSlotId;
  compartments?: ItemCompartmentDef[];
}

/**
 * Centralised character inventory limits. Content-owned so balance can change
 * without touching simulation or UI code.
 */
export interface InventoryDataCatalog {
  /** Maximum number of occupied slots in the base character inventory. */
  maxSlots: number;
  /** Maximum total carried weight in kilograms. */
  maxWeightKg: number;
  /** Default maximum quantity per stack for stackable items. */
  defaultStackLimit: number;
  /** Real starter gear equipped on fresh runs. */
  startingEquipped?: Partial<Record<EquipmentSlotId, string>>;
}

export interface LootTableEntryDef {
  itemId: string;
  minQty: number;
  maxQty: number;
  chance: number;
}

export interface ObjectTemplateSearchProfileDef {
  searchable: boolean;
  baseDurationSec: number;
  perItemMultiplier: number;
  emptySearchSec: number;
  requiresOpen: boolean;
}

export interface InteractiveObjectTemplateDef {
  id: string;
  type: InteractiveObjectKind;
  label: LocalizedText;
  description: LocalizedText;
  examineText: LocalizedText;
  interactionRangePx?: number;
  initialOpen?: boolean;
  priority?: number;
  visualKind: string;
  defaultLootTableId?: string;
  fixedItemId?: string;
  fixedQuantity?: number;
  searchProfile?: ObjectTemplateSearchProfileDef;
  containerCols?: number;
  containerRows?: number;
}

export interface ExtraWorldObjectDef {
  id: string;
  templateId: string;
  x: number;
  y: number;
  angle?: number;
  lootTableId?: string;
  itemId?: string;
  quantity?: number;
}

export interface InteractionsDataCatalog {
  defaults: InteractionsDefaultsDef;
  items: Record<string, InteractiveItemCatalogDef>;
  lootTables: Record<string, LootTableEntryDef[]>;
  objectTemplates: Record<string, InteractiveObjectTemplateDef>;
  extraWorldObjects: Record<string, ExtraWorldObjectDef[]>;
}

export interface ContentRegistry {
  appearance: AppearanceDataCatalog;
  traits: TraitsDataCatalog;
  presets: PresetsDataCatalog;
  zones: ZonesDataCatalog;
  vegetation: VegetationCatalog;
  collision: CollisionCatalog;
  terrainDensity: TerrainDensityCatalog;
  movement: MovementCatalog;
  terrainSpeed: TerrainSpeedCatalog;
  terrainMap: TerrainMapCatalog;
  interactions: InteractionsDataCatalog;
  inventory: InventoryDataCatalog;
  /** Fixed maps keyed by `mapId`; empty when no binary fetcher was provided. */
  maps: Record<string, FixedMapData>;
}

export interface ContentValidationErrorPayload {
  file: string;
  field: string;
  message: string;
}

export class ContentValidationError extends Error {
  readonly file: string;
  readonly field: string;

  constructor(file: string, field: string, message: string) {
    super(`[${file}] ${field}: ${message}`);
    this.name = 'ContentValidationError';
    this.file = file;
    this.field = field;
  }

  toPayload(): ContentValidationErrorPayload {
    return {
      file: this.file,
      field: this.field,
      message: this.message,
    };
  }
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const HAIR_CATEGORY_IDS: readonly HairCategoryId[] = [
  'none',
  'straight',
  'coily',
  'wavy',
];
const HAIR_GROWTH_STAGE_IDS: readonly HairGrowthStageId[] = [
  'shaved',
  'short',
  'medium',
  'long',
];
const FACIAL_HAIR_RENDER_KINDS: readonly FacialHairRenderKind[] = [
  'none',
  'stubble',
  'mustache',
  'goatee',
  'short_beard',
  'full_beard',
];
const ACCESSORY_SLOT_IDS: readonly AccessorySlotId[] = [
  'glasses',
  'hat',
  'scarf',
  'gloves',
];
const TREE_VARIANT_IDS: readonly TreeVariantId[] = [
  'forest_pine',
  'olive_pine',
  'spruce_teal',
  'sage_conifer',
  'emerald_pine',
];
const SHRUB_SPECIES_IDS: readonly ShrubSpeciesId[] = [
  'dwarf_birch',
  'willow',
  'juniper',
  'bilberry',
  'cranberry',
];
const TREE_SEASON_IDS: readonly TreeSeasonId[] = [
  'spring',
  'summer',
  'autumn',
  'winter',
  'winter_snow',
];

export function isTreeSeasonId(value: unknown): value is TreeSeasonId {
  return typeof value === 'string' && (TREE_SEASON_IDS as readonly string[]).includes(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertObject(file: string, field: string, value: unknown): Record<string, unknown> {
  if (!isPlainObject(value)) {
    throw new ContentValidationError(file, field, 'Expected a JSON object.');
  }
  return value;
}

function assertNonEmptyString(file: string, field: string, value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ContentValidationError(file, field, 'Expected a non-empty string.');
  }
  return value;
}

function assertHexColor(file: string, field: string, value: unknown): string {
  const str = assertNonEmptyString(file, field, value);
  if (!HEX_COLOR_RE.test(str)) {
    throw new ContentValidationError(file, field, 'Expected a 6-digit hex color (#RRGGBB).');
  }
  return str;
}

function assertFiniteNumber(file: string, field: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ContentValidationError(file, field, 'Expected a finite number.');
  }
  return value;
}

function assertNonEmptyArray(file: string, field: string, value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ContentValidationError(file, field, 'Expected a non-empty array.');
  }
  return value;
}

function assertLocalizedText(file: string, field: string, value: unknown): LocalizedText {
  const obj = assertObject(file, field, value);
  return {
    'pt-BR': assertNonEmptyString(file, `${field}.pt-BR`, obj['pt-BR']),
    en: assertNonEmptyString(file, `${field}.en`, obj.en),
  };
}

export function getLocalizedText(text: LocalizedText, locale: LocaleId): string {
  return text[locale] || text['pt-BR'];
}

export function parseJsonSafe(file: string, rawText: string): unknown {
  try {
    return JSON.parse(rawText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Syntax error';
    throw new ContentValidationError(file, '(root)', `Invalid JSON syntax: ${detail}`);
  }
}

export function validateAppearanceCatalog(
  raw: unknown,
  file = 'data/appearance.json'
): AppearanceDataCatalog {
  const root = assertObject(file, '(root)', raw);

  // 1. skinTone
  const skinToneRaw = assertObject(file, 'skinTone', root.skinTone);
  const skinMin = assertFiniteNumber(file, 'skinTone.min', skinToneRaw.min);
  const skinMax = assertFiniteNumber(file, 'skinTone.max', skinToneRaw.max);
  if (skinMax <= skinMin) {
    throw new ContentValidationError(file, 'skinTone.max', 'Must be greater than skinTone.min.');
  }
  const skinDefault = assertFiniteNumber(file, 'skinTone.default', skinToneRaw.default);
  if (skinDefault < skinMin || skinDefault > skinMax) {
    throw new ContentValidationError(
      file,
      'skinTone.default',
      `Must be between ${skinMin} and ${skinMax}.`
    );
  }
  const stopsRaw = assertNonEmptyArray(file, 'skinTone.stops', skinToneRaw.stops);
  if (stopsRaw.length < 2) {
    throw new ContentValidationError(
      file,
      'skinTone.stops',
      'Must contain at least 2 color stops for a continuous scale.'
    );
  }
  const stops: SkinToneStop[] = stopsRaw.map((entry, idx) => {
    const s = assertObject(file, `skinTone.stops[${idx}]`, entry);
    const position = assertFiniteNumber(file, `skinTone.stops[${idx}].position`, s.position);
    if (position < skinMin || position > skinMax) {
      throw new ContentValidationError(
        file,
        `skinTone.stops[${idx}].position`,
        `Position must be within [${skinMin}, ${skinMax}].`
      );
    }
    if (idx > 0) {
      const prevPos = (stopsRaw[idx - 1] as { position: number }).position;
      if (position <= prevPos) {
        throw new ContentValidationError(
          file,
          `skinTone.stops[${idx}].position`,
          'Color stops must be sorted in strictly ascending order.'
        );
      }
    }
    return {
      position,
      base: assertHexColor(file, `skinTone.stops[${idx}].base`, s.base),
      light: assertHexColor(file, `skinTone.stops[${idx}].light`, s.light),
      midShadow: assertHexColor(file, `skinTone.stops[${idx}].midShadow`, s.midShadow),
      deepShadow: assertHexColor(file, `skinTone.stops[${idx}].deepShadow`, s.deepShadow),
    };
  });

  // 2. hair
  const hairRaw = assertObject(file, 'hair', root.hair);
  const hairDefaultCategoryId = assertNonEmptyString(
    file,
    'hair.defaultCategoryId',
    hairRaw.defaultCategoryId
  ) as HairCategoryId;
  const hairDefaultTypeNumber = assertFiniteNumber(
    file,
    'hair.defaultTypeNumber',
    hairRaw.defaultTypeNumber
  );
  if (!Number.isInteger(hairDefaultTypeNumber) || hairDefaultTypeNumber < 1 || hairDefaultTypeNumber > 8) {
    throw new ContentValidationError(
      file,
      'hair.defaultTypeNumber',
      'Must be an integer between 1 and 8.'
    );
  }
  const hairDefaultColorId = assertNonEmptyString(
    file,
    'hair.defaultColorId',
    hairRaw.defaultColorId
  );

  const stagesRaw = assertNonEmptyArray(file, 'hair.growthStages', hairRaw.growthStages);
  const stageIds = new Set<HairGrowthStageId>();
  const growthStages: HairGrowthStageDef[] = stagesRaw.map((entry, idx) => {
    const obj = assertObject(file, `hair.growthStages[${idx}]`, entry);
    const id = assertNonEmptyString(
      file,
      `hair.growthStages[${idx}].id`,
      obj.id
    ) as HairGrowthStageId;
    if (!HAIR_GROWTH_STAGE_IDS.includes(id)) {
      throw new ContentValidationError(
        file,
        `hair.growthStages[${idx}].id`,
        `Invalid growth stage "${id}".`
      );
    }
    stageIds.add(id);
    return {
      id,
      label: assertLocalizedText(file, `hair.growthStages[${idx}].label`, obj.label),
    };
  });
  for (const requiredStage of HAIR_GROWTH_STAGE_IDS) {
    if (!stageIds.has(requiredStage)) {
      throw new ContentValidationError(
        file,
        'hair.growthStages',
        `Missing growth stage "${requiredStage}".`
      );
    }
  }

  const hairCatsRaw = assertNonEmptyArray(file, 'hair.categories', hairRaw.categories);
  const hairCatIds = new Set<HairCategoryId>();
  const hairCategories: HairCategoryDef[] = hairCatsRaw.map((entry, idx) => {
    const obj = assertObject(file, `hair.categories[${idx}]`, entry);
    const id = assertNonEmptyString(
      file,
      `hair.categories[${idx}].id`,
      obj.id
    ) as HairCategoryId;
    if (!HAIR_CATEGORY_IDS.includes(id)) {
      throw new ContentValidationError(
        file,
        `hair.categories[${idx}].id`,
        `Unsupported hair category "${id}".`
      );
    }
    if (hairCatIds.has(id)) {
      throw new ContentValidationError(
        file,
        `hair.categories[${idx}].id`,
        `Duplicate hair category "${id}".`
      );
    }
    hairCatIds.add(id);

    const typesRaw = assertNonEmptyArray(
      file,
      `hair.categories[${idx}].types`,
      obj.types
    );
    if (typesRaw.length !== 8) {
      throw new ContentValidationError(
        file,
        `hair.categories[${idx}].types`,
        'Each hair category must define exactly 8 hair types (1 to 8).'
      );
    }
    const typeNums = new Set<number>();
    const types: HairTypeOptionDef[] = typesRaw.map((tEntry, tIdx) => {
      const tField = `hair.categories[${idx}].types[${tIdx}]`;
      const tObj = assertObject(file, tField, tEntry);
      const tId = assertNonEmptyString(file, `${tField}.id`, tObj.id);
      const num = assertFiniteNumber(file, `${tField}.number`, tObj.number);
      if (!Number.isInteger(num) || num < 1 || num > 8 || typeNums.has(num)) {
        throw new ContentValidationError(
          file,
          `${tField}.number`,
          'Hair type number must be a unique integer from 1 to 8.'
        );
      }
      typeNums.add(num);
      return {
        id: tId,
        number: num,
        label: assertLocalizedText(file, `${tField}.label`, tObj.label),
      };
    });

    return {
      id,
      label: assertLocalizedText(file, `hair.categories[${idx}].label`, obj.label),
      types,
    };
  });
  for (const requiredCat of HAIR_CATEGORY_IDS) {
    if (!hairCatIds.has(requiredCat)) {
      throw new ContentValidationError(
        file,
        'hair.categories',
        `Missing required hair category "${requiredCat}".`
      );
    }
  }
  if (!hairCatIds.has(hairDefaultCategoryId)) {
    throw new ContentValidationError(
      file,
      'hair.defaultCategoryId',
      `References unknown hair category "${hairDefaultCategoryId}".`
    );
  }

  const hairColorsRaw = assertNonEmptyArray(file, 'hair.colors', hairRaw.colors);
  const hairColorIds = new Set<string>();
  const hairColors: HairColorDef[] = hairColorsRaw.map((entry, idx) => {
    const obj = assertObject(file, `hair.colors[${idx}]`, entry);
    const id = assertNonEmptyString(file, `hair.colors[${idx}].id`, obj.id);
    if (hairColorIds.has(id)) {
      throw new ContentValidationError(file, `hair.colors[${idx}].id`, `Duplicate id "${id}".`);
    }
    hairColorIds.add(id);
    return {
      id,
      hex: assertHexColor(file, `hair.colors[${idx}].hex`, obj.hex),
      shadowHex: assertHexColor(file, `hair.colors[${idx}].shadowHex`, obj.shadowHex),
      highlightHex: assertHexColor(file, `hair.colors[${idx}].highlightHex`, obj.highlightHex),
      label: assertLocalizedText(file, `hair.colors[${idx}].label`, obj.label),
    };
  });
  if (!hairColorIds.has(hairDefaultColorId)) {
    throw new ContentValidationError(
      file,
      'hair.defaultColorId',
      `References unknown hair color "${hairDefaultColorId}".`
    );
  }

  // 3. facialHair
  const facialRaw = assertObject(file, 'facialHair', root.facialHair);
  const availableRaw = assertNonEmptyArray(
    file,
    'facialHair.availableForBodyTypes',
    facialRaw.availableForBodyTypes
  );
  const availableForBodyTypes: BodyType[] = availableRaw.map((bt, idx) => {
    if (!isValidBodyType(bt)) {
      throw new ContentValidationError(
        file,
        `facialHair.availableForBodyTypes[${idx}]`,
        'Expected "male" or "female".'
      );
    }
    return bt;
  });
  if (!availableForBodyTypes.includes('male') || !availableForBodyTypes.includes('female')) {
    throw new ContentValidationError(
      file,
      'facialHair.availableForBodyTypes',
      'Facial hair must be available for both "male" and "female" body models.'
    );
  }
  const facialDefaultStyleId = assertNonEmptyString(
    file,
    'facialHair.defaultStyleId',
    facialRaw.defaultStyleId
  );
  const facialStylesRaw = assertNonEmptyArray(file, 'facialHair.styles', facialRaw.styles);
  const facialStyleIds = new Set<string>();
  const facialStyles: FacialHairStyleDef[] = facialStylesRaw.map((entry, idx) => {
    const obj = assertObject(file, `facialHair.styles[${idx}]`, entry);
    const id = assertNonEmptyString(file, `facialHair.styles[${idx}].id`, obj.id);
    if (facialStyleIds.has(id)) {
      throw new ContentValidationError(
        file,
        `facialHair.styles[${idx}].id`,
        `Duplicate id "${id}".`
      );
    }
    facialStyleIds.add(id);
    const renderKind = assertNonEmptyString(
      file,
      `facialHair.styles[${idx}].renderKind`,
      obj.renderKind
    ) as FacialHairRenderKind;
    if (!FACIAL_HAIR_RENDER_KINDS.includes(renderKind)) {
      throw new ContentValidationError(
        file,
        `facialHair.styles[${idx}].renderKind`,
        `Unsupported facial hair renderKind "${renderKind}".`
      );
    }
    return {
      id,
      renderKind,
      label: assertLocalizedText(file, `facialHair.styles[${idx}].label`, obj.label),
    };
  });
  if (!facialStyleIds.has(facialDefaultStyleId)) {
    throw new ContentValidationError(
      file,
      'facialHair.defaultStyleId',
      `References unknown facial hair style "${facialDefaultStyleId}".`
    );
  }

  // 4. accessories
  const accRaw = assertObject(file, 'accessories', root.accessories);
  if (!Array.isArray(accRaw.defaultEquipped) || accRaw.defaultEquipped.length !== 0) {
    throw new ContentValidationError(
      file,
      'accessories.defaultEquipped',
      'Accessories list must start empty ([]) by default.'
    );
  }
  const slotsRaw = assertNonEmptyArray(file, 'accessories.slots', accRaw.slots);
  const slotIds = new Set<AccessorySlotId>();
  const slots: AccessorySlotDef[] = slotsRaw.map((entry, idx) => {
    const obj = assertObject(file, `accessories.slots[${idx}]`, entry);
    const id = assertNonEmptyString(
      file,
      `accessories.slots[${idx}].id`,
      obj.id
    ) as AccessorySlotId;
    if (!ACCESSORY_SLOT_IDS.includes(id)) {
      throw new ContentValidationError(
        file,
        `accessories.slots[${idx}].id`,
        `Invalid accessory slot "${id}".`
      );
    }
    if (slotIds.has(id)) {
      throw new ContentValidationError(
        file,
        `accessories.slots[${idx}].id`,
        `Duplicate accessory slot "${id}".`
      );
    }
    slotIds.add(id);

    const varsRaw = assertNonEmptyArray(
      file,
      `accessories.slots[${idx}].variations`,
      obj.variations
    );
    if (varsRaw.length !== 8) {
      throw new ContentValidationError(
        file,
        `accessories.slots[${idx}].variations`,
        'Each accessory slot must define exactly 8 variations.'
      );
    }
    const varIds = new Set<string>();
    const variations: AccessoryVariationDef[] = varsRaw.map((vEntry, vIdx) => {
      const vField = `accessories.slots[${idx}].variations[${vIdx}]`;
      const vObj = assertObject(file, vField, vEntry);
      const vId = assertNonEmptyString(file, `${vField}.id`, vObj.id);
      if (varIds.has(vId)) {
        throw new ContentValidationError(file, `${vField}.id`, `Duplicate id "${vId}".`);
      }
      varIds.add(vId);
      const num = assertFiniteNumber(file, `${vField}.number`, vObj.number);
      if (!Number.isInteger(num) || num < 1 || num > 8) {
        throw new ContentValidationError(
          file,
          `${vField}.number`,
          'Variation number must be an integer between 1 and 8.'
        );
      }
      return {
        id: vId,
        number: num,
        label: assertLocalizedText(file, `${vField}.label`, vObj.label),
      };
    });

    return {
      id,
      label: assertLocalizedText(file, `accessories.slots[${idx}].label`, obj.label),
      variations,
    };
  });
  for (const requiredSlot of ACCESSORY_SLOT_IDS) {
    if (!slotIds.has(requiredSlot)) {
      throw new ContentValidationError(
        file,
        'accessories.slots',
        `Missing required accessory slot "${requiredSlot}".`
      );
    }
  }

  // 5. clothingTypes
  const clothRaw = assertObject(file, 'clothingTypes', root.clothingTypes);
  const defaultCategoryId = assertNonEmptyString(
    file,
    'clothingTypes.defaultCategoryId',
    clothRaw.defaultCategoryId
  );
  const defaultVariationId = assertNonEmptyString(
    file,
    'clothingTypes.defaultVariationId',
    clothRaw.defaultVariationId
  );
  const defaultColorId = assertNonEmptyString(
    file,
    'clothingTypes.defaultColorId',
    clothRaw.defaultColorId
  );
  if (clothRaw.clothingSlotEmptyByDefault !== true) {
    throw new ContentValidationError(
      file,
      'clothingTypes.clothingSlotEmptyByDefault',
      'Must be true so the clothing slot exists as empty initially.'
    );
  }

  const clothColorsRaw = assertNonEmptyArray(file, 'clothingTypes.colors', clothRaw.colors);
  const clothColorIds = new Set<string>();
  const clothingColors: ClothingColorDef[] = clothColorsRaw.map((entry, idx) => {
    const obj = assertObject(file, `clothingTypes.colors[${idx}]`, entry);
    const id = assertNonEmptyString(file, `clothingTypes.colors[${idx}].id`, obj.id);
    if (clothColorIds.has(id)) {
      throw new ContentValidationError(
        file,
        `clothingTypes.colors[${idx}].id`,
        `Duplicate clothing color "${id}".`
      );
    }
    clothColorIds.add(id);
    return {
      id,
      hex: assertHexColor(file, `clothingTypes.colors[${idx}].hex`, obj.hex),
      label: assertLocalizedText(file, `clothingTypes.colors[${idx}].label`, obj.label),
    };
  });
  if (!clothColorIds.has(defaultColorId)) {
    throw new ContentValidationError(
      file,
      'clothingTypes.defaultColorId',
      `References unknown clothing color "${defaultColorId}".`
    );
  }

  const catsRaw = assertNonEmptyArray(file, 'clothingTypes.categories', clothRaw.categories);
  const catIds = new Set<string>();
  const allVariationIds = new Set<string>();
  const categories: ClothingCategoryDef[] = catsRaw.map((entry, idx) => {
    const obj = assertObject(file, `clothingTypes.categories[${idx}]`, entry);
    const id = assertNonEmptyString(file, `clothingTypes.categories[${idx}].id`, obj.id);
    if (catIds.has(id)) {
      throw new ContentValidationError(
        file,
        `clothingTypes.categories[${idx}].id`,
        `Duplicate id "${id}".`
      );
    }
    catIds.add(id);

    const varsRaw = assertNonEmptyArray(
      file,
      `clothingTypes.categories[${idx}].variations`,
      obj.variations
    );
    if (varsRaw.length !== 8) {
      throw new ContentValidationError(
        file,
        `clothingTypes.categories[${idx}].variations`,
        'Each clothing category must define exactly 8 variations.'
      );
    }
    const variations: ClothingVariationDef[] = varsRaw.map((vEntry, vIdx) => {
      const vField = `clothingTypes.categories[${idx}].variations[${vIdx}]`;
      const vObj = assertObject(file, vField, vEntry);
      const vId = assertNonEmptyString(file, `${vField}.id`, vObj.id);
      if (allVariationIds.has(vId)) {
        throw new ContentValidationError(file, `${vField}.id`, `Duplicate id "${vId}".`);
      }
      allVariationIds.add(vId);
      const num = assertFiniteNumber(file, `${vField}.number`, vObj.number);
      if (!Number.isInteger(num) || num < 1 || num > 8) {
        throw new ContentValidationError(
          file,
          `${vField}.number`,
          'Variation number must be an integer between 1 and 8.'
        );
      }
      const pointCost = assertFiniteNumber(file, `${vField}.pointCost`, vObj.pointCost);
      if (!Number.isInteger(pointCost) || pointCost > 0) {
        throw new ContentValidationError(
          file,
          `${vField}.pointCost`,
          'Clothing pointCost must be an integer <= 0.'
        );
      }
      return {
        id: vId,
        number: num,
        pointCost,
        label: assertLocalizedText(file, `${vField}.label`, vObj.label),
      };
    });

    return {
      id,
      label: assertLocalizedText(file, `clothingTypes.categories[${idx}].label`, obj.label),
      variations,
    };
  });
  if (!catIds.has(defaultCategoryId)) {
    throw new ContentValidationError(
      file,
      'clothingTypes.defaultCategoryId',
      `References unknown clothing category "${defaultCategoryId}".`
    );
  }
  if (!allVariationIds.has(defaultVariationId)) {
    throw new ContentValidationError(
      file,
      'clothingTypes.defaultVariationId',
      `References unknown clothing variation "${defaultVariationId}".`
    );
  }

  return {
    skinTone: {
      min: skinMin,
      max: skinMax,
      default: skinDefault,
      stops,
    },
    hair: {
      defaultCategoryId: hairDefaultCategoryId,
      defaultTypeNumber: hairDefaultTypeNumber,
      defaultColorId: hairDefaultColorId,
      growthStages,
      categories: hairCategories,
      colors: hairColors,
    },
    facialHair: {
      availableForBodyTypes,
      defaultStyleId: facialDefaultStyleId,
      styles: facialStyles,
    },
    accessories: {
      defaultEquipped: [],
      slots,
    },
    clothingTypes: {
      defaultCategoryId,
      defaultVariationId,
      defaultColorId,
      clothingSlotEmptyByDefault: true,
      colors: clothingColors,
      categories,
    },
  };
}

function validateFlagMap(
  file: string,
  field: string,
  rawFlags: unknown
): Record<string, PresetFlagValue> {
  const flagsObj = assertObject(file, field, rawFlags);
  const flagKeys = Object.keys(flagsObj);
  if (flagKeys.length === 0) {
    throw new ContentValidationError(file, field, 'Must define at least one flag.');
  }
  const cleanFlags: Record<string, PresetFlagValue> = {};
  for (const key of flagKeys) {
    const val = flagsObj[key];
    if (
      typeof val !== 'boolean' &&
      typeof val !== 'string' &&
      (typeof val !== 'number' || !Number.isFinite(val))
    ) {
      throw new ContentValidationError(
        file,
        `${field}.${key}`,
        'Flag value must be a boolean, finite number, or string.'
      );
    }
    cleanFlags[key] = val;
  }
  return cleanFlags;
}

export function validateTraitsCatalog(
  raw: unknown,
  file = 'data/traits.json'
): TraitsDataCatalog {
  const root = assertObject(file, '(root)', raw);
  const initialPoints = assertFiniteNumber(file, 'initialPoints', root.initialPoints);
  if (!Number.isInteger(initialPoints)) {
    throw new ContentValidationError(file, 'initialPoints', 'Must be an integer.');
  }

  const traitsRaw = assertNonEmptyArray(file, 'traits', root.traits);
  const ids = new Set<string>();
  const traits: TraitDef[] = traitsRaw.map((entry, idx) => {
    const obj = assertObject(file, `traits[${idx}]`, entry);
    const id = assertNonEmptyString(file, `traits[${idx}].id`, obj.id);
    if (ids.has(id)) {
      throw new ContentValidationError(file, `traits[${idx}].id`, `Duplicate trait id "${id}".`);
    }
    ids.add(id);

    const category = assertNonEmptyString(file, `traits[${idx}].category`, obj.category);
    if (category !== 'positive' && category !== 'negative') {
      throw new ContentValidationError(
        file,
        `traits[${idx}].category`,
        'Must be "positive" or "negative".'
      );
    }

    const points = assertFiniteNumber(file, `traits[${idx}].points`, obj.points);
    if (!Number.isInteger(points) || points === 0) {
      throw new ContentValidationError(
        file,
        `traits[${idx}].points`,
        'Must be a non-zero integer.'
      );
    }
    if (category === 'positive' && points > 0) {
      throw new ContentValidationError(
        file,
        `traits[${idx}].points`,
        'Positive traits must cost points (negative point value).'
      );
    }
    if (category === 'negative' && points < 0) {
      throw new ContentValidationError(
        file,
        `traits[${idx}].points`,
        'Negative traits must grant points (positive point value).'
      );
    }

    if (!Array.isArray(obj.opposites)) {
      throw new ContentValidationError(
        file,
        `traits[${idx}].opposites`,
        'Expected an array of opposite trait IDs.'
      );
    }
    const opposites = obj.opposites.map((opp, oppIdx) =>
      assertNonEmptyString(file, `traits[${idx}].opposites[${oppIdx}]`, opp)
    );

    const flags = validateFlagMap(file, `traits[${idx}].flags`, obj.flags);

    return {
      id,
      category,
      points,
      label: assertLocalizedText(file, `traits[${idx}].label`, obj.label),
      description: assertLocalizedText(file, `traits[${idx}].description`, obj.description),
      opposites,
      flags,
    };
  });

  // Verify opposite references exist and are symmetric
  const byId = new Map(traits.map((t) => [t.id, t]));
  traits.forEach((trait, idx) => {
    for (const oppId of trait.opposites) {
      if (oppId === trait.id) {
        throw new ContentValidationError(
          file,
          `traits[${idx}].opposites`,
          `Trait "${trait.id}" cannot list itself as an opposite.`
        );
      }
      const target = byId.get(oppId);
      if (!target) {
        throw new ContentValidationError(
          file,
          `traits[${idx}].opposites`,
          `References unknown trait "${oppId}".`
        );
      }
      if (!target.opposites.includes(trait.id)) {
        throw new ContentValidationError(
          file,
          `traits[${idx}].opposites`,
          `Opposite link between "${trait.id}" and "${oppId}" must be symmetric.`
        );
      }
    }
  });

  return {
    initialPoints,
    traits,
  };
}

export function validatePresetsCatalog(
  raw: unknown,
  file = 'data/presets.json'
): PresetsDataCatalog {
  const root = assertObject(file, '(root)', raw);
  const defaultPresetId = assertNonEmptyString(file, 'defaultPresetId', root.defaultPresetId);
  const presetsRaw = assertNonEmptyArray(file, 'presets', root.presets);

  const ids = new Set<string>();
  const presets: IdentityPresetDef[] = presetsRaw.map((entry, idx) => {
    const obj = assertObject(file, `presets[${idx}]`, entry);
    const id = assertNonEmptyString(file, `presets[${idx}].id`, obj.id);
    if (ids.has(id)) {
      throw new ContentValidationError(file, `presets[${idx}].id`, `Duplicate preset id "${id}".`);
    }
    ids.add(id);

    const extraObj = assertObject(file, `presets[${idx}].extraConfig`, obj.extraConfig);
    const originLabel = assertLocalizedText(
      file,
      `presets[${idx}].extraConfig.originLabel`,
      extraObj.originLabel
    );
    const summary = assertLocalizedText(
      file,
      `presets[${idx}].extraConfig.summary`,
      extraObj.summary
    );
    const optionsRaw = assertNonEmptyArray(
      file,
      `presets[${idx}].extraConfig.options`,
      extraObj.options
    );
    const optIds = new Set<string>();
    const options: PresetExtraOptionDef[] = optionsRaw.map((optEntry, optIdx) => {
      const optField = `presets[${idx}].extraConfig.options[${optIdx}]`;
      const optObj = assertObject(file, optField, optEntry);
      const optId = assertNonEmptyString(file, `${optField}.id`, optObj.id);
      if (optIds.has(optId)) {
        throw new ContentValidationError(
          file,
          `${optField}.id`,
          `Duplicate option id "${optId}".`
        );
      }
      optIds.add(optId);
      return {
        id: optId,
        label: assertLocalizedText(file, `${optField}.label`, optObj.label),
        flags: validateFlagMap(file, `${optField}.flags`, optObj.flags),
      };
    });

    const cleanFlags = validateFlagMap(file, `presets[${idx}].flags`, obj.flags);

    return {
      id,
      label: assertLocalizedText(file, `presets[${idx}].label`, obj.label),
      story: assertLocalizedText(file, `presets[${idx}].story`, obj.story),
      objective: assertLocalizedText(file, `presets[${idx}].objective`, obj.objective),
      extraConfig: {
        originLabel,
        summary,
        options,
      },
      flags: cleanFlags,
    };
  });

  if (!ids.has(defaultPresetId)) {
    throw new ContentValidationError(
      file,
      'defaultPresetId',
      `References unknown preset "${defaultPresetId}".`
    );
  }

  return {
    defaultPresetId,
    presets,
  };
}

function parseZoneGenerator(
  file: string,
  baseField: string,
  raw: unknown
): ZoneGeneratorDef {
  const obj = assertObject(file, baseField, raw);
  const seed = assertFiniteNumber(file, `${baseField}.seed`, obj.seed);
  const chunkSize = assertFiniteNumber(file, `${baseField}.chunkSize`, obj.chunkSize);
  const tileSize = assertFiniteNumber(file, `${baseField}.tileSize`, obj.tileSize);

  if (!Number.isInteger(seed)) {
    throw new ContentValidationError(
      file,
      `${baseField}.seed`,
      'seed must be a 32-bit integer.'
    );
  }
  if (!Number.isInteger(chunkSize)) {
    throw new ContentValidationError(
      file,
      `${baseField}.chunkSize`,
      'chunkSize must be an integer number of pixels.'
    );
  }
  if (!Number.isInteger(tileSize)) {
    throw new ContentValidationError(
      file,
      `${baseField}.tileSize`,
      'tileSize must be an integer number of pixels.'
    );
  }

  if (chunkSize < 128 || chunkSize > 4096) {
    throw new ContentValidationError(
      file,
      `${baseField}.chunkSize`,
      'chunkSize must be between 128 and 4096 px.'
    );
  }
  if (tileSize < 8 || tileSize > 256) {
    throw new ContentValidationError(
      file,
      `${baseField}.tileSize`,
      'tileSize must be between 8 and 256 px.'
    );
  }
  if (chunkSize % tileSize !== 0) {
    throw new ContentValidationError(
      file,
      `${baseField}.tileSize`,
      'chunkSize must be an exact multiple of tileSize.'
    );
  }

  const clearingRadius = assertFiniteNumber(
    file,
    `${baseField}.clearingRadius`,
    obj.clearingRadius
  );
  const authoredRadius = assertFiniteNumber(
    file,
    `${baseField}.authoredRadius`,
    obj.authoredRadius
  );
  if (clearingRadius < 0) {
    throw new ContentValidationError(
      file,
      `${baseField}.clearingRadius`,
      'clearingRadius must be >= 0.'
    );
  }
  if (authoredRadius < clearingRadius) {
    throw new ContentValidationError(
      file,
      `${baseField}.authoredRadius`,
      'authoredRadius must be >= clearingRadius.'
    );
  }

  const treesPerChunk = assertFiniteNumber(
    file,
    `${baseField}.treesPerChunk`,
    obj.treesPerChunk
  );
  const propsPerChunk = assertFiniteNumber(
    file,
    `${baseField}.propsPerChunk`,
    obj.propsPerChunk
  );
  if (!Number.isInteger(treesPerChunk) || treesPerChunk < 0 || treesPerChunk > 200) {
    throw new ContentValidationError(
      file,
      `${baseField}.treesPerChunk`,
      'treesPerChunk must be an integer between 0 and 200.'
    );
  }
  if (!Number.isInteger(propsPerChunk) || propsPerChunk < 0 || propsPerChunk > 500) {
    throw new ContentValidationError(
      file,
      `${baseField}.propsPerChunk`,
      'propsPerChunk must be an integer between 0 and 500.'
    );
  }

  const palettesRaw = assertObject(
    file,
    `${baseField}.seasonPalettes`,
    obj.seasonPalettes
  );
  const seasonPalettes = {} as Record<TreeSeasonId, ZoneSeasonGroundPaletteDef>;
  for (const season of TREE_SEASON_IDS) {
    const paletteField = `${baseField}.seasonPalettes.${season}`;
    const paletteRaw = assertObject(file, paletteField, palettesRaw[season]);
    seasonPalettes[season] = {
      base: assertHexColor(file, `${paletteField}.base`, paletteRaw.base),
      accent: assertHexColor(file, `${paletteField}.accent`, paletteRaw.accent),
      moss: assertHexColor(file, `${paletteField}.moss`, paletteRaw.moss),
      soil: assertHexColor(file, `${paletteField}.soil`, paletteRaw.soil),
      litter: assertHexColor(file, `${paletteField}.litter`, paletteRaw.litter),
      snow: assertHexColor(file, `${paletteField}.snow`, paletteRaw.snow),
    };
  }

  const snowCover: Partial<Record<TreeSeasonId, number>> = {};
  if (obj.snowCover !== undefined) {
    const snowRaw = assertObject(file, `${baseField}.snowCover`, obj.snowCover);
    for (const [seasonKey, snowValue] of Object.entries(snowRaw)) {
      if (!TREE_SEASON_IDS.includes(seasonKey as TreeSeasonId)) {
        throw new ContentValidationError(
          file,
          `${baseField}.snowCover.${seasonKey}`,
          `Unsupported season key "${seasonKey}".`
        );
      }
      const cover = assertFiniteNumber(
        file,
        `${baseField}.snowCover.${seasonKey}`,
        snowValue
      );
      if (cover < 0 || cover > 1) {
        throw new ContentValidationError(
          file,
          `${baseField}.snowCover.${seasonKey}`,
          'Snow cover must be between 0 and 1.'
        );
      }
      snowCover[seasonKey as TreeSeasonId] = cover;
    }
  }

  return {
    seed,
    chunkSize,
    tileSize,
    clearingRadius,
    authoredRadius,
    treesPerChunk,
    propsPerChunk,
    seasonPalettes,
    snowCover,
  };
}

export function validateZonesCatalog(
  raw: unknown,
  file = 'data/zones.json'
): ZonesDataCatalog {
  const root = assertObject(file, '(root)', raw);
  const defaultZoneId = assertNonEmptyString(file, 'defaultZoneId', root.defaultZoneId);
  const zonesRaw = assertNonEmptyArray(file, 'zones', root.zones);

  const zoneIds = new Set<string>();
  const zones: ZoneDef[] = zonesRaw.map((entry, idx) => {
    const obj = assertObject(file, `zones[${idx}]`, entry);
    const id = assertNonEmptyString(file, `zones[${idx}].id`, obj.id);
    if (zoneIds.has(id)) {
      throw new ContentValidationError(file, `zones[${idx}].id`, `Duplicate zone id "${id}".`);
    }
    zoneIds.add(id);

    const width = assertFiniteNumber(file, `zones[${idx}].width`, obj.width);
    const height = assertFiniteNumber(file, `zones[${idx}].height`, obj.height);
    if (width < 400 || height < 400) {
      throw new ContentValidationError(
        file,
        `zones[${idx}].width`,
        'Zone dimensions must be at least 400x400.'
      );
    }

    const defaultSeason = (
      obj.defaultSeason === undefined ? 'summer' : obj.defaultSeason
    ) as TreeSeasonId;
    if (typeof defaultSeason !== 'string' || !TREE_SEASON_IDS.includes(defaultSeason)) {
      throw new ContentValidationError(
        file,
        `zones[${idx}].defaultSeason`,
        `Unsupported season "${String(obj.defaultSeason)}".`
      );
    }

    const spawnRaw = assertObject(file, `zones[${idx}].spawn`, obj.spawn);
    const spawnX = assertFiniteNumber(file, `zones[${idx}].spawn.x`, spawnRaw.x);
    const spawnY = assertFiniteNumber(file, `zones[${idx}].spawn.y`, spawnRaw.y);
    const facingAngle = assertFiniteNumber(
      file,
      `zones[${idx}].spawn.facingAngle`,
      spawnRaw.facingAngle
    );
    if (spawnX < 0 || spawnX > width) {
      throw new ContentValidationError(
        file,
        `zones[${idx}].spawn.x`,
        `Spawn x (${spawnX}) must be within [0, ${width}].`
      );
    }
    if (spawnY < 0 || spawnY > height) {
      throw new ContentValidationError(
        file,
        `zones[${idx}].spawn.y`,
        `Spawn y (${spawnY}) must be within [0, ${height}].`
      );
    }

    const playerCollisionRadius = assertFiniteNumber(
      file,
      `zones[${idx}].playerCollisionRadius`,
      obj.playerCollisionRadius
    );
    if (playerCollisionRadius <= 4) {
      throw new ContentValidationError(
        file,
        `zones[${idx}].playerCollisionRadius`,
        'Must be greater than 4.'
      );
    }

    const paletteRaw = assertObject(file, `zones[${idx}].palette`, obj.palette);
    const palette = {
      ground: assertHexColor(file, `zones[${idx}].palette.ground`, paletteRaw.ground),
      groundAccent: assertHexColor(
        file,
        `zones[${idx}].palette.groundAccent`,
        paletteRaw.groundAccent
      ),
      grid: assertHexColor(file, `zones[${idx}].palette.grid`, paletteRaw.grid),
      border: assertHexColor(file, `zones[${idx}].palette.border`, paletteRaw.border),
    };

    if (!Array.isArray(obj.obstacles)) {
      throw new ContentValidationError(
        file,
        `zones[${idx}].obstacles`,
        'Expected an array of obstacles.'
      );
    }

    const obstacleIds = new Set<string>();
    const obstacles: ZoneObstacleDef[] = obj.obstacles.map((obsEntry, obsIdx) => {
      const obsField = `zones[${idx}].obstacles[${obsIdx}]`;
      const obs = assertObject(file, obsField, obsEntry);
      const obsId = assertNonEmptyString(file, `${obsField}.id`, obs.id);
      if (obstacleIds.has(obsId)) {
        throw new ContentValidationError(file, `${obsField}.id`, `Duplicate obstacle id "${obsId}".`);
      }
      obstacleIds.add(obsId);

      const kind = assertNonEmptyString(file, `${obsField}.kind`, obs.kind);
      const label = assertLocalizedText(file, `${obsField}.label`, obs.label);
      const x = assertFiniteNumber(file, `${obsField}.x`, obs.x);
      const y = assertFiniteNumber(file, `${obsField}.y`, obs.y);
      const color = assertHexColor(file, `${obsField}.color`, obs.color);
      const stroke = assertHexColor(file, `${obsField}.stroke`, obs.stroke);

      if (kind === 'rect') {
        const oWidth = assertFiniteNumber(file, `${obsField}.width`, obs.width);
        const oHeight = assertFiniteNumber(file, `${obsField}.height`, obs.height);
        if (oWidth <= 0 || oHeight <= 0) {
          throw new ContentValidationError(
            file,
            `${obsField}.width`,
            'Obstacle width and height must be positive.'
          );
        }
        return {
          id: obsId,
          kind: 'rect',
          label,
          x,
          y,
          width: oWidth,
          height: oHeight,
          color,
          stroke,
        };
      }

      if (kind === 'circle') {
        const radius = assertFiniteNumber(file, `${obsField}.radius`, obs.radius);
        if (radius <= 0) {
          throw new ContentValidationError(
            file,
            `${obsField}.radius`,
            'Obstacle radius must be positive.'
          );
        }
        return {
          id: obsId,
          kind: 'circle',
          label,
          x,
          y,
          radius,
          color,
          stroke,
        };
      }

      throw new ContentValidationError(
        file,
        `${obsField}.kind`,
        `Unsupported obstacle kind "${kind}". Expected "rect" or "circle".`
      );
    });

    const treesRaw = Array.isArray(obj.trees) ? obj.trees : [];
    const treeIds = new Set<string>();
    const trees: ZoneTreeDef[] = treesRaw.map((tEntry, tIdx) => {
      const tField = `zones[${idx}].trees[${tIdx}]`;
      const tObj = assertObject(file, tField, tEntry);
      const tId = assertNonEmptyString(file, `${tField}.id`, tObj.id);
      if (treeIds.has(tId)) {
        throw new ContentValidationError(file, `${tField}.id`, `Duplicate tree id "${tId}".`);
      }
      treeIds.add(tId);

      const variant = assertNonEmptyString(
        file,
        `${tField}.variant`,
        tObj.variant
      ) as TreeVariantId;
      if (!TREE_VARIANT_IDS.includes(variant)) {
        throw new ContentValidationError(
          file,
          `${tField}.variant`,
          `Unsupported tree variant "${variant}".`
        );
      }

      const x = assertFiniteNumber(file, `${tField}.x`, tObj.x);
      const y = assertFiniteNumber(file, `${tField}.y`, tObj.y);
      const trunkRadius = assertFiniteNumber(file, `${tField}.trunkRadius`, tObj.trunkRadius);
      const canopyRadius = assertFiniteNumber(file, `${tField}.canopyRadius`, tObj.canopyRadius);
      if (trunkRadius <= 4) {
        throw new ContentValidationError(
          file,
          `${tField}.trunkRadius`,
          'Tree trunkRadius must be greater than 4.'
        );
      }
      if (canopyRadius < trunkRadius) {
        throw new ContentValidationError(
          file,
          `${tField}.canopyRadius`,
          'Tree canopyRadius must be >= trunkRadius.'
        );
      }
      const seed = assertFiniteNumber(file, `${tField}.seed`, tObj.seed);
      const rotation = assertFiniteNumber(file, `${tField}.rotation`, tObj.rotation);
      if (tObj.winterBare !== undefined && typeof tObj.winterBare !== 'boolean') {
        throw new ContentValidationError(
          file,
          `${tField}.winterBare`,
          'Tree winterBare must be a boolean.'
        );
      }
      const winterBare = tObj.winterBare === true;

      let snowCover: TreeSnowCover | undefined;
      if (tObj.snowCover !== undefined) {
        if (
          typeof tObj.snowCover !== 'string' ||
          !TREE_SNOW_COVERS.includes(tObj.snowCover as TreeSnowCover)
        ) {
          throw new ContentValidationError(
            file,
            `${tField}.snowCover`,
            `Unsupported tree snowCover "${String(tObj.snowCover)}".`
          );
        }
        snowCover = tObj.snowCover as TreeSnowCover;
      }

      const kindRaw = tObj.kind;
      const kind = kindRaw === undefined ? 'tree' : kindRaw;
      if (kind !== 'tree' && kind !== 'bush') {
        throw new ContentValidationError(
          file,
          `${tField}.kind`,
          'Tree kind must be "tree" or "bush".'
        );
      }
      const blocksMovement =
        tObj.blocksMovement === undefined
          ? kind === 'tree'
          : tObj.blocksMovement === true;
      const exception = tObj.exception === true;

      return {
        id: tId,
        variant,
        x,
        y,
        trunkRadius,
        canopyRadius,
        seed,
        rotation,
        winterBare,
        ...(snowCover ? { snowCover } : {}),
        kind,
        blocksMovement,
        ...(exception ? { exception: true } : {}),
      };
    });

    if (obj.props !== undefined && !Array.isArray(obj.props)) {
      throw new ContentValidationError(
        file,
        `zones[${idx}].props`,
        'Expected an array of decorative props.'
      );
    }
    const propsRaw = Array.isArray(obj.props) ? obj.props : [];
    const propIds = new Set<string>();
    const props: ZonePropDef[] = propsRaw.map((pEntry, pIdx) => {
      const pField = `zones[${idx}].props[${pIdx}]`;
      const pObj = assertObject(file, pField, pEntry);
      const pId = assertNonEmptyString(file, `${pField}.id`, pObj.id);
      if (propIds.has(pId)) {
        throw new ContentValidationError(file, `${pField}.id`, `Duplicate prop id "${pId}".`);
      }
      propIds.add(pId);

      const sprite = assertNonEmptyString(file, `${pField}.sprite`, pObj.sprite);
      if (!isValidPropSpriteId(sprite)) {
        throw new ContentValidationError(
          file,
          `${pField}.sprite`,
          `Unsupported prop sprite "${sprite}".`
        );
      }

      const x = assertFiniteNumber(file, `${pField}.x`, pObj.x);
      const y = assertFiniteNumber(file, `${pField}.y`, pObj.y);
      const scale = assertFiniteNumber(file, `${pField}.scale`, pObj.scale);
      if (scale <= 0) {
        throw new ContentValidationError(
          file,
          `${pField}.scale`,
          'Prop scale must be greater than 0.'
        );
      }
      const rotation = assertFiniteNumber(file, `${pField}.rotation`, pObj.rotation);
      const layer = assertNonEmptyString(file, `${pField}.layer`, pObj.layer);
      if (layer !== 'ground' && layer !== 'mid') {
        throw new ContentValidationError(
          file,
          `${pField}.layer`,
          `Unsupported prop layer "${layer}". Expected "ground" or "mid".`
        );
      }

      let seasonSprites: Partial<Record<TreeSeasonId, PropSpriteId>> | undefined;
      if (pObj.seasonSprites !== undefined) {
        const sObj = assertObject(file, `${pField}.seasonSprites`, pObj.seasonSprites);
        const mapped: Partial<Record<TreeSeasonId, PropSpriteId>> = {};
        for (const [sKey, sVal] of Object.entries(sObj)) {
          if (!TREE_SEASON_IDS.includes(sKey as TreeSeasonId)) {
            throw new ContentValidationError(
              file,
              `${pField}.seasonSprites.${sKey}`,
              `Unsupported season key "${sKey}".`
            );
          }
          const sSprite = assertNonEmptyString(
            file,
            `${pField}.seasonSprites.${sKey}`,
            sVal
          );
          if (!isValidPropSpriteId(sSprite)) {
            throw new ContentValidationError(
              file,
              `${pField}.seasonSprites.${sKey}`,
              `Unsupported prop sprite "${sSprite}".`
            );
          }
          mapped[sKey as TreeSeasonId] = sSprite;
        }
        seasonSprites = mapped;
      }

      return {
        id: pId,
        sprite,
        x,
        y,
        scale,
        rotation,
        layer,
        ...(seasonSprites ? { seasonSprites } : {}),
      };
    });

    const generator =
      obj.generator === undefined
        ? undefined
        : parseZoneGenerator(file, `zones[${idx}].generator`, obj.generator);

    const mapId =
      obj.mapId === undefined
        ? undefined
        : assertNonEmptyString(file, `zones[${idx}].mapId`, obj.mapId);

    return {
      id,
      name: assertLocalizedText(file, `zones[${idx}].name`, obj.name),
      width,
      height,
      defaultSeason,
      spawn: { x: spawnX, y: spawnY, facingAngle },
      playerCollisionRadius,
      palette,
      obstacles,
      trees,
      props,
      ...(generator ? { generator } : {}),
      ...(mapId ? { mapId } : {}),
    };
  });

  if (!zoneIds.has(defaultZoneId)) {
    throw new ContentValidationError(
      file,
      'defaultZoneId',
      `References unknown zone "${defaultZoneId}".`
    );
  }

  return {
    defaultZoneId,
    zones,
  };
}

/* ------------------------------------------------------------------------- */
/* Vegetation, collision and density catalogs (procedural volume test)       */
/* ------------------------------------------------------------------------- */

export interface RangeDef {
  min: number;
  max: number;
}

export interface VegetationCatalog {
  scale: { pixelsPerMeter: number };
  tree: {
    canopyDiameterM: RangeDef;
    /** Maximum permitted visual canopy overlap, in metres. */
    canopyOverlapToleranceM?: number;
    /** Minimum center spacing as a fraction of summed canopy radii for similar/general trees. */
    canopySpacingFactor?: number;
    /** Maximum allowed overlap of a small canopy beneath a large canopy as a fraction of the small radius. */
    smallUnderLargeOverlapFactor?: number;
    /** Minimum diameter (m) defining a large canopy (>= 6 m). */
    largeMinDiameterM?: number;
    /** Maximum diameter (m) defining a small canopy (<= 5 m). */
    smallMaxDiameterM?: number;
    trunkRadiusM: number;
    trunkVisualDiameterM: number;
    winterBareChance: number;
    variants: TreeVariantId[];
    lattice: { spacingM: number; jitterM: number };
  };
  bush: {
    diameterM: RangeDef;
    densityRatio: number;
    blocksMovement: boolean;
    species?: ShrubSpeciesId[];
    tallShoreMinM?: number;
    tallShoreMaxM?: number;
    beachNoVegMaxM?: number;
    beachShrubMaxM?: number;
    lattice: { spacingM: number; jitterM: number };
  };
  lod: { fullDetailRadiusPx: number };
}

export interface BlockingPropDef {
  radiusM: number;
}

export type WaterBodyDef =
  | {
      kind: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | {
      kind: 'circle';
      x: number;
      y: number;
      radius: number;
    };

export interface CollisionCatalog {
  player: {
    bodyRadiusM: number;
    passageRadiusM: number;
  };
  trunk: { blocks: boolean };
  canopy: { blocks: boolean };
  gaps: {
    normalMinM: number;
    difficultMinM: number;
    difficultSpeedMultiplier: number;
    generationMinM: number;
    generationPreferredM: number;
  };
  blockingProps: Record<string, BlockingPropDef>;
  water: {
    blocks: boolean;
    bodies: WaterBodyDef[];
  };
  pathfinding: {
    gridM: number;
    bodyRadiusM: number;
  };
}

export interface TerrainDensityCatalog {
  unit: 'treesPerHectare';
  multiplier: {
    min: number;
    max: number;
    step: number;
    default: number;
  };
  forest: {
    min: number;
    max: number;
    base: number;
  };
  field: {
    min: number;
    max: number;
    base: number;
  };
  packing?: Record<string, number>;
  forestEdgeFade?: {
    minM: number;
    maxM: number;
    edgeFactor: number;
  };
  clearingMask?: {
    frequency: number;
    minScale: number;
    maxScale: number;
  };
  bushRatio: number;
  worldTileSizeM: number;
  noise: {
    frequency: number;
    threshold: number;
    variationFrequency: number;
  };
}

export type MovementModeId = 'idle' | 'walk' | 'lightRun' | 'intenseRun';
export type LocomotionModeId = Exclude<MovementModeId, 'idle'>;
export type ConditioningLevelId =
  | 'sedentary'
  | 'out_of_shape'
  | 'normal'
  | 'active'
  | 'athletic';

export type BodyWeightLevelId =
  | 'skeletal'
  | 'lean'
  | 'eutrophic'
  | 'overweight'
  | 'obese';

export interface MovementModeDef {
  enabled?: boolean;
  speedKmh: number;
  staminaCostPerSecond: number;
}

export interface ConditioningLevelDef {
  id: ConditioningLevelId;
  level: number;
  label: LocalizedText;
  staminaCostPerSecond: number;
  runSpeedMultiplier: number;
  staminaRegenMultiplier: number;
}

export interface BodyWeightLevelDef {
  id: BodyWeightLevelId;
  level: number;
  label: LocalizedText;
  runBaseSpeedKmh: number;
  staminaDrainMultiplier: number;
  staminaRegenMultiplier: number;
}

export interface MovementCatalog {
  scale: {
    pixelsPerMeter: number;
  };
  stamina: {
    max: number;
    exhaustedUntil: number;
    idleRegenPerSecond: number;
    walkRegenPerSecond: number;
  };
  modes: {
    walk: MovementModeDef;
    lightRun: MovementModeDef;
    intenseRun: MovementModeDef;
  };
  carryLoad: {
    minSpeedMultiplier: number;
    fullLoadSpeedPenalty: number;
    fullLoadStaminaDrainBonus: number;
  };
  conditioning: {
    defaultLevelId: ConditioningLevelId;
    levels: ConditioningLevelDef[];
  };
  bodyWeight: {
    defaultLevelId: BodyWeightLevelId;
    levels: BodyWeightLevelDef[];
  };
}

export interface TerrainSpeedCatalog {
  base: number;
  moss: number;
  soil: number;
  litter: number;
  snow: number;
  snowCoverThreshold: number;
}

function assertPositiveNumber(
  file: string,
  field: string,
  value: unknown
): number {
  const parsed = assertFiniteNumber(file, field, value);
  if (parsed <= 0) {
    throw new ContentValidationError(file, field, 'Value must be positive.');
  }
  return parsed;
}

function assertRange(
  file: string,
  field: string,
  raw: unknown
): RangeDef {
  const obj = assertObject(file, field, raw);
  const min = assertPositiveNumber(file, `${field}.min`, obj.min);
  const max = assertPositiveNumber(file, `${field}.max`, obj.max);
  if (min > max) {
    throw new ContentValidationError(
      file,
      field,
      'Range min must be less than or equal to max.'
    );
  }
  return { min, max };
}

export function validateVegetationCatalog(
  raw: unknown,
  file = 'data/vegetation.json'
): VegetationCatalog {
  const root = assertObject(file, '(root)', raw);
  const scaleRaw = assertObject(file, 'scale', root.scale);
  const pixelsPerMeter = assertPositiveNumber(
    file,
    'scale.pixelsPerMeter',
    scaleRaw.pixelsPerMeter
  );

  const treeRaw = assertObject(file, 'tree', root.tree);
  const canopyDiameterM = assertRange(
    file,
    'tree.canopyDiameterM',
    treeRaw.canopyDiameterM
  );
  const canopyOverlapToleranceM = treeRaw.canopyOverlapToleranceM === undefined ? 0.15 : assertFiniteNumber(file, 'tree.canopyOverlapToleranceM', treeRaw.canopyOverlapToleranceM);
  if (canopyOverlapToleranceM < 0 || canopyOverlapToleranceM > 0.5) {
    throw new ContentValidationError(file, 'tree.canopyOverlapToleranceM', 'Must be between 0 and 0.5 metres.');
  }
  const canopySpacingFactor = treeRaw.canopySpacingFactor === undefined
    ? 0.9
    : assertFiniteNumber(file, 'tree.canopySpacingFactor', treeRaw.canopySpacingFactor);
  if (canopySpacingFactor < 0.75 || canopySpacingFactor > 1) {
    throw new ContentValidationError(file, 'tree.canopySpacingFactor', 'Must be between 0.75 and 1.');
  }
  const trunkRadiusM = assertPositiveNumber(
    file,
    'tree.trunkRadiusM',
    treeRaw.trunkRadiusM
  );
  const trunkVisualDiameterM = assertPositiveNumber(
    file,
    'tree.trunkVisualDiameterM',
    treeRaw.trunkVisualDiameterM
  );
  const winterBareChance = assertFiniteNumber(
    file,
    'tree.winterBareChance',
    treeRaw.winterBareChance
  );
  if (winterBareChance < 0 || winterBareChance > 1) {
    throw new ContentValidationError(
      file,
      'tree.winterBareChance',
      'winterBareChance must be between 0 and 1.'
    );
  }

  const variantsRaw = assertNonEmptyArray(file, 'tree.variants', treeRaw.variants);
  const variants: TreeVariantId[] = variantsRaw.map((entry, idx) => {
    const variant = assertNonEmptyString(
      file,
      `tree.variants[${idx}]`,
      entry
    ) as TreeVariantId;
    if (!TREE_VARIANT_IDS.includes(variant)) {
      throw new ContentValidationError(
        file,
        `tree.variants[${idx}]`,
        `Unsupported tree variant "${variant}".`
      );
    }
    return variant;
  });

  const treeLatticeRaw = assertObject(file, 'tree.lattice', treeRaw.lattice);
  const treeSpacingM = assertPositiveNumber(
    file,
    'tree.lattice.spacingM',
    treeLatticeRaw.spacingM
  );
  const treeJitterM = assertFiniteNumber(
    file,
    'tree.lattice.jitterM',
    treeLatticeRaw.jitterM
  );
  if (treeJitterM < 0 || treeJitterM >= treeSpacingM / 2) {
    throw new ContentValidationError(
      file,
      'tree.lattice.jitterM',
      'jitterM must be >= 0 and < spacingM / 2.'
    );
  }

  const smallUnderLargeOverlapFactor =
    treeRaw.smallUnderLargeOverlapFactor === undefined
      ? 0.35
      : assertFiniteNumber(
          file,
          'tree.smallUnderLargeOverlapFactor',
          treeRaw.smallUnderLargeOverlapFactor
        );
  const largeMinDiameterM =
    treeRaw.largeMinDiameterM === undefined
      ? 6
      : assertPositiveNumber(
          file,
          'tree.largeMinDiameterM',
          treeRaw.largeMinDiameterM
        );
  const smallMaxDiameterM =
    treeRaw.smallMaxDiameterM === undefined
      ? 5
      : assertPositiveNumber(
          file,
          'tree.smallMaxDiameterM',
          treeRaw.smallMaxDiameterM
        );

  const bushRaw = assertObject(file, 'bush', root.bush);
  const bushDiameterM = assertRange(file, 'bush.diameterM', bushRaw.diameterM);
  const bushRatio = assertFiniteNumber(
    file,
    'bush.densityRatio',
    bushRaw.densityRatio
  );
  if (bushRatio < 0 || bushRatio > 1) {
    throw new ContentValidationError(
      file,
      'bush.densityRatio',
      'bush.densityRatio must be between 0 and 1.'
    );
  }
  if (typeof bushRaw.blocksMovement !== 'boolean') {
    throw new ContentValidationError(
      file,
      'bush.blocksMovement',
      'bush.blocksMovement must be a boolean.'
    );
  }
  const bushSpecies: ShrubSpeciesId[] | undefined = Array.isArray(bushRaw.species)
    ? bushRaw.species.map((entry, idx) => {
        const sp = assertNonEmptyString(file, `bush.species[${idx}]`, entry) as ShrubSpeciesId;
        if (!SHRUB_SPECIES_IDS.includes(sp)) {
          throw new ContentValidationError(
            file,
            `bush.species[${idx}]`,
            `Unsupported shrub species "${sp}".`
          );
        }
        return sp;
      })
    : undefined;
  const tallShoreMinM =
    bushRaw.tallShoreMinM === undefined
      ? 3
      : assertNonNegativeNumber(file, 'bush.tallShoreMinM', bushRaw.tallShoreMinM);
  const tallShoreMaxM =
    bushRaw.tallShoreMaxM === undefined
      ? 10
      : assertPositiveNumber(file, 'bush.tallShoreMaxM', bushRaw.tallShoreMaxM);
  const beachNoVegMaxM =
    bushRaw.beachNoVegMaxM === undefined
      ? 5
      : assertNonNegativeNumber(file, 'bush.beachNoVegMaxM', bushRaw.beachNoVegMaxM);
  const beachShrubMaxM =
    bushRaw.beachShrubMaxM === undefined
      ? 20
      : assertPositiveNumber(file, 'bush.beachShrubMaxM', bushRaw.beachShrubMaxM);

  const bushLatticeRaw = assertObject(file, 'bush.lattice', bushRaw.lattice);
  const bushSpacingM = assertPositiveNumber(
    file,
    'bush.lattice.spacingM',
    bushLatticeRaw.spacingM
  );
  const bushJitterM = assertFiniteNumber(
    file,
    'bush.lattice.jitterM',
    bushLatticeRaw.jitterM
  );
  if (bushJitterM < 0 || bushJitterM >= bushSpacingM / 2) {
    throw new ContentValidationError(
      file,
      'bush.lattice.jitterM',
      'jitterM must be >= 0 and < spacingM / 2.'
    );
  }

  const lodRaw = assertObject(file, 'lod', root.lod);
  const fullDetailRadiusPx = assertPositiveNumber(
    file,
    'lod.fullDetailRadiusPx',
    lodRaw.fullDetailRadiusPx
  );

  return {
    scale: { pixelsPerMeter },
    tree: {
      canopyDiameterM,
      canopyOverlapToleranceM,
      canopySpacingFactor,
      smallUnderLargeOverlapFactor,
      largeMinDiameterM,
      smallMaxDiameterM,
      trunkRadiusM,
      trunkVisualDiameterM,
      winterBareChance,
      variants,
      lattice: { spacingM: treeSpacingM, jitterM: treeJitterM },
    },
    bush: {
      diameterM: bushDiameterM,
      densityRatio: bushRatio,
      blocksMovement: bushRaw.blocksMovement,
      ...(bushSpecies ? { species: bushSpecies } : {}),
      tallShoreMinM,
      tallShoreMaxM,
      beachNoVegMaxM,
      beachShrubMaxM,
      lattice: { spacingM: bushSpacingM, jitterM: bushJitterM },
    },
    lod: { fullDetailRadiusPx },
  };
}

function parseWaterBodies(
  file: string,
  field: string,
  raw: unknown
): WaterBodyDef[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new ContentValidationError(file, field, 'Expected an array of water bodies.');
  }
  return raw.map((entry, idx) => {
    const bodyField = `${field}[${idx}]`;
    const obj = assertObject(file, bodyField, entry);
    const kind = assertNonEmptyString(file, `${bodyField}.kind`, obj.kind);
    if (kind === 'rect') {
      const width = assertPositiveNumber(file, `${bodyField}.width`, obj.width);
      const height = assertPositiveNumber(file, `${bodyField}.height`, obj.height);
      return {
        kind: 'rect' as const,
        x: assertFiniteNumber(file, `${bodyField}.x`, obj.x),
        y: assertFiniteNumber(file, `${bodyField}.y`, obj.y),
        width,
        height,
      };
    }
    if (kind === 'circle') {
      return {
        kind: 'circle' as const,
        x: assertFiniteNumber(file, `${bodyField}.x`, obj.x),
        y: assertFiniteNumber(file, `${bodyField}.y`, obj.y),
        radius: assertPositiveNumber(file, `${bodyField}.radius`, obj.radius),
      };
    }
    throw new ContentValidationError(
      file,
      `${bodyField}.kind`,
      `Unsupported water body kind "${kind}". Expected "rect" or "circle".`
    );
  });
}

export function validateCollisionCatalog(
  raw: unknown,
  file = 'data/collision.json'
): CollisionCatalog {
  const root = assertObject(file, '(root)', raw);
  const playerRaw = assertObject(file, 'player', root.player);
  const bodyRadiusM = assertPositiveNumber(
    file,
    'player.bodyRadiusM',
    playerRaw.bodyRadiusM
  );
  const passageRadiusM = assertPositiveNumber(
    file,
    'player.passageRadiusM',
    playerRaw.passageRadiusM
  );
  if (passageRadiusM > bodyRadiusM) {
    throw new ContentValidationError(
      file,
      'player.passageRadiusM',
      'passageRadiusM must be <= bodyRadiusM.'
    );
  }

  const trunkRaw = assertObject(file, 'trunk', root.trunk);
  if (typeof trunkRaw.blocks !== 'boolean') {
    throw new ContentValidationError(file, 'trunk.blocks', 'trunk.blocks must be a boolean.');
  }
  const canopyRaw = assertObject(file, 'canopy', root.canopy);
  if (typeof canopyRaw.blocks !== 'boolean') {
    throw new ContentValidationError(
      file,
      'canopy.blocks',
      'canopy.blocks must be a boolean.'
    );
  }

  const gapsRaw = assertObject(file, 'gaps', root.gaps);
  const normalMinM = assertPositiveNumber(file, 'gaps.normalMinM', gapsRaw.normalMinM);
  const difficultMinM = assertPositiveNumber(
    file,
    'gaps.difficultMinM',
    gapsRaw.difficultMinM
  );
  const generationMinM = assertPositiveNumber(
    file,
    'gaps.generationMinM',
    gapsRaw.generationMinM
  );
  const generationPreferredM = assertPositiveNumber(
    file,
    'gaps.generationPreferredM',
    gapsRaw.generationPreferredM
  );
  if (normalMinM <= difficultMinM) {
    throw new ContentValidationError(
      file,
      'gaps.normalMinM',
      'normalMinM must be greater than difficultMinM.'
    );
  }
  if (generationMinM < difficultMinM) {
    throw new ContentValidationError(
      file,
      'gaps.generationMinM',
      'generationMinM must be >= difficultMinM.'
    );
  }
  if (generationPreferredM < generationMinM) {
    throw new ContentValidationError(
      file,
      'gaps.generationPreferredM',
      'generationPreferredM must be >= generationMinM.'
    );
  }
  const difficultSpeedMultiplier = assertFiniteNumber(
    file,
    'gaps.difficultSpeedMultiplier',
    gapsRaw.difficultSpeedMultiplier
  );
  if (difficultSpeedMultiplier <= 0 || difficultSpeedMultiplier > 1) {
    throw new ContentValidationError(
      file,
      'gaps.difficultSpeedMultiplier',
      'difficultSpeedMultiplier must be in (0, 1].'
    );
  }

  const blockingRaw = root.blockingProps === undefined
    ? {}
    : assertObject(file, 'blockingProps', root.blockingProps);
  const blockingProps: Record<string, BlockingPropDef> = {};
  for (const [spriteId, value] of Object.entries(blockingRaw)) {
    if (!spriteId) {
      throw new ContentValidationError(
        file,
        'blockingProps',
        'Blocking prop ids must be non-empty.'
      );
    }
    const propField = `blockingProps.${spriteId}`;
    const propRaw = assertObject(file, propField, value);
    blockingProps[spriteId] = {
      radiusM: assertPositiveNumber(file, `${propField}.radiusM`, propRaw.radiusM),
    };
  }

  const waterRaw = root.water === undefined
    ? {}
    : assertObject(file, 'water', root.water);
  const waterBlocks = waterRaw.blocks === undefined ? true : waterRaw.blocks;
  if (typeof waterBlocks !== 'boolean') {
    throw new ContentValidationError(
      file,
      'water.blocks',
      'water.blocks must be a boolean.'
    );
  }
  const waterBodies = parseWaterBodies(file, 'water.bodies', waterRaw.bodies);

  const pathfindingRaw = assertObject(file, 'pathfinding', root.pathfinding);
  const gridM = assertPositiveNumber(file, 'pathfinding.gridM', pathfindingRaw.gridM);
  const pathBodyRadiusM = assertPositiveNumber(
    file,
    'pathfinding.bodyRadiusM',
    pathfindingRaw.bodyRadiusM
  );

  return {
    player: { bodyRadiusM, passageRadiusM },
    trunk: { blocks: trunkRaw.blocks },
    canopy: { blocks: canopyRaw.blocks },
    gaps: {
      normalMinM,
      difficultMinM,
      difficultSpeedMultiplier,
      generationMinM,
      generationPreferredM,
    },
    blockingProps,
    water: { blocks: waterBlocks, bodies: waterBodies },
    pathfinding: { gridM, bodyRadiusM: pathBodyRadiusM },
  };
}

export function validateTerrainDensityCatalog(
  raw: unknown,
  file = 'data/terrain_density.json'
): TerrainDensityCatalog {
  const root = assertObject(file, '(root)', raw);
  const unit = assertNonEmptyString(file, 'unit', root.unit);
  if (unit !== 'treesPerHectare') {
    throw new ContentValidationError(
      file,
      'unit',
      `Unsupported density unit "${unit}". Expected "treesPerHectare".`
    );
  }

  const multiplierRaw = assertObject(file, 'multiplier', root.multiplier);
  const min = assertPositiveNumber(file, 'multiplier.min', multiplierRaw.min);
  const max = assertPositiveNumber(file, 'multiplier.max', multiplierRaw.max);
  const step = assertPositiveNumber(file, 'multiplier.step', multiplierRaw.step);
  const def = assertPositiveNumber(
    file,
    'multiplier.default',
    multiplierRaw.default
  );
  if (min >= max) {
    throw new ContentValidationError(
      file,
      'multiplier.min',
      'multiplier.min must be less than multiplier.max.'
    );
  }
  if (def < min || def > max) {
    throw new ContentValidationError(
      file,
      'multiplier.default',
      'multiplier.default must be within [min, max].'
    );
  }

  const forestRaw = assertObject(file, 'forest', root.forest);
  const forestMin = assertPositiveNumber(file, 'forest.min', forestRaw.min);
  const forestMax = assertPositiveNumber(file, 'forest.max', forestRaw.max);
  const forestBase = assertPositiveNumber(file, 'forest.base', forestRaw.base);
  if (forestMin > forestMax) {
    throw new ContentValidationError(
      file,
      'forest.min',
      'forest.min must be <= forest.max.'
    );
  }
  if (forestBase < forestMin || forestBase > forestMax) {
    throw new ContentValidationError(
      file,
      'forest.base',
      'forest.base must be within [forest.min, forest.max].'
    );
  }

  const fieldRaw = assertObject(file, 'field', root.field);
  const fieldMin = assertPositiveNumber(file, 'field.min', fieldRaw.min);
  const fieldMax = assertPositiveNumber(file, 'field.max', fieldRaw.max);
  const fieldBase = assertPositiveNumber(file, 'field.base', fieldRaw.base);
  if (fieldMin > fieldMax) {
    throw new ContentValidationError(
      file,
      'field.min',
      'field.min must be <= field.max.'
    );
  }
  if (fieldBase < fieldMin || fieldBase > fieldMax) {
    throw new ContentValidationError(
      file,
      'field.base',
      'field.base must be within [field.min, field.max].'
    );
  }

  const bushRatio = assertFiniteNumber(file, 'bushRatio', root.bushRatio);
  if (bushRatio < 0 || bushRatio > 1) {
    throw new ContentValidationError(
      file,
      'bushRatio',
      'bushRatio must be between 0 and 1.'
    );
  }
  const worldTileSizeM = assertPositiveNumber(
    file,
    'worldTileSizeM',
    root.worldTileSizeM
  );

  const noiseRaw = assertObject(file, 'noise', root.noise);
  const frequency = assertPositiveNumber(file, 'noise.frequency', noiseRaw.frequency);
  const threshold = assertFiniteNumber(file, 'noise.threshold', noiseRaw.threshold);
  if (threshold < 0 || threshold > 1) {
    throw new ContentValidationError(
      file,
      'noise.threshold',
      'noise.threshold must be between 0 and 1.'
    );
  }
  const variationFrequency = assertPositiveNumber(
    file,
    'noise.variationFrequency',
    noiseRaw.variationFrequency
  );

  let packing: Record<string, number> | undefined;
  if (root.packing !== undefined) {
    const packObj = assertObject(file, 'packing', root.packing);
    packing = {};
    for (const [key, val] of Object.entries(packObj)) {
      packing[key] = assertUnitInterval(file, `packing.${key}`, val);
    }
  }

  let forestEdgeFade: TerrainDensityCatalog['forestEdgeFade'];
  if (root.forestEdgeFade !== undefined) {
    const fadeObj = assertObject(file, 'forestEdgeFade', root.forestEdgeFade);
    forestEdgeFade = {
      minM: assertPositiveNumber(file, 'forestEdgeFade.minM', fadeObj.minM),
      maxM: assertPositiveNumber(file, 'forestEdgeFade.maxM', fadeObj.maxM),
      edgeFactor: assertUnitInterval(file, 'forestEdgeFade.edgeFactor', fadeObj.edgeFactor),
    };
  }

  let clearingMask: TerrainDensityCatalog['clearingMask'];
  if (root.clearingMask !== undefined) {
    const maskObj = assertObject(file, 'clearingMask', root.clearingMask);
    clearingMask = {
      frequency: assertPositiveNumber(file, 'clearingMask.frequency', maskObj.frequency),
      minScale: assertPositiveNumber(file, 'clearingMask.minScale', maskObj.minScale),
      maxScale: assertPositiveNumber(file, 'clearingMask.maxScale', maskObj.maxScale),
    };
  }

  return {
    unit: 'treesPerHectare',
    multiplier: { min, max, step, default: def },
    forest: { min: forestMin, max: forestMax, base: forestBase },
    field: { min: fieldMin, max: fieldMax, base: fieldBase },
    ...(packing ? { packing } : {}),
    ...(forestEdgeFade ? { forestEdgeFade } : {}),
    ...(clearingMask ? { clearingMask } : {}),
    bushRatio,
    worldTileSizeM,
    noise: { frequency, threshold, variationFrequency },
  };
}

/* ------------------------------------------------------------------------- */
/* Movement and terrain speed catalogs                                       */
/* ------------------------------------------------------------------------- */

function assertUnitInterval(
  file: string,
  field: string,
  value: unknown
): number {
  const parsed = assertFiniteNumber(file, field, value);
  if (parsed < 0 || parsed > 1) {
    throw new ContentValidationError(
      file,
      field,
      'Value must be between 0 and 1.'
    );
  }
  return parsed;
}

function assertNonNegativeNumber(
  file: string,
  field: string,
  value: unknown
): number {
  const parsed = assertFiniteNumber(file, field, value);
  if (parsed < 0) {
    throw new ContentValidationError(file, field, 'Value must not be negative.');
  }
  return parsed;
}

function parseMovementMode(
  file: string,
  field: string,
  raw: unknown
): MovementModeDef {
  const obj = assertObject(file, field, raw);
  if (obj.enabled !== undefined && typeof obj.enabled !== 'boolean') {
    throw new ContentValidationError(
      file,
      `${field}.enabled`,
      'Movement mode enabled flag must be a boolean.'
    );
  }
  return {
    ...(obj.enabled !== undefined ? { enabled: obj.enabled } : {}),
    speedKmh: assertPositiveNumber(file, `${field}.speedKmh`, obj.speedKmh),
    staminaCostPerSecond: assertNonNegativeNumber(
      file,
      `${field}.staminaCostPerSecond`,
      obj.staminaCostPerSecond
    ),
  };
}

export function validateMovementCatalog(
  raw: unknown,
  file = 'data/movement.json'
): MovementCatalog {
  const root = assertObject(file, '(root)', raw);

  const scaleRaw = assertObject(file, 'scale', root.scale);
  const pixelsPerMeter = assertPositiveNumber(
    file,
    'scale.pixelsPerMeter',
    scaleRaw.pixelsPerMeter
  );

  const staminaRaw = assertObject(file, 'stamina', root.stamina);
  const max = assertPositiveNumber(file, 'stamina.max', staminaRaw.max);
  const exhaustedUntil = assertNonNegativeNumber(
    file,
    'stamina.exhaustedUntil',
    staminaRaw.exhaustedUntil
  );
  if (exhaustedUntil > max) {
    throw new ContentValidationError(
      file,
      'stamina.exhaustedUntil',
      'Must be less than or equal to stamina.max.'
    );
  }
  const idleRegenPerSecond = assertNonNegativeNumber(
    file,
    'stamina.idleRegenPerSecond',
    staminaRaw.idleRegenPerSecond
  );
  const walkRegenPerSecond = assertNonNegativeNumber(
    file,
    'stamina.walkRegenPerSecond',
    staminaRaw.walkRegenPerSecond
  );
  if (idleRegenPerSecond <= walkRegenPerSecond) {
    throw new ContentValidationError(
      file,
      'stamina.idleRegenPerSecond',
      'Standing still must regenerate stamina faster than walking.'
    );
  }

  const modesRaw = assertObject(file, 'modes', root.modes);
  const walk = parseMovementMode(file, 'modes.walk', modesRaw.walk);
  const lightRun = parseMovementMode(
    file,
    'modes.lightRun',
    modesRaw.lightRun
  );
  const intenseRun = parseMovementMode(
    file,
    'modes.intenseRun',
    modesRaw.intenseRun
  );

  if (walk.staminaCostPerSecond !== 0) {
    throw new ContentValidationError(
      file,
      'modes.walk.staminaCostPerSecond',
      'Walking must not drain stamina.'
    );
  }
  if (walk.speedKmh > lightRun.speedKmh) {
    throw new ContentValidationError(
      file,
      'modes.lightRun.speedKmh',
      'Light run must be at least as fast as walking.'
    );
  }
  if (intenseRun.enabled !== false && lightRun.speedKmh > intenseRun.speedKmh) {
    throw new ContentValidationError(
      file,
      'modes.intenseRun.speedKmh',
      'Intense run must be at least as fast as light run.'
    );
  }

  const carryRaw = assertObject(file, 'carryLoad', root.carryLoad);
  const minSpeedMultiplier = assertUnitInterval(
    file,
    'carryLoad.minSpeedMultiplier',
    carryRaw.minSpeedMultiplier
  );
  const fullLoadSpeedPenalty = assertUnitInterval(
    file,
    'carryLoad.fullLoadSpeedPenalty',
    carryRaw.fullLoadSpeedPenalty
  );
  const fullLoadStaminaDrainBonus = assertNonNegativeNumber(
    file,
    'carryLoad.fullLoadStaminaDrainBonus',
    carryRaw.fullLoadStaminaDrainBonus
  );

  const conditioningRaw = assertObject(file, 'conditioning', root.conditioning);
  const defaultLevelIdRaw = assertNonEmptyString(
    file,
    'conditioning.defaultLevelId',
    conditioningRaw.defaultLevelId
  );
  const levelsRaw = assertNonEmptyArray(
    file,
    'conditioning.levels',
    conditioningRaw.levels
  );
  const validConditioningIds: readonly ConditioningLevelId[] = [
    'sedentary',
    'out_of_shape',
    'normal',
    'active',
    'athletic',
  ];
  const seenLevelIds = new Set<string>();
  const levels: ConditioningLevelDef[] = levelsRaw.map((entry, idx) => {
    const itemField = `conditioning.levels[${idx}]`;
    const obj = assertObject(file, itemField, entry);
    const id = assertNonEmptyString(file, `${itemField}.id`, obj.id);
    if (!(validConditioningIds as readonly string[]).includes(id)) {
      throw new ContentValidationError(
        file,
        `${itemField}.id`,
        `Unsupported conditioning level id "${id}".`
      );
    }
    if (seenLevelIds.has(id)) {
      throw new ContentValidationError(
        file,
        `${itemField}.id`,
        `Duplicate conditioning level id "${id}".`
      );
    }
    seenLevelIds.add(id);

    const level = assertPositiveNumber(file, `${itemField}.level`, obj.level);
    if (!Number.isInteger(level)) {
      throw new ContentValidationError(
        file,
        `${itemField}.level`,
        'Conditioning level must be a positive integer.'
      );
    }
    const label = assertLocalizedText(file, `${itemField}.label`, obj.label);
    const staminaCostPerSecond = assertPositiveNumber(
      file,
      `${itemField}.staminaCostPerSecond`,
      obj.staminaCostPerSecond
    );
    const runSpeedMultiplier = assertPositiveNumber(
      file,
      `${itemField}.runSpeedMultiplier`,
      obj.runSpeedMultiplier
    );
    const staminaRegenMultiplier = assertPositiveNumber(
      file,
      `${itemField}.staminaRegenMultiplier`,
      obj.staminaRegenMultiplier
    );

    return {
      id: id as ConditioningLevelId,
      level,
      label,
      staminaCostPerSecond,
      runSpeedMultiplier,
      staminaRegenMultiplier,
    };
  });

  if (!seenLevelIds.has(defaultLevelIdRaw)) {
    throw new ContentValidationError(
      file,
      'conditioning.defaultLevelId',
      `Default conditioning level "${defaultLevelIdRaw}" was not found in conditioning.levels.`
    );
  }

  const bodyWeightRaw = assertObject(file, 'bodyWeight', root.bodyWeight);
  const defaultBodyWeightIdRaw = assertNonEmptyString(
    file,
    'bodyWeight.defaultLevelId',
    bodyWeightRaw.defaultLevelId
  );
  const bodyWeightLevelsRaw = assertNonEmptyArray(
    file,
    'bodyWeight.levels',
    bodyWeightRaw.levels
  );
  const validBodyWeightIds: readonly BodyWeightLevelId[] = [
    'skeletal',
    'lean',
    'eutrophic',
    'overweight',
    'obese',
  ];
  const seenWeightIds = new Set<string>();
  const bodyWeightLevels: BodyWeightLevelDef[] = bodyWeightLevelsRaw.map(
    (entry, idx) => {
      const itemField = `bodyWeight.levels[${idx}]`;
      const obj = assertObject(file, itemField, entry);
      const id = assertNonEmptyString(file, `${itemField}.id`, obj.id);
      if (!(validBodyWeightIds as readonly string[]).includes(id)) {
        throw new ContentValidationError(
          file,
          `${itemField}.id`,
          `Unsupported body weight level id "${id}".`
        );
      }
      if (seenWeightIds.has(id)) {
        throw new ContentValidationError(
          file,
          `${itemField}.id`,
          `Duplicate body weight level id "${id}".`
        );
      }
      seenWeightIds.add(id);

      const level = assertPositiveNumber(file, `${itemField}.level`, obj.level);
      if (!Number.isInteger(level)) {
        throw new ContentValidationError(
          file,
          `${itemField}.level`,
          'Body weight level must be a positive integer.'
        );
      }
      const label = assertLocalizedText(file, `${itemField}.label`, obj.label);
      const runBaseSpeedKmh = assertPositiveNumber(
        file,
        `${itemField}.runBaseSpeedKmh`,
        obj.runBaseSpeedKmh
      );
      const staminaDrainMultiplier = assertPositiveNumber(
        file,
        `${itemField}.staminaDrainMultiplier`,
        obj.staminaDrainMultiplier
      );
      const staminaRegenMultiplier = assertPositiveNumber(
        file,
        `${itemField}.staminaRegenMultiplier`,
        obj.staminaRegenMultiplier
      );

      return {
        id: id as BodyWeightLevelId,
        level,
        label,
        runBaseSpeedKmh,
        staminaDrainMultiplier,
        staminaRegenMultiplier,
      };
    }
  );

  if (!seenWeightIds.has(defaultBodyWeightIdRaw)) {
    throw new ContentValidationError(
      file,
      'bodyWeight.defaultLevelId',
      `Default body weight level "${defaultBodyWeightIdRaw}" was not found in bodyWeight.levels.`
    );
  }

  return {
    scale: { pixelsPerMeter },
    stamina: {
      max,
      exhaustedUntil,
      idleRegenPerSecond,
      walkRegenPerSecond,
    },
    modes: { walk, lightRun, intenseRun },
    carryLoad: {
      minSpeedMultiplier,
      fullLoadSpeedPenalty,
      fullLoadStaminaDrainBonus,
    },
    conditioning: {
      defaultLevelId: defaultLevelIdRaw as ConditioningLevelId,
      levels,
    },
    bodyWeight: {
      defaultLevelId: defaultBodyWeightIdRaw as BodyWeightLevelId,
      levels: bodyWeightLevels,
    },
  };
}

export function validateTerrainSpeedCatalog(
  raw: unknown,
  file = 'data/terrain_speed.json'
): TerrainSpeedCatalog {
  const root = assertObject(file, '(root)', raw);
  const base = assertUnitInterval(file, 'base', root.base);
  const moss = assertUnitInterval(file, 'moss', root.moss);
  const soil = assertUnitInterval(file, 'soil', root.soil);
  const litter = assertUnitInterval(file, 'litter', root.litter);
  const snow = assertUnitInterval(file, 'snow', root.snow);
  const snowCoverThreshold = assertUnitInterval(
    file,
    'snowCoverThreshold',
    root.snowCoverThreshold
  );

  return { base, moss, soil, litter, snow, snowCoverThreshold };
}

const INTERACTIVE_OBJECT_KINDS: readonly InteractiveObjectKind[] = [
  'pickup',
  'container',
  'examinable',
];

const INTERACTIVE_ITEM_CATEGORIES: readonly InteractiveItemCategory[] = [
  'water',
  'food',
  'medical',
  'tool',
  'light',
  'fuel',
  'material',
  'document',
  'clothing',
  'equipment',
];

export function validateInteractionsCatalog(
  raw: unknown,
  file = 'data/interactions.json'
): InteractionsDataCatalog {
  const root = assertObject(file, '(root)', raw);
  const defaultsRaw = assertObject(file, 'defaults', root.defaults);
  const searchDefaultsRaw = assertObject(
    file,
    'defaults.search',
    defaultsRaw.search
  );
  if (typeof searchDefaultsRaw.pauseOnOutOfRange !== 'boolean') {
    throw new ContentValidationError(
      file,
      'defaults.search.pauseOnOutOfRange',
      'Expected a boolean.'
    );
  }
  if (typeof searchDefaultsRaw.pauseOnClose !== 'boolean') {
    throw new ContentValidationError(
      file,
      'defaults.search.pauseOnClose',
      'Expected a boolean.'
    );
  }
  const searchDefaults: InteractionsSearchDefaultsDef = {
    baseInspectSec: assertNonNegativeNumber(
      file,
      'defaults.search.baseInspectSec',
      searchDefaultsRaw.baseInspectSec
    ),
    defaultItemRevealSec: assertPositiveNumber(
      file,
      'defaults.search.defaultItemRevealSec',
      searchDefaultsRaw.defaultItemRevealSec
    ),
    emptyContainerSearchSec: assertPositiveNumber(
      file,
      'defaults.search.emptyContainerSearchSec',
      searchDefaultsRaw.emptyContainerSearchSec
    ),
    minSearchSec: assertPositiveNumber(
      file,
      'defaults.search.minSearchSec',
      searchDefaultsRaw.minSearchSec
    ),
    pauseOnOutOfRange: searchDefaultsRaw.pauseOnOutOfRange,
    pauseOnClose: searchDefaultsRaw.pauseOnClose,
  };

  const defaults: InteractionsDefaultsDef = {
    pickupRangePx: assertPositiveNumber(
      file,
      'defaults.pickupRangePx',
      defaultsRaw.pickupRangePx
    ),
    containerRangePx: assertPositiveNumber(
      file,
      'defaults.containerRangePx',
      defaultsRaw.containerRangePx
    ),
    examinableRangePx: assertPositiveNumber(
      file,
      'defaults.examinableRangePx',
      defaultsRaw.examinableRangePx
    ),
    facingTiebreakEpsilonPx: assertNonNegativeNumber(
      file,
      'defaults.facingTiebreakEpsilonPx',
      defaultsRaw.facingTiebreakEpsilonPx
    ),
    search: searchDefaults,
  };

  const itemsRaw = assertObject(file, 'items', root.items);
  const items: Record<string, InteractiveItemCatalogDef> = {};
  for (const [itemId, entry] of Object.entries(itemsRaw)) {
    const field = `items.${itemId}`;
    const obj = assertObject(file, field, entry);
    const category = assertNonEmptyString(
      file,
      `${field}.category`,
      obj.category
    ) as InteractiveItemCategory;
    if (!INTERACTIVE_ITEM_CATEGORIES.includes(category)) {
      throw new ContentValidationError(
        file,
        `${field}.category`,
        `Unsupported item category "${category}".`
      );
    }
    const weightKg = assertNonNegativeNumber(
      file,
      `${field}.weightKg`,
      obj.weightKg
    );
    if (typeof obj.stackable !== 'boolean') {
      throw new ContentValidationError(
        file,
        `${field}.stackable`,
        'Expected a boolean.'
      );
    }
    const maxStack =
      obj.maxStack === undefined
        ? undefined
        : assertPositiveNumber(file, `${field}.maxStack`, obj.maxStack);
    if (maxStack !== undefined && !Number.isInteger(maxStack)) {
      throw new ContentValidationError(
        file,
        `${field}.maxStack`,
        'Expected a positive integer.'
      );
    }
    if (maxStack !== undefined && !obj.stackable) {
      throw new ContentValidationError(
        file,
        `${field}.maxStack`,
        'Non-stackable items cannot define maxStack.'
      );
    }
    const gridWidth =
      obj.gridWidth === undefined
        ? undefined
        : assertPositiveNumber(file, `${field}.gridWidth`, obj.gridWidth);
    if (gridWidth !== undefined && !Number.isInteger(gridWidth)) {
      throw new ContentValidationError(
        file,
        `${field}.gridWidth`,
        'Expected a positive integer.'
      );
    }
    const gridHeight =
      obj.gridHeight === undefined
        ? undefined
        : assertPositiveNumber(file, `${field}.gridHeight`, obj.gridHeight);
    if (gridHeight !== undefined && !Number.isInteger(gridHeight)) {
      throw new ContentValidationError(
        file,
        `${field}.gridHeight`,
        'Expected a positive integer.'
      );
    }
    const searchRevealSec =
      obj.searchRevealSec === undefined
        ? undefined
        : assertPositiveNumber(
            file,
            `${field}.searchRevealSec`,
            obj.searchRevealSec
          );
    const equipSlot =
      obj.equipSlot === undefined
        ? undefined
        : (assertNonEmptyString(
            file,
            `${field}.equipSlot`,
            obj.equipSlot
          ) as EquipmentSlotId);
    if (equipSlot !== undefined && !EQUIPMENT_SLOT_IDS.includes(equipSlot)) {
      throw new ContentValidationError(
        file,
        `${field}.equipSlot`,
        `Unsupported equipSlot "${equipSlot}".`
      );
    }
    let compartments: ItemCompartmentDef[] | undefined;
    if (obj.compartments !== undefined) {
      if (!Array.isArray(obj.compartments)) {
        throw new ContentValidationError(
          file,
          `${field}.compartments`,
          'Expected an array of compartments.'
        );
      }
      const seenCompIds = new Set<string>();
      compartments = obj.compartments.map((rawComp, cIdx) => {
        const cField = `${field}.compartments[${cIdx}]`;
        const cObj = assertObject(file, cField, rawComp);
        const cId = assertNonEmptyString(file, `${cField}.id`, cObj.id);
        if (seenCompIds.has(cId)) {
          throw new ContentValidationError(
            file,
            `${cField}.id`,
            `Duplicate compartment id "${cId}".`
          );
        }
        seenCompIds.add(cId);
        const cols = assertPositiveNumber(file, `${cField}.cols`, cObj.cols);
        const rows = assertPositiveNumber(file, `${cField}.rows`, cObj.rows);
        if (!Number.isInteger(cols) || !Number.isInteger(rows)) {
          throw new ContentValidationError(
            file,
            `${cField}.cols`,
            'Compartment cols and rows must be positive integers.'
          );
        }
        let allowedCategories: InteractiveItemCategory[] | undefined;
        if (cObj.allowedCategories !== undefined) {
          if (!Array.isArray(cObj.allowedCategories)) {
            throw new ContentValidationError(
              file,
              `${cField}.allowedCategories`,
              'Expected an array of item categories.'
            );
          }
          allowedCategories = cObj.allowedCategories.map((cat, catIdx) => {
            const parsed = assertNonEmptyString(
              file,
              `${cField}.allowedCategories[${catIdx}]`,
              cat
            ) as InteractiveItemCategory;
            if (!INTERACTIVE_ITEM_CATEGORIES.includes(parsed)) {
              throw new ContentValidationError(
                file,
                `${cField}.allowedCategories[${catIdx}]`,
                `Unsupported item category "${parsed}".`
              );
            }
            return parsed;
          });
        }
        return {
          id: cId,
          label: assertLocalizedText(file, `${cField}.label`, cObj.label),
          cols,
          rows,
          ...(allowedCategories ? { allowedCategories } : {}),
        };
      });
    }
    items[itemId] = {
      id: itemId,
      category,
      name: assertLocalizedText(file, `${field}.name`, obj.name),
      description: assertLocalizedText(
        file,
        `${field}.description`,
        obj.description
      ),
      weightKg,
      stackable: obj.stackable,
      ...(maxStack === undefined ? {} : { maxStack }),
      ...(gridWidth === undefined ? {} : { gridWidth }),
      ...(gridHeight === undefined ? {} : { gridHeight }),
      ...(searchRevealSec === undefined ? {} : { searchRevealSec }),
      ...(equipSlot === undefined ? {} : { equipSlot }),
      ...(compartments === undefined ? {} : { compartments }),
    };
  }

  const lootTablesRaw = assertObject(file, 'lootTables', root.lootTables);
  const lootTables: Record<string, LootTableEntryDef[]> = {};
  for (const [tableId, rawEntries] of Object.entries(lootTablesRaw)) {
    const field = `lootTables.${tableId}`;
    if (!Array.isArray(rawEntries)) {
      throw new ContentValidationError(file, field, 'Expected an array.');
    }
    lootTables[tableId] = rawEntries.map((entry, idx) => {
      const eField = `${field}[${idx}]`;
      const obj = assertObject(file, eField, entry);
      const itemId = assertNonEmptyString(
        file,
        `${eField}.itemId`,
        obj.itemId
      );
      if (!items[itemId]) {
        throw new ContentValidationError(
          file,
          `${eField}.itemId`,
          `References unknown item "${itemId}".`
        );
      }
      const minQty = assertPositiveNumber(file, `${eField}.minQty`, obj.minQty);
      const maxQty = assertPositiveNumber(file, `${eField}.maxQty`, obj.maxQty);
      if (!Number.isInteger(minQty) || !Number.isInteger(maxQty) || maxQty < minQty) {
        throw new ContentValidationError(
          file,
          `${eField}.maxQty`,
          'minQty and maxQty must be positive integers with maxQty >= minQty.'
        );
      }
      const chance = assertUnitInterval(file, `${eField}.chance`, obj.chance);
      return { itemId, minQty, maxQty, chance };
    });
  }

  const templatesRaw = assertObject(file, 'objectTemplates', root.objectTemplates);
  const objectTemplates: Record<string, InteractiveObjectTemplateDef> = {};
  for (const [templateId, entry] of Object.entries(templatesRaw)) {
    const field = `objectTemplates.${templateId}`;
    const obj = assertObject(file, field, entry);
    const type = assertNonEmptyString(
      file,
      `${field}.type`,
      obj.type
    ) as InteractiveObjectKind;
    if (!INTERACTIVE_OBJECT_KINDS.includes(type)) {
      throw new ContentValidationError(
        file,
        `${field}.type`,
        `Unsupported interactive object type "${type}".`
      );
    }
    const interactionRangePx =
      obj.interactionRangePx === undefined
        ? undefined
        : assertPositiveNumber(
            file,
            `${field}.interactionRangePx`,
            obj.interactionRangePx
          );
    const initialOpen =
      obj.initialOpen === undefined
        ? undefined
        : typeof obj.initialOpen === 'boolean'
          ? obj.initialOpen
          : (() => {
              throw new ContentValidationError(
                file,
                `${field}.initialOpen`,
                'Expected a boolean.'
              );
            })();
    const priority =
      obj.priority === undefined
        ? undefined
        : assertFiniteNumber(file, `${field}.priority`, obj.priority);
    const visualKind = assertNonEmptyString(
      file,
      `${field}.visualKind`,
      obj.visualKind
    );
    const defaultLootTableId =
      obj.defaultLootTableId === undefined
        ? undefined
        : assertNonEmptyString(
            file,
            `${field}.defaultLootTableId`,
            obj.defaultLootTableId
          );
    if (defaultLootTableId && !lootTables[defaultLootTableId]) {
      throw new ContentValidationError(
        file,
        `${field}.defaultLootTableId`,
        `References unknown loot table "${defaultLootTableId}".`
      );
    }
    const fixedItemId =
      obj.fixedItemId === undefined
        ? undefined
        : assertNonEmptyString(file, `${field}.fixedItemId`, obj.fixedItemId);
    if (fixedItemId && !items[fixedItemId]) {
      throw new ContentValidationError(
        file,
        `${field}.fixedItemId`,
        `References unknown item "${fixedItemId}".`
      );
    }
    const fixedQuantity =
      obj.fixedQuantity === undefined
        ? undefined
        : assertPositiveNumber(
            file,
            `${field}.fixedQuantity`,
            obj.fixedQuantity
          );
    if (fixedQuantity !== undefined && !Number.isInteger(fixedQuantity)) {
      throw new ContentValidationError(
        file,
        `${field}.fixedQuantity`,
        'fixedQuantity must be a positive integer.'
      );
    }

    let searchProfile: ObjectTemplateSearchProfileDef | undefined;
    if (obj.searchProfile !== undefined) {
      const spField = `${field}.searchProfile`;
      const spRaw = assertObject(file, spField, obj.searchProfile);
      if (typeof spRaw.searchable !== 'boolean') {
        throw new ContentValidationError(
          file,
          `${spField}.searchable`,
          'Expected a boolean.'
        );
      }
      if (typeof spRaw.requiresOpen !== 'boolean') {
        throw new ContentValidationError(
          file,
          `${spField}.requiresOpen`,
          'Expected a boolean.'
        );
      }
      searchProfile = {
        searchable: spRaw.searchable,
        baseDurationSec: assertNonNegativeNumber(
          file,
          `${spField}.baseDurationSec`,
          spRaw.baseDurationSec
        ),
        perItemMultiplier: assertPositiveNumber(
          file,
          `${spField}.perItemMultiplier`,
          spRaw.perItemMultiplier
        ),
        emptySearchSec: assertPositiveNumber(
          file,
          `${spField}.emptySearchSec`,
          spRaw.emptySearchSec
        ),
        requiresOpen: spRaw.requiresOpen,
      };
    }

    const containerCols =
      obj.containerCols === undefined
        ? undefined
        : assertPositiveNumber(file, `${field}.containerCols`, obj.containerCols);
    if (containerCols !== undefined && !Number.isInteger(containerCols)) {
      throw new ContentValidationError(
        file,
        `${field}.containerCols`,
        'Expected a positive integer.'
      );
    }
    const containerRows =
      obj.containerRows === undefined
        ? undefined
        : assertPositiveNumber(file, `${field}.containerRows`, obj.containerRows);
    if (containerRows !== undefined && !Number.isInteger(containerRows)) {
      throw new ContentValidationError(
        file,
        `${field}.containerRows`,
        'Expected a positive integer.'
      );
    }

    objectTemplates[templateId] = {
      id: templateId,
      type,
      label: assertLocalizedText(file, `${field}.label`, obj.label),
      description: assertLocalizedText(
        file,
        `${field}.description`,
        obj.description
      ),
      examineText: assertLocalizedText(
        file,
        `${field}.examineText`,
        obj.examineText
      ),
      ...(interactionRangePx === undefined ? {} : { interactionRangePx }),
      ...(initialOpen === undefined ? {} : { initialOpen }),
      ...(priority === undefined ? {} : { priority }),
      visualKind,
      ...(defaultLootTableId === undefined ? {} : { defaultLootTableId }),
      ...(fixedItemId === undefined ? {} : { fixedItemId }),
      ...(fixedQuantity === undefined ? {} : { fixedQuantity }),
      ...(searchProfile === undefined ? {} : { searchProfile }),
      ...(containerCols === undefined ? {} : { containerCols }),
      ...(containerRows === undefined ? {} : { containerRows }),
    };
  }

  const extraRaw =
    root.extraWorldObjects === undefined
      ? {}
      : assertObject(file, 'extraWorldObjects', root.extraWorldObjects);
  const extraWorldObjects: Record<string, ExtraWorldObjectDef[]> = {};
  const seenExtraIds = new Set<string>();
  for (const [zoneId, rawList] of Object.entries(extraRaw)) {
    const field = `extraWorldObjects.${zoneId}`;
    if (!Array.isArray(rawList)) {
      throw new ContentValidationError(file, field, 'Expected an array.');
    }
    extraWorldObjects[zoneId] = rawList.map((entry, idx) => {
      const eField = `${field}[${idx}]`;
      const obj = assertObject(file, eField, entry);
      const id = assertNonEmptyString(file, `${eField}.id`, obj.id);
      if (seenExtraIds.has(id)) {
        throw new ContentValidationError(
          file,
          `${eField}.id`,
          `Duplicate extra world object id "${id}".`
        );
      }
      seenExtraIds.add(id);
      const templateId = assertNonEmptyString(
        file,
        `${eField}.templateId`,
        obj.templateId
      );
      if (!objectTemplates[templateId]) {
        throw new ContentValidationError(
          file,
          `${eField}.templateId`,
          `References unknown template "${templateId}".`
        );
      }
      const x = assertFiniteNumber(file, `${eField}.x`, obj.x);
      const y = assertFiniteNumber(file, `${eField}.y`, obj.y);
      const angle =
        obj.angle === undefined
          ? undefined
          : assertFiniteNumber(file, `${eField}.angle`, obj.angle);
      const lootTableId =
        obj.lootTableId === undefined
          ? undefined
          : assertNonEmptyString(file, `${eField}.lootTableId`, obj.lootTableId);
      if (lootTableId && !lootTables[lootTableId]) {
        throw new ContentValidationError(
          file,
          `${eField}.lootTableId`,
          `References unknown loot table "${lootTableId}".`
        );
      }
      const itemId =
        obj.itemId === undefined
          ? undefined
          : assertNonEmptyString(file, `${eField}.itemId`, obj.itemId);
      if (itemId && !items[itemId]) {
        throw new ContentValidationError(
          file,
          `${eField}.itemId`,
          `References unknown item "${itemId}".`
        );
      }
      const quantity =
        obj.quantity === undefined
          ? undefined
          : assertPositiveNumber(file, `${eField}.quantity`, obj.quantity);
      if (quantity !== undefined && !Number.isInteger(quantity)) {
        throw new ContentValidationError(
          file,
          `${eField}.quantity`,
          'quantity must be a positive integer.'
        );
      }
      return {
        id,
        templateId,
        x,
        y,
        ...(angle === undefined ? {} : { angle }),
        ...(lootTableId === undefined ? {} : { lootTableId }),
        ...(itemId === undefined ? {} : { itemId }),
        ...(quantity === undefined ? {} : { quantity }),
      };
    });
  }

  return {
    defaults,
    items,
    lootTables,
    objectTemplates,
    extraWorldObjects,
  };
}

export function validateInventoryCatalog(
  raw: unknown,
  file = 'data/inventory.json'
): InventoryDataCatalog {
  const root = assertObject(file, '(root)', raw);
  const maxSlots = assertPositiveNumber(file, 'maxSlots', root.maxSlots);
  const maxWeightKg = assertPositiveNumber(
    file,
    'maxWeightKg',
    root.maxWeightKg
  );
  const defaultStackLimit = assertPositiveNumber(
    file,
    'defaultStackLimit',
    root.defaultStackLimit
  );

  if (!Number.isInteger(maxSlots)) {
    throw new ContentValidationError(
      file,
      'maxSlots',
      'Expected a positive integer.'
    );
  }
  if (!Number.isInteger(defaultStackLimit)) {
    throw new ContentValidationError(
      file,
      'defaultStackLimit',
      'Expected a positive integer.'
    );
  }

  let startingEquipped: Partial<Record<EquipmentSlotId, string>> | undefined;
  if (root.startingEquipped !== undefined) {
    const equippedRaw = assertObject(file, 'startingEquipped', root.startingEquipped);
    startingEquipped = {};
    for (const [slotKey, rawItemId] of Object.entries(equippedRaw)) {
      if (!EQUIPMENT_SLOT_IDS.includes(slotKey as EquipmentSlotId)) {
        throw new ContentValidationError(
          file,
          `startingEquipped.${slotKey}`,
          `Unsupported equipment slot "${slotKey}".`
        );
      }
      startingEquipped[slotKey as EquipmentSlotId] = assertNonEmptyString(
        file,
        `startingEquipped.${slotKey}`,
        rawItemId
      );
    }
  }

  return {
    maxSlots,
    maxWeightKg,
    defaultStackLimit,
    ...(startingEquipped ? { startingEquipped } : {}),
  };
}


