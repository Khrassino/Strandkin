import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { Hand } from 'lucide-react';
import { getLocalizedText } from '../../game/dataValidator';
import type { InventoryHudItemSnapshot } from '../../game/inventory';
import type { LocaleId, LocaleTexts } from '../../i18n/texts';
import { ItemGlyph } from './itemVisuals';

interface HandSlotPanelProps {
  texts: LocaleTexts;
  locale: LocaleId;
  inHand: InventoryHudItemSnapshot | null;
  selected: boolean;
  dragging: boolean;
  dragHovered: boolean;
  dragActive: boolean;
  variant: 'classic' | 'docked';
  onClick: () => void;
  onContextMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
}

export function HandSlotPanel({
  texts,
  locale,
  inHand,
  selected,
  dragging,
  dragHovered,
  dragActive,
  variant,
  onClick,
  onContextMenu,
  onPointerDown,
}: HandSlotPanelProps) {
  const ti = texts.world.inventory;
  const itemName = inHand ? getLocalizedText(inHand.name, locale) : ti.inHandEmpty;

  const borderTone = selected
    ? 'border-[#8FB88A]/80 bg-[#8FB88A]/14'
    : dragHovered && dragActive
      ? 'border-[#8FB88A]/85 bg-[#8FB88A]/20'
      : dragActive
        ? 'border-[#8FB88A]/45 bg-[#8FB88A]/[0.06]'
        : inHand
          ? 'border-white/18 bg-[#111216] hover:border-white/38'
          : 'border-dashed border-white/14 bg-[#0B0C0E] hover:border-white/26';

  if (variant === 'classic') {
    return (
      <button
        type="button"
        data-testid="inventory-hand-slot"
        data-hand-slot="true"
        data-selected={selected ? 'true' : 'false'}
        data-hand-item={inHand?.itemId ?? ''}
        aria-label={`${ti.inHandTitle}: ${itemName}`}
        aria-pressed={selected}
        onClick={onClick}
        onContextMenu={(event) => {
          if (!inHand) return;
          event.preventDefault();
          event.stopPropagation();
          onContextMenu(event);
        }}
        onPointerDown={(event) => {
          if (!inHand) return;
          onPointerDown(event);
        }}
        className={`pointer-events-auto relative flex min-h-[68px] w-[224px] flex-col items-center justify-center gap-1 border px-3 py-2 text-center shadow-2xl transition-colors duration-150 ${
          inHand ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
        } ${dragging ? 'opacity-45' : ''} ${borderTone}`}
      >
        <span className="text-[8.5px] uppercase tracking-[0.14em] text-[#8E9196]">
          {ti.inHandTitle}
        </span>
        <div className="flex items-center gap-2">
          {inHand ? (
            <ItemGlyph
              itemId={inHand.itemId}
              category={inHand.category}
              className="h-4 w-4 shrink-0 text-[#E6E2D8]"
            />
          ) : (
            <Hand className="h-3.5 w-3.5 shrink-0 text-[#5C6066]" aria-hidden="true" />
          )}
          <span
            className={`truncate text-[11px] ${
              inHand ? 'font-medium text-[#ECE8DF]' : 'text-[#6C7076]'
            }`}
          >
            {itemName}
          </span>
          {inHand && inHand.quantity > 1 && (
            <span className="font-mono-tabular border border-white/16 bg-[#070809]/90 px-1 text-[9px] text-[#E6E2D8]">
              ×{inHand.quantity}
            </span>
          )}
        </div>
        {inHand && (
          <span className="font-mono-tabular text-[9px] text-[#9A9E9F]">
            {inHand.totalWeightKg.toFixed(2)} kg · {inHand.gridWidth}×{inHand.gridHeight}
          </span>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid="inventory-hand-slot"
      data-hand-slot="true"
      data-selected={selected ? 'true' : 'false'}
      data-hand-item={inHand?.itemId ?? ''}
      aria-label={`${ti.inHandTitle}: ${itemName}`}
      aria-pressed={selected}
      onClick={onClick}
      onContextMenu={(event) => {
        if (!inHand) return;
        event.preventDefault();
        event.stopPropagation();
        onContextMenu(event);
      }}
      onPointerDown={(event) => {
        if (!inHand) return;
        onPointerDown(event);
      }}
      className={`relative flex h-full min-h-[112px] w-full flex-col items-center justify-between gap-1.5 border px-2.5 py-2 text-center transition-colors duration-150 ${
        inHand ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
      } ${dragging ? 'opacity-45' : ''} ${borderTone}`}
    >
      <span className="w-full truncate text-[8px] uppercase tracking-[0.12em] text-[#8E9196]">
        {ti.inHandTitle}
      </span>
      <div className="flex flex-1 flex-col items-center justify-center gap-1">
        {inHand ? (
          <ItemGlyph
            itemId={inHand.itemId}
            category={inHand.category}
            className="h-5 w-5 shrink-0 text-[#E6E2D8]"
          />
        ) : (
          <Hand className="h-4 w-4 shrink-0 text-[#5C6066]" aria-hidden="true" />
        )}
        <span
          className={`line-clamp-2 w-full text-[10px] leading-[1.2] ${
            inHand ? 'text-[#ECE8DF]' : 'text-[#6C7076]'
          }`}
        >
          {itemName}
        </span>
      </div>
      <span className="font-mono-tabular text-[8.5px] text-[#9A9E9F]">
        {inHand
          ? `${inHand.quantity > 1 ? `×${inHand.quantity} · ` : ''}${inHand.totalWeightKg.toFixed(2)} kg`
          : '—'}
      </span>
    </button>
  );
}
