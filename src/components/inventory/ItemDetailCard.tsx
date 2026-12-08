import type { ReactNode } from 'react';

export interface DetailAction {
  label: string;
  onClick: () => void;
  primary?: boolean;
}

export interface DetailContent {
  kind: 'item' | 'equipment';
  title: string;
  subtitle?: string;
  description: string;
  dimensions?: { width: number; height: number };
  weightKg?: number;
  totalWeightKg?: number;
  quantity?: number;
  icon: ReactNode;
  actions?: DetailAction[];
}

interface ItemDetailCardProps {
  emptyHint: string;
  keyboardHint: string;
  detail: DetailContent | null;
  labels: {
    dimensions: string;
    quantity: string;
    weight: string;
    total: string;
  };
}

function formatKg(value: number): string {
  return value.toFixed(2);
}

export function ItemDetailCard({
  emptyHint,
  keyboardHint,
  detail,
  labels,
}: ItemDetailCardProps) {
  return (
    <div
      data-testid="inventory-detail"
      className="border-t border-white/10 bg-[#0A0B0D]/96 px-3.5 py-2.5 sm:px-4"
      aria-live="polite"
    >
      {!detail ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[10px] text-[#7D8085]">
          <span>{emptyHint}</span>
          <span className="font-mono-tabular uppercase tracking-[0.1em] text-[#8E9196]">
            {keyboardHint}
          </span>
        </div>
      ) : (
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center border border-white/14 bg-white/[0.04] text-[#D6D2C9]">
            {detail.icon}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h4 className="truncate text-[12px] font-medium text-[#F1EDE4]">
                {detail.title}
              </h4>
              {detail.subtitle && (
                <span className="text-[9px] uppercase tracking-[0.14em] text-[#8E9196]">
                  {detail.subtitle}
                </span>
              )}
            </div>

            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-tabular text-[9px] uppercase tracking-[0.08em] text-[#9A9E9F]">
              {detail.dimensions && (
                <span>
                  {labels.dimensions} {detail.dimensions.width} ×{' '}
                  {detail.dimensions.height}
                </span>
              )}
              {detail.weightKg !== undefined && (
                <span>
                  {labels.weight} {formatKg(detail.weightKg)} kg
                </span>
              )}
              {detail.totalWeightKg !== undefined &&
                detail.totalWeightKg !== detail.weightKg && (
                  <span>
                    {labels.total} {formatKg(detail.totalWeightKg)} kg
                  </span>
                )}
              {detail.quantity !== undefined && detail.quantity > 1 && (
                <span>
                  {labels.quantity} ×{detail.quantity}
                </span>
              )}
            </div>

            <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-[#B8B4AA]">
              {detail.description}
            </p>
          </div>

          {detail.actions && detail.actions.length > 0 && (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
              {detail.actions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={action.onClick}
                  className={`border px-2.5 py-1.5 text-[9px] uppercase tracking-[0.14em] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                    action.primary
                      ? 'border-white/38 bg-white/[0.12] text-[#F4F1EA] hover:bg-white/[0.18]'
                      : 'border-white/16 bg-white/[0.04] text-[#D6D2C9] hover:border-white/32 hover:bg-white/[0.1]'
                  }`}
                >
                  {action.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
