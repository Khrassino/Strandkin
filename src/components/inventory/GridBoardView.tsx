import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { getLocalizedText } from '../../game/dataValidator';
import type {
  InteractiveItemCategory,
  LocalizedText,
} from '../../game/dataValidator';
import type { ContainerGridSlotSnapshot } from '../../game/interaction';
import {
  effectiveGridSize,
  type GridBoard,
  type GridItemShape,
} from '../../game/gridInventory';
import type { LocaleId } from '../../i18n/texts';
import { ItemGlyph } from './itemVisuals';

export interface GridBoardItem extends GridItemShape {
  uid: string;
  itemId: string;
  category: InteractiveItemCategory;
  name: LocalizedText;
  quantity: number;
}

export interface GridHoverPreview {
  uid: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotated: boolean;
  valid: boolean;
}

interface GridBoardViewProps {
  boardId: string;
  board: GridBoard;
  items: readonly GridBoardItem[];
  maskedSlots?: readonly ContainerGridSlotSnapshot[];
  locale: LocaleId;
  cellSizePx?: number;
  selectionUid?: string | null;
  draggingUid?: string | null;
  hover?: GridHoverPreview | null;
  ariaLabel: string;
  className?: string;
  onItemClick: (uid: string) => void;
  onItemPointerDown?: (
    event: ReactPointerEvent<HTMLButtonElement>,
    uid: string
  ) => void;
  onItemHover?: (uid: string | null, clientX?: number, clientY?: number) => void;
  onItemContextMenu?: (
    event: ReactMouseEvent<HTMLButtonElement>,
    uid: string
  ) => void;
  onMaskedSlotClick?: (instanceId: string) => void;
  onCellClick?: (x: number, y: number) => void;
}

