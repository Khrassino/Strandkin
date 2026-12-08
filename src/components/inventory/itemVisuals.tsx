import type { LucideIcon } from 'lucide-react';
import {
  Backpack,
  Bandage,
  Beef,
  BriefcaseMedical,
  Cable,
  Compass,
  CupSoda,
  Droplet,
  FileText,
  Flame,
  Flashlight,
  Footprints,
  Hand,
  HardHat,
  Layers,
  Map,
  NotebookPen,
  Package,
  PocketKnife,
  Shirt,
  Soup,
  Utensils,
  Watch,
  Wrench,
  type LucideProps,
} from 'lucide-react';
import type { InteractiveItemCategory } from '../../game/dataValidator';

const ITEM_GLYPHS: Record<string, LucideIcon> = {
  water_bottle: Droplet,
  metal_canteen: CupSoda,
  protein_ration: Beef,
  canned_beans: Soup,
  bandage_roll: Bandage,
  first_aid_pouch: BriefcaseMedical,
  thermal_blanket: Layers,
  pocket_flashlight: Flashlight,
  waterproof_matches: Flame,
  folding_knife: PocketKnife,
  field_compass: Compass,
  frayed_rope: Cable,
  rusted_utensils: Utensils,
  illegible_notebook: NotebookPen,
  old_map: Map,
};

const CATEGORY_GLYPHS: Record<InteractiveItemCategory, LucideIcon> = {
  water: Droplet,
  food: Soup,
  medical: BriefcaseMedical,
  tool: Wrench,
  light: Flashlight,
  fuel: Flame,
  material: Layers,
  document: FileText,
};

const EQUIPMENT_GLYPHS = {
  head: HardHat,
  torso: Shirt,
  hands: Hand,
  legs: Layers,
  feet: Footprints,
  backpack: Backpack,
  accessory: Watch,
} satisfies Record<string, LucideIcon>;

export function ItemGlyph({
  itemId,
  category,
  className,
  ...rest
}: {
  itemId: string;
  category?: InteractiveItemCategory;
} & LucideProps) {
  const Icon =
    ITEM_GLYPHS[itemId] ??
    (category ? CATEGORY_GLYPHS[category] : undefined) ??
    Package;
  return <Icon aria-hidden="true" strokeWidth={1.5} className={className} {...rest} />;
}

export function EquipmentGlyph({
  slot,
  className,
  ...rest
}: {
  slot: keyof typeof EQUIPMENT_GLYPHS;
} & LucideProps) {
  const Icon = EQUIPMENT_GLYPHS[slot];
  return <Icon aria-hidden="true" strokeWidth={1.5} className={className} {...rest} />;
}
