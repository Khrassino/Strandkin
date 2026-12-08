import type { DragEvent } from 'react';
import { getLocalizedText } from '../../game/dataValidator';
import type { LocaleId, LocaleTexts } from '../../i18n/texts';
import {
  getDemoEquipment,
  type EquipmentSlotId,
} from './equipmentDemo';
import { EquipmentGlyph } from './itemVisuals';

interface EquipmentPanelProps {
  texts: LocaleTexts;
  locale: LocaleId;
  equipped: Partial<Record<EquipmentSlotId, string>>;
  stash: readonly string[];
  selectedGearId: string | null;
  selectedSlot: EquipmentSlotId | null;
  hoverSlot: EquipmentSlotId | null;
  onSlotClick: (slot: EquipmentSlotId) => void;
  onStashClick: (gearId: string) => void;
  onGearDragStart: (gearId: string) => void;
  onGearDragEnd: () => void;
  onSlotDragOver: (slot: EquipmentSlotId) => void;
  onSlotDrop: (slot: EquipmentSlotId) => void;
  onStashDrop: () => void;
}

interface EquipmentSlotButtonProps {
  slot: EquipmentSlotId;
  label: string;
  gearId: string | undefined;
  selected: boolean;
  compatible: boolean;
  hovered: boolean;
  locale: LocaleId;
  emptyLabel: string;
  onSelect: () => void;
  onDragStart: (gearId: string) => void;
  onDragEnd: () => void;
  onDragOver: () => void;
  onDrop: () => void;
}

function EquipmentSlotButton({
  slot,
  label,
  gearId,
  selected,
  compatible,
  hovered,
  locale,
  emptyLabel,
  onSelect,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
}: EquipmentSlotButtonProps) {
  const gear = gearId ? getDemoEquipment(gearId) : undefined;
  return (
    <div
      className={`flex min-h-[62px] flex-col gap-1 border p-1.5 transition-colors duration-100 ${
        selected
          ? 'border-[#8FB88A]/65 bg-[#8FB88A]/12'
          : hovered
            ? compatible
              ? 'border-[#8FB88A]/60 bg-[#8FB88A]/10'
              : 'border-[#C85A46]/60 bg-[#C85A46]/10'
            : compatible
              ? 'border-[#8FB88A]/35 bg-[#8FB88A]/[0.05]'
              : 'border-white/12 bg-[#0D0E10]'
      }`}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        onDragOver();
      }}
      onDrop={(event) => {
        event.preventDefault();
        onDrop();
      }}
    >
      <span className="text-[8px] uppercase tracking-[0.14em] text-[#8E9196]">
        {label}
      </span>
      <button
        type="button"
        draggable={Boolean(gear)}
        data-testid={`equipment-slot-${slot}`}
        data-gear-id={gear?.id ?? ''}
        aria-label={`${label}: ${gear ? getLocalizedText(gear.name, locale) : emptyLabel}`}
        title={gear ? getLocalizedText(gear.name, locale) : emptyLabel}
        onClick={onSelect}
        onDragStart={(event) => {
          if (!gear) return;
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData(
            'application/x-strandkin-equipment',
            JSON.stringify({ gearId: gear.id })
          );
          onDragStart(gear.id);
        }}
        onDragEnd={onDragEnd}
        className={`flex min-h-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 border px-0.5 py-1 text-center transition-colors duration-100 ${
          gear
            ? 'border-white/14 bg-[#121317] text-[#E6E2D8] hover:border-white/36'
            : 'border-dashed border-white/14 bg-transparent text-[#7D8085] hover:border-white/28'
        }`}
      >
        <EquipmentGlyph slot={slot} className="h-4 w-4 shrink-0" />
        <span className="line-clamp-2 w-full text-[8px] leading-[1.1]">
          {gear ? getLocalizedText(gear.name, locale) : emptyLabel}
        </span>
      </button>
    </div>
  );
}

