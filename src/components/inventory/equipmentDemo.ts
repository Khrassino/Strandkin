import type { LocalizedText } from '../../game/dataValidator';

export type EquipmentSlotId =
  | 'head'
  | 'torso'
  | 'hands'
  | 'legs'
  | 'feet'
  | 'backpack'
  | 'accessory';

export const EQUIPMENT_SLOT_ORDER: readonly EquipmentSlotId[] = [
  'head',
  'torso',
  'hands',
  'legs',
  'feet',
  'backpack',
  'accessory',
];

export interface DemoEquipmentPiece {
  id: string;
  slot: EquipmentSlotId;
  name: LocalizedText;
  description: LocalizedText;
  weightKg: number;
  width: number;
  height: number;
}

/**
 * Small, self-contained demo loadout. Equipment does not touch the real run
 * inventory yet; the panel exists to validate slot layout and interactions.
 */
export const DEMO_EQUIPMENT: Record<string, DemoEquipmentPiece> = {
  cap_wool: {
    id: 'cap_wool',
    slot: 'head',
    name: { 'pt-BR': 'Gorro de lã', en: 'Wool cap' },
    description: {
      'pt-BR': 'Gorro tricotado, gasto nas bordas, mas ainda quente.',
      en: 'Knitted cap, frayed at the edges but still warm.',
    },
    weightKg: 0.09,
    width: 2,
    height: 2,
  },
  jacket_field: {
    id: 'jacket_field',
    slot: 'torso',
    name: { 'pt-BR': 'Jaqueta de campo', en: 'Field jacket' },
    description: {
      'pt-BR': 'Camada externa resistente ao vento, com bolsos rasos.',
      en: 'Wind-resistant outer layer with shallow pockets.',
    },
    weightKg: 0.95,
    width: 2,
    height: 3,
  },
  gloves_work: {
    id: 'gloves_work',
    slot: 'hands',
    name: { 'pt-BR': 'Luvas de trabalho', en: 'Work gloves' },
    description: {
      'pt-BR': 'Couro curtido com reforço nas palmas.',
      en: 'Tanned leather with reinforced palms.',
    },
    weightKg: 0.14,
    width: 1,
    height: 2,
  },
  pants_cargo: {
    id: 'pants_cargo',
    slot: 'legs',
    name: { 'pt-BR': 'Calça cargo', en: 'Cargo pants' },
    description: {
      'pt-BR': 'Tecido grosso com bolsos laterais e joelhos reforçados.',
      en: 'Heavy cloth with side pockets and reinforced knees.',
    },
    weightKg: 0.72,
    width: 2,
    height: 3,
  },
  boots_trail: {
    id: 'boots_trail',
    slot: 'feet',
    name: { 'pt-BR': 'Botas de trilha', en: 'Trail boots' },
    description: {
      'pt-BR': 'Solado aderente, cadarço substituído e impermeabilização parcial.',
      en: 'Grippy sole, replaced laces and partial waterproofing.',
    },
    weightKg: 0.86,
    width: 2,
    height: 2,
  },
  pack_canvas: {
    id: 'pack_canvas',
    slot: 'backpack',
    name: { 'pt-BR': 'Mochila de lona', en: 'Canvas backpack' },
    description: {
      'pt-BR': 'Carga principal, com alças ajustadas e costura reforçada.',
      en: 'Main load carrier with adjusted straps and reinforced stitching.',
    },
    weightKg: 1.25,
    width: 2,
    height: 3,
  },
  watch_field: {
    id: 'watch_field',
    slot: 'accessory',
    name: { 'pt-BR': 'Relógio de campo', en: 'Field watch' },
    description: {
      'pt-BR': 'Pulseira de tecido e mostrador riscado. Ainda funciona.',
      en: 'Fabric strap and scratched dial. Still ticking.',
    },
    weightKg: 0.07,
    width: 1,
    height: 1,
  },
  shell_rain: {
    id: 'shell_rain',
    slot: 'torso',
    name: { 'pt-BR': 'Capa de chuva', en: 'Rain shell' },
    description: {
      'pt-BR': 'Camada leve e dobrada, útil contra vento e chuva.',
      en: 'Light, folded shell that sheds wind and rain.',
    },
    weightKg: 0.48,
    width: 2,
    height: 3,
  },
  scarf_wool: {
    id: 'scarf_wool',
    slot: 'accessory',
    name: { 'pt-BR': 'Cachecol de lã', en: 'Wool scarf' },
    description: {
      'pt-BR': 'Faixa comprida de lã, quente mesmo úmida.',
      en: 'Long wool band that stays warm even when damp.',
    },
    weightKg: 0.12,
    width: 1,
    height: 1,
  },
};

export const INITIAL_EQUIPPED: Partial<Record<EquipmentSlotId, string>> = {
  head: 'cap_wool',
  torso: 'jacket_field',
  hands: 'gloves_work',
  legs: 'pants_cargo',
  feet: 'boots_trail',
  backpack: 'pack_canvas',
};

export const INITIAL_EQUIPMENT_STASH: readonly string[] = [
  'watch_field',
  'shell_rain',
  'scarf_wool',
];

export function getDemoEquipment(id: string): DemoEquipmentPiece | undefined {
  return DEMO_EQUIPMENT[id];
}
