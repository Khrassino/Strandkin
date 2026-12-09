import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import {
  EQUIPMENT_SLOT_IDS,
  getLocalizedText,
  type EquipmentSlotId,
} from '../../game/dataValidator';
import type { InventoryEquippedSlotSnapshot } from '../../game/inventory';
import type { LocaleId, LocaleTexts } from '../../i18n/texts';
import { EquipmentGlyph, ItemGlyph } from './itemVisuals';

interface EquipmentPanelProps {
  texts: LocaleTexts;
  locale: LocaleId;
  equipped: Partial<Record<EquipmentSlotId, InventoryEquippedSlotSnapshot>>;
  selectedSlot: EquipmentSlotId | null;
  draggingEquipSlot: EquipmentSlotId | null;
  dragExpectedSlot: EquipmentSlotId | null;
  hoveredSlot: EquipmentSlotId | null;
  compact?: boolean;
  onSlotClick: (slot: EquipmentSlotId) => void;
  onSlotContextMenu: (
    event: ReactMouseEvent<HTMLButtonElement>,
    slot: EquipmentSlotId
  ) => void;
  onSlotPointerDown: (
    event: ReactPointerEvent<HTMLButtonElement>,
    slot: EquipmentSlotId
  ) => void;
  onSlotHoverEnter: (slot: EquipmentSlotId) => void;
  onSlotHoverLeave: (slot: EquipmentSlotId) => void;
}

export function EquipmentPanel({
  texts,
  locale,
  equipped,
  selectedSlot,
  draggingEquipSlot,
  dragExpectedSlot,
  hoveredSlot,
  compact = false,
  onSlotClick,
  onSlotContextMenu,
  onSlotPointerDown,
  onSlotHoverEnter,
  onSlotHoverLeave,
}: EquipmentPanelProps) {
  const ti = texts.world.inventory;

  return (
    <section
      aria-label={ti.equipmentTitle}
      data-testid="equipment-panel"
      className={`flex min-w-0 flex-col ${
        compact ? 'bg-transparent' : 'border border-white/12 bg-[#090A0C]/94'
      }`}
    >
      {!compact && (
        <div className="flex items-baseline justify-between gap-2 border-b border-white/10 px-3 py-2">
          <h3 className="font-display text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F1EDE4]">
            {ti.equipmentTitle}
          </h3>
          <span className="text-[9px] uppercase tracking-[0.1em] text-[#8E9196]">
            {ti.equipmentHint}
          </span>
        </div>
      )}

      <div className={`grid grid-cols-4 ${compact ? 'gap-1' : 'gap-1.5 p-2.5'}`}>
        {EQUIPMENT_SLOT_IDS.map((slot) => {
          const gear = equipped[slot];
          const isSelected = selectedSlot === slot;
          const isDraggingSource = draggingEquipSlot === slot;
          const isDraggingItem = dragExpectedSlot !== null;
          const isCompatibleTarget = isDraggingItem && dragExpectedSlot === slot;
          const isHovered = hoveredSlot === slot;

          const borderTone = isSelected
            ? 'border-[#8FB88A]/80 bg-[#8FB88A]/14'
            : isHovered && isDraggingItem
              ? isCompatibleTarget
                ? 'border-[#8FB88A]/80 bg-[#8FB88A]/18'
                : 'border-[#B09A7A]/70 bg-[#B09A7A]/12'
              : isCompatibleTarget
                ? 'border-[#8FB88A]/45 bg-[#8FB88A]/[0.07]'
                : gear
                  ? 'border-white/16 bg-[#111216] hover:border-white/35'
                  : 'border-dashed border-white/12 bg-[#0B0C0E] hover:border-white/24';

          const slotLabel = ti.equipmentSlots[slot];
          const itemName = gear ? getLocalizedText(gear.name, locale) : ti.slotEmpty;

          return (
            <button
              key={slot}
              type="button"
              data-testid={`equipment-slot-${slot}`}
              data-equip-slot={slot}
              data-gear-id={gear?.itemId ?? ''}
              data-selected={isSelected ? 'true' : 'false'}
              aria-label={`${slotLabel}: ${itemName}`}
              aria-pressed={isSelected}
              title={
                gear
                  ? `${slotLabel}: ${itemName} (${gear.weightKg.toFixed(2)} kg)`
                  : `${slotLabel}: ${ti.slotEmpty}`
              }
              onClick={() => onSlotClick(slot)}
              onContextMenu={(event) => {
                if (!gear) return;
                event.preventDefault();
                event.stopPropagation();
                onSlotContextMenu(event, slot);
              }}
              onPointerDown={(event) => {
                if (!gear) return;
                onSlotPointerDown(event, slot);
              }}
              onPointerEnter={() => onSlotHoverEnter(slot)}
              onPointerLeave={() => onSlotHoverLeave(slot)}
              className={`relative flex ${
                compact ? 'min-h-[54px]' : 'min-h-[64px]'
              } min-w-0 flex-col items-center justify-between gap-1 border px-1.5 py-1.5 text-center transition-colors duration-150 ${
                gear ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
              } ${isDraggingSource ? 'opacity-45' : ''} ${borderTone}`}
            >
              <span className="w-full truncate text-[8px] uppercase tracking-[0.12em] text-[#8E9196]">
                {slotLabel}
              </span>
              {gear ? (
                <ItemGlyph
                  itemId={gear.itemId}
                  category={gear.category}
                  className="h-4 w-4 shrink-0 text-[#E6E2D8]"
                />
              ) : (
                <EquipmentGlyph
                  slot={slot}
                  className="h-3.5 w-3.5 shrink-0 text-[#5C6066]"
                />
              )}
              <span
                className={`line-clamp-2 w-full text-[9.5px] leading-[1.15] ${
                  gear ? 'text-[#ECE8DF]' : 'text-[#6C7076]'
                }`}
              >
                {itemName}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
