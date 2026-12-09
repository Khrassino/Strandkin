import type { ReactNode } from 'react';

export interface DetailAction {
  label: string;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
}

export interface DetailContent {
  title: string;
  categoryLabel: string;
  description: string;
  dimensions: { width: number; height: number };
  unitWeightKg: number;
  totalWeightKg?: number;
  quantity?: number;
  maxStack?: number;
  equipSlotLabel?: string;
  compartmentsCount?: number;
  icon: ReactNode;
  actions?: DetailAction[];
}

interface ItemDetailCardProps {
  detail: DetailContent;
  labels: {
    dimensions: string;
    quantity: string;
    weight: string;
    total: string;
    category: string;
    equipSlot: string;
    compartments: string;
    closeAria: string;
  };
  testId?: string;
  className?: string;
  onClose?: () => void;
}

export function ItemDetailCard({
  detail,
  labels,
  testId = 'inventory-detail',
  className,
  onClose,
}: ItemDetailCardProps) {
  return (
    <div
      data-testid={testId}
      aria-live="polite"
      className={`pointer-events-auto flex w-[272px] max-w-[calc(100vw-2rem)] flex-col gap-2 border border-white/16 bg-[#090A0C]/95 p-3 text-xs text-[#E6E2D8] shadow-xl ${
        className ?? ''
      }`}
    >
      <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-white/16 bg-white/[0.04] text-[#E6E2D8]">
            {detail.icon}
          </span>
          <div className="min-w-0">
            <h4 className="truncate text-[12px] font-medium text-[#F1EDE4]">
              {detail.title}
            </h4>
            <p className="text-[9px] uppercase tracking-[0.12em] text-[#9A9E9F]">
              {detail.categoryLabel}
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            aria-label={labels.closeAria}
            onClick={onClose}
            className="border border-white/12 px-1.5 py-0.5 text-[10px] text-[#8E9196] hover:border-white/30 hover:text-[#E6E2D8] cursor-pointer"
          >
            ×
          </button>
        )}
      </div>

      <p className="text-[11px] leading-relaxed text-[#B8B4AA]">
        {detail.description}
      </p>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-white/10 pt-2 font-mono-tabular text-[10px]">
        <div className="flex items-center justify-between gap-1">
          <dt className="uppercase tracking-[0.08em] text-[#8E9196]">
            {labels.dimensions}
          </dt>
          <dd className="text-[#D6D2C9]">
            {detail.dimensions.width}×{detail.dimensions.height}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-1">
          <dt className="uppercase tracking-[0.08em] text-[#8E9196]">
            {labels.weight}
          </dt>
          <dd className="text-[#D6D2C9]">
            {detail.unitWeightKg.toFixed(2)} kg
          </dd>
        </div>
        {detail.quantity !== undefined && (
          <div className="flex items-center justify-between gap-1">
            <dt className="uppercase tracking-[0.08em] text-[#8E9196]">
              {labels.quantity}
            </dt>
            <dd className="text-[#D6D2C9]">
              {detail.quantity}
              {detail.maxStack && detail.maxStack > 1 ? `/${detail.maxStack}` : ''}
            </dd>
          </div>
        )}
        {detail.totalWeightKg !== undefined &&
          detail.quantity !== undefined &&
          detail.quantity > 1 && (
            <div className="flex items-center justify-between gap-1">
              <dt className="uppercase tracking-[0.08em] text-[#8E9196]">
                {labels.total}
              </dt>
              <dd className="text-[#D6D2C9]">
                {detail.totalWeightKg.toFixed(2)} kg
              </dd>
            </div>
          )}
        {detail.equipSlotLabel && (
          <div className="flex items-center justify-between gap-1">
            <dt className="uppercase tracking-[0.08em] text-[#8E9196]">
              {labels.equipSlot}
            </dt>
            <dd className="text-[#D6D2C9]">{detail.equipSlotLabel}</dd>
          </div>
        )}
        {detail.compartmentsCount !== undefined && detail.compartmentsCount > 0 && (
          <div className="flex items-center justify-between gap-1">
            <dt className="uppercase tracking-[0.08em] text-[#8E9196]">
              {labels.compartments}
            </dt>
            <dd className="text-[#D6D2C9]">{detail.compartmentsCount}</dd>
          </div>
        )}
      </dl>

      {detail.actions && detail.actions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-white/10 pt-2">
          {detail.actions.map((action) => (
            <button
              key={action.label}
              type="button"
              disabled={action.disabled}
              onClick={action.onClick}
              className={`border px-2 py-1 text-[9px] uppercase tracking-[0.12em] transition-colors duration-150 cursor-pointer disabled:opacity-40 whitespace-nowrap ${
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
  );
}