export function GridBoardView({
  boardId,
  board,
  items,
  maskedSlots,
  locale,
  cellSizePx = 34,
  selectionUid,
  draggingUid,
  hover,
  ariaLabel,
  className,
  onItemClick,
  onItemPointerDown,
  onItemHover,
  onItemContextMenu,
  onMaskedSlotClick,
  onCellClick,
}: GridBoardViewProps) {
  const boardWidthPx = board.cols * cellSizePx;
  const boardHeightPx = board.rows * cellSizePx;

  return (
    <div
      role="grid"
      aria-label={ariaLabel}
      data-testid="grid-board"
      data-board-id={boardId}
      data-cols={board.cols}
      data-rows={board.rows}
      data-cell-px={cellSizePx}
      className={`relative shrink-0 select-none overflow-hidden border border-white/14 bg-[#0B0C0E] ${
        className ?? ''
      }`}
      style={{
        width: `${boardWidthPx}px`,
        height: `${boardHeightPx}px`,
      }}
      onClick={(event) => {
        if (!onCellClick) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const x = Math.floor((event.clientX - rect.left) / cellSizePx);
        const y = Math.floor((event.clientY - rect.top) / cellSizePx);
        if (x >= 0 && y >= 0 && x < board.cols && y < board.rows) {
          onCellClick(x, y);
        }
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 grid"
        style={{
          gridTemplateColumns: `repeat(${board.cols}, ${cellSizePx}px)`,
          gridTemplateRows: `repeat(${board.rows}, ${cellSizePx}px)`,
        }}
      >
        {Array.from({ length: board.cols * board.rows }, (_, index) => {
          const x = index % board.cols;
          const y = Math.floor(index / board.cols);
          return (
            <div
              key={`cell-${x}-${y}`}
              className="border-r border-b border-white/[0.06]"
            />
          );
        })}
      </div>

      {/* Masked undiscovered container objects (rendered strictly without item metadata) */}
      {maskedSlots?.map((slot) => {
        if (slot.discovered) return null;
        const wCells = slot.gridRotated ? slot.gridHeight : slot.gridWidth;
        const hCells = slot.gridRotated ? slot.gridWidth : slot.gridHeight;
        const leftPx = slot.gridX * cellSizePx;
        const topPx = slot.gridY * cellSizePx;
        const widthPx = wCells * cellSizePx;
        const heightPx = hCells * cellSizePx;
        const pct = Math.round(slot.progressRatio * 100);

        return (
          <div
            key={slot.instanceId}
            className="absolute p-[2px]"
            style={{
              left: `${leftPx}px`,
              top: `${topPx}px`,
              width: `${widthPx}px`,
              height: `${heightPx}px`,
            }}
          >
            <button
              type="button"
              data-testid={`container-masked-slot-${slot.instanceId}`}
              data-focused={slot.isFocused ? 'true' : 'false'}
              data-search-state={slot.searchState}
              aria-label={`? (${pct}%)`}
              onClick={(event) => {
                event.stopPropagation();
                onMaskedSlotClick?.(slot.instanceId);
              }}
              className={`relative flex h-full w-full cursor-pointer flex-col items-center justify-center overflow-hidden border transition-colors duration-150 ${
                slot.isFocused
                  ? 'border-[#D6B36A]/85 bg-[#D6B36A]/14 text-[#F1EDE4]'
                  : 'border-dashed border-white/18 bg-[#121418]/90 text-[#9A9E9F] hover:border-white/36 hover:text-[#E6E2D8]'
              }`}
            >
              <span className="font-mono-tabular text-[12px] font-medium leading-none">
                ?
              </span>
              {slot.progressRatio > 0 && (
                <div className="absolute inset-x-1 bottom-1 h-[3px] overflow-hidden bg-white/12">
                  <div
                    className={`h-full transition-[width] duration-100 ${
                      slot.isFocused ? 'bg-[#D6B36A]' : 'bg-[#C8BFA8]/70'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </button>
          </div>
        );
      })}

      {/* Visible items */}
      {items.map((item) => {
        const placement = board.placements.find((entry) => entry.uid === item.uid);
        if (!placement) return null;
        const size = effectiveGridSize(item, placement.rotated);
        const isSelected = selectionUid === item.uid;
        const isDragging = draggingUid === item.uid;
        const showName = size.width >= 2 || (size.width === 1 && size.height >= 2);
        const label = `${getLocalizedText(item.name, locale)}${
          item.quantity > 1 ? ` ×${item.quantity}` : ''
        }`;

        return (
          <div
            key={item.uid}
            className="absolute p-[2px] transition-[left,top,width,height] duration-150"
            style={{
              left: `${placement.x * cellSizePx}px`,
              top: `${placement.y * cellSizePx}px`,
              width: `${size.width * cellSizePx}px`,
              height: `${size.height * cellSizePx}px`,
            }}
          >
            <button
              type="button"
              data-testid={`grid-item-${item.itemId}`}
              data-instance-id={item.uid}
              data-selected={isSelected ? 'true' : 'false'}
              aria-label={label}
              aria-pressed={isSelected}
              onClick={(event) => {
                event.stopPropagation();
                onItemClick(item.uid);
              }}
              onPointerDown={(event) => {
                onItemPointerDown?.(event, item.uid);
              }}
              onPointerEnter={(event) => {
                onItemHover?.(item.uid, event.clientX, event.clientY);
              }}
              onPointerMove={(event) => {
                onItemHover?.(item.uid, event.clientX, event.clientY);
              }}
              onPointerLeave={() => {
                onItemHover?.(null);
              }}
              onContextMenu={(event) => {
                if (!onItemContextMenu) return;
                event.preventDefault();
                event.stopPropagation();
                onItemContextMenu(event, item.uid);
              }}
              className={`group relative flex h-full w-full cursor-grab flex-col items-center justify-center gap-0.5 overflow-hidden border px-1 py-0.5 text-[#E6E2D8] transition-[border-color,background-color,opacity,transform] duration-150 active:cursor-grabbing ${
                isDragging ? 'opacity-35 scale-[0.98]' : 'opacity-100 scale-100'
              } ${
                isSelected
                  ? 'border-[#8FB88A] bg-[#8FB88A]/18 text-[#F4F1EA]'
                  : 'border-white/18 bg-[#121418] hover:border-white/40 hover:bg-[#17191E]'
              }`}
            >
              <ItemGlyph
                itemId={item.itemId}
                category={item.category}
                className={`${
                  size.width >= 2 && size.height >= 2 ? 'h-5 w-5' : 'h-4 w-4'
                } shrink-0`}
              />
              {showName && (
                <span className="line-clamp-1 w-full text-center text-[8px] leading-none text-[#C8BFA8]">
                  {getLocalizedText(item.name, locale)}
                </span>
              )}
              {item.quantity > 1 && (
                <span className="absolute right-0.5 top-0.5 border border-white/18 bg-[#070809]/92 px-1 font-mono-tabular text-[8px] leading-[1.2] text-[#E6E2D8]">
                  {item.quantity}
                </span>
              )}
              {placement.rotated && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0.5 left-0.5 font-mono-tabular text-[8px] leading-none text-[#8FB88A]"
                >
                  ↻
                </span>
              )}
            </button>
          </div>
        );
      })}

      {/* Drag drop target highlight: green when valid, muted neutral slate/amber when invalid */}
      {hover && (
        <div
          aria-hidden="true"
          data-testid="grid-drop-preview"
          data-valid={hover.valid ? 'true' : 'false'}
          className={`pointer-events-none absolute border-2 transition-[left,top,width,height,border-color,background-color] duration-75 ${
            hover.valid
              ? 'border-[#8FB88A] bg-[#8FB88A]/22'
              : 'border-[#B09A7A] bg-[#B09A7A]/18'
          }`}
          style={{
            left: `${hover.x * cellSizePx}px`,
            top: `${hover.y * cellSizePx}px`,
            width: `${(hover.rotated ? hover.height : hover.width) * cellSizePx}px`,
            height: `${(hover.rotated ? hover.width : hover.height) * cellSizePx}px`,
          }}
        />
      )}
    </div>
  );
}
