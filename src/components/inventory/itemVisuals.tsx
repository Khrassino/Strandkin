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
  Glasses,
  Hand,
  HardHat,
  Layers,
  Map,
  NotebookPen,
  Package,
  PocketKnife,
  Ribbon,
  Shield,
  Shirt,
  Soup,
  Utensils,
  Wrench,
  type LucideProps,
} from 'lucide-react';
import type {
  EquipmentSlotId,
  InteractiveItemCategory,
} from '../../game/dataValidator';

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
  casual_jacket: Shirt,
  warm_coat: Shirt,
  cargo_pants: Layers,
  field_backpack: Backpack,
  wool_hat: HardHat,
  field_glasses: Glasses,
  wool_scarf: Ribbon,
  work_gloves: Hand,
  trail_boots: Footprints,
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
  clothing: Shirt,
  equipment: Shield,
};

const EQUIPMENT_GLYPHS: Record<EquipmentSlotId, LucideIcon> = {
  head: HardHat,
  glasses: Glasses,
  scarf: Ribbon,
  torso: Shirt,
  hands: Hand,
  legs: Layers,
  feet: Footprints,
  backpack: Backpack,
};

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
  return (
    <Icon
      aria-hidden="true"
      strokeWidth={1.5}
      className={className}
      {...rest}
    />
  );
}

export function EquipmentGlyph({
  slot,
  className,
  ...rest
}: {
  slot: EquipmentSlotId;
} & LucideProps) {
  const Icon = EQUIPMENT_GLYPHS[slot];
  return (
    <Icon
      aria-hidden="true"
      strokeWidth={1.5}
      className={className}
      {...rest}
    />
  );
}