export function EquipmentPanel({
  texts,
  locale,
  equipped,
  stash,
  selectedGearId,
  selectedSlot,
  hoverSlot,
  onSlotClick,
  onStashClick,
  onGearDragStart,
  onGearDragEnd,
  onSlotDragOver,
  onSlotDrop,
  onStashDrop,
}: EquipmentPanelProps) {
  const ti = texts.world.inventory;
  const selectedGear = selectedGearId
    ? getDemoEquipment(selectedGearId)
    : undefined;

  const renderSlot = (slot: EquipmentSlotId) => (
    <EquipmentSlotButton
      key={slot}
      slot={slot}
      label={ti.equipmentSlots[slot]}
      gearId={equipped[slot]}
      selected={selectedSlot === slot}
      compatible={Boolean(
        selectedGear && selectedGear.slot === slot && !equipped[slot]
      )}
      hovered={hoverSlot === slot}
      locale={locale}
      emptyLabel={ti.slotEmpty}
      onSelect={() => onSlotClick(slot)}
      onDragStart={onGearDragStart}
      onDragEnd={onGearDragEnd}
      onDragOver={() => onSlotDragOver(slot)}
      onDrop={() => onSlotDrop(slot)}
    />
  );

  return (
    <section
      aria-label={ti.equipmentTitle}
      data-testid="equipment-panel"
      className="flex min-w-0 flex-col border border-white/12 bg-[#090A0C]/92"
    >
      <div className="flex items-baseline justify-between gap-2 border-b border-white/10 px-3 py-2.5">
        <h3 className="font-display text-[13px] font-semibold uppercase tracking-[0.16em] text-[#F1EDE4]">
          {ti.equipmentTitle}
        </h3>
        <span className="border border-white/14 px-1.5 py-0.5 font-mono-tabular text-[8px] uppercase tracking-[0.16em] text-[#8E9196]">
          {ti.equipmentDemoTag}
        </span>
      </div>

      <div className="px-3 pb-1 pt-2.5">
        <p className="text-[10px] leading-relaxed text-[#8E9196]">
          {ti.equipmentHint}
        </p>
      </div>

      <div className="grid grid-cols-[1fr_1.12fr_1fr] grid-rows-[auto_auto_auto_auto] gap-1.5 px-2.5 pb-2">
        <div className="col-start-2 row-start-1">{renderSlot('head')}</div>
        <div className="col-start-1 row-start-2">{renderSlot('torso')}</div>
        <div className="col-start-3 row-start-2">{renderSlot('hands')}</div>
        <div className="col-start-1 row-start-3">{renderSlot('backpack')}</div>
        <div className="col-start-3 row-start-3">{renderSlot('accessory')}</div>
        <div className="col-start-1 row-start-4">{renderSlot('legs')}</div>
        <div className="col-start-3 row-start-4">{renderSlot('feet')}</div>

        <div className="col-start-2 row-span-3 row-start-2 flex items-center justify-center py-1">
          <svg
            viewBox="0 0 64 150"
            aria-hidden="true"
            className="h-full max-h-[184px] w-auto text-[#E6E2D8]/20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="32" cy="14" r="10" />
            <path d="M24 25 Q32 30 40 25" />
            <path d="M24 30 Q18 36 17 55 L15 84" />
            <path d="M40 30 Q46 36 47 55 L49 84" />
            <path d="M24 31 Q32 35 40 31 L42 74 L22 74 Z" />
            <path d="M22 74 L24 112 L22 146" />
            <path d="M42 74 L40 112 L42 146" />
            <path d="M24 112 L40 112" />
            <path d="M22 146 L16 148" />
            <path d="M42 146 L48 148" />
          </svg>
        </div>
      </div>

      <div
        className="mt-auto border-t border-white/10 px-2.5 pb-2.5 pt-2"
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
        }}
        onDrop={(event) => {
          event.preventDefault();
          onStashDrop();
        }}
      >
        <div className="flex items-center justify-between gap-2 text-[9px] uppercase tracking-[0.14em] text-[#8E9196]">
          <span>{ti.stashHeading}</span>
          <span className="font-mono-tabular text-[#C8BFA8]">{stash.length}</span>
        </div>

        {stash.length === 0 ? (
          <p className="mt-1.5 border border-dashed border-white/12 px-2 py-2 text-[10px] text-[#7D8085]">
            {ti.slotEmpty}
          </p>
        ) : (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {stash.map((gearId) => {
              const gear = getDemoEquipment(gearId);
              if (!gear) return null;
              const selected = selectedGearId === gearId;
              return (
                <button
                  key={gearId}
                  type="button"
                  draggable
                  data-testid={`equipment-stash-${gearId}`}
                  aria-pressed={selected}
                  title={getLocalizedText(gear.name, locale)}
                  onClick={() => onStashClick(gearId)}
                  onDragStart={(event: DragEvent<HTMLButtonElement>) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData(
                      'application/x-strandkin-equipment',
                      JSON.stringify({ gearId: gear.id })
                    );
                    onGearDragStart(gear.id);
                  }}
                  onDragEnd={onGearDragEnd}
                  className={`flex cursor-grab items-center gap-1 border px-1.5 py-1 text-[9px] transition-colors duration-100 active:cursor-grabbing ${
                    selected
                      ? 'border-[#8FB88A]/65 bg-[#8FB88A]/12 text-[#F1EDE4]'
                      : 'border-white/14 bg-[#0D0E10] text-[#C8BFA8] hover:border-white/32'
                  }`}
                >
                  <EquipmentGlyph slot={gear.slot} className="h-3 w-3" />
                  <span className="max-w-20 truncate">
                    {getLocalizedText(gear.name, locale)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
