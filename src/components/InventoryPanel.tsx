import { getLocalizedText } from '../game/dataValidator';
import type {
  InventoryHudSnapshot,
  InventoryRefusalReason,
} from '../game/inventory';
import { LocaleId, LocaleTexts } from '../i18n/texts';
import { ItemGlyph } from './inventory/itemVisuals';

interface InventoryPanelProps {
  texts: LocaleTexts;
  locale: LocaleId;
  snapshot: InventoryHudSnapshot;
  refusal: InventoryRefusalReason | null;
}

export function InventoryPanel({
  texts,
  locale,
  snapshot,
  refusal,
}: InventoryPanelProps) {
  const ti = texts.world.inventory;
  const weightRatio = Math.max(
    0,
    Math.min(1, snapshot.currentWeightKg / Math.max(0.001, snapshot.maxWeightKg))
  );
  const nearCapacity = weightRatio >= 0.9;
  const refusalText =
    refusal === 'weight'
      ? ti.refusedWeight
      : refusal === 'slots'
        ? ti.refusedSlots
        : null;

  return (
    <div
      data-testid="inventory-panel"
      data-used-slots={String(snapshot.usedSlots)}
      data-max-slots={String(snapshot.maxSlots)}
      data-current-weight={snapshot.currentWeightKg.toFixed(2)}
      data-max-weight={snapshot.maxWeightKg.toFixed(1)}
      aria-label={ti.title}
      className="pointer-events-auto fixed right-4 top-1/2 z-20 max-h-[60vh] w-[264px] -translate-y-1/2 overflow-hidden border border-white/14 bg-[#090A0C]/88 text-xs text-[#E6E2D8] sm:right-5"
    >
      <div className="flex items-baseline justify-between gap-2 border-b border-white/10 px-3 py-2">
        <h3 className="font-display text-[12px] font-semibold uppercase tracking-[0.16em] text-[#F1EDE4]">
          {ti.title}
        </h3>
        <span
          data-testid="inventory-slot-count"
          className="font-mono-tabular text-[10px] uppercase tracking-[0.1em] text-[#C8BFA8] whitespace-nowrap"
        >
          {snapshot.usedSlots} {ti.slotsLabel}
        </span>
      </div>

      <div className="px-3 pt-2">
        <div className="flex items-center justify-between gap-2 font-mono-tabular text-[10px] uppercase tracking-[0.1em]">
          <span className="text-[#8E9196]">{ti.weightLabel}</span>
          <span
            data-testid="inventory-weight"
            className={nearCapacity ? 'text-[#D6B36A]' : 'text-[#C8BFA8]'}
          >
            {snapshot.currentWeightKg.toFixed(2)} /{' '}
            {snapshot.maxWeightKg.toFixed(1)} kg
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(weightRatio * 100)}
          aria-label={ti.weightLabel}
          className="mt-1 h-1.5 w-full overflow-hidden bg-white/10"
        >
          <div
            className={`h-full transition-[width] duration-150 ${
              nearCapacity ? 'bg-[#D6B36A]' : 'bg-[#8FB88A]'
            }`}
            style={{ width: `${weightRatio * 100}%` }}
          />
        </div>
      </div>

      {refusalText && (
        <div
          role="status"
          data-testid="inventory-refusal"
          className="mx-3 mt-2 border border-[#B09A7A]/55 bg-[#B09A7A]/14 px-2 py-1.5 text-[10px] uppercase tracking-[0.1em] text-[#E8DFC8]"
        >
          {refusalText}
        </div>
      )}

      <div className="mt-2 border-t border-white/10 px-2.5 pb-2.5 pt-2">
        {snapshot.items.length === 0 ? (
          <p
            data-testid="inventory-empty"
            className="px-1 py-1 text-[11px] text-[#7D8085]"
          >
            {ti.empty}
          </p>
        ) : (
          <ul
            data-testid="inventory-items"
            className="max-h-[40vh] space-y-1.5 overflow-y-auto pr-0.5"
          >
            {snapshot.items.map((item) => {
              const categoryLabel =
                texts.world.interaction.categories[item.category];
              return (
                <li
                  key={item.instanceId}
                  data-testid={`inventory-item-${item.itemId}`}
                  data-instance-id={item.instanceId}
                  className="flex items-start gap-2 border border-white/10 bg-[#0D0E10]/90 px-2 py-1.5"
                >
                  <span
                    aria-hidden="true"
                    title={categoryLabel}
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border border-white/14 bg-white/[0.04] text-[#C8BFA8]"
                  >
                    <ItemGlyph
                      itemId={item.itemId}
                      category={item.category}
                      className="h-3.5 w-3.5"
                    />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] text-[#ECE8DF]">
                      {getLocalizedText(item.name, locale)}{' '}
                      <span className="font-mono-tabular text-[#C8BFA8]">
                        ×{item.quantity}
                      </span>
                    </div>
                    <div className="font-mono-tabular text-[10px] text-[#7F8388]">
                      {categoryLabel} · {item.totalWeightKg.toFixed(2)} kg
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
