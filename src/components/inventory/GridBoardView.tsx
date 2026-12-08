import type { DragEvent, MouseEvent } from 'react';
import { getLocalizedText } from '../../game/dataValidator';
import type {
  InteractiveItemCategory,
  LocalizedText,
} from '../../game/dataValidator';
import {
  effectiveGridSize,
  type GridBoard,
  type GridItemShape,
} from '../../game/gridInventory';
import type { LocaleId } from '../../i18n/texts';
import { ItemGlyph } from './itemVisuals';

export interface GridBoardItem extends GridItemShape {
  itemId: string;
  category: InteractiveItemCategory;
  name: LocalizedText;
  quantity: number;
}

export interface GridHoverPreview {
  uid: string;
  x: number;
  y: number;
  rotated: boolean;
  valid: boolean;
}

interface GridBoardViewProps {
  board: GridBoard;
  items: readonly GridBoardItem[];
  locale: LocaleId;
  selectionUid?: string | null;
  validOrigins?: ReadonlySet<string> | null;
  hover?: GridHoverPreview | null;
  ariaLabel: string;
  className?: string;
  onItemClick: (uid: string) => void;
  onItemDragStart: (uid: string) => void;
  onItemDragEnd: () => void;
  onCellClick: (x: number, y: number) => void;
  onCellDragOver: (x: number, y: number) => void;
  onCellDrop: (x: number, y: number) => void;
  onDragLeave: () => void;
}

function cellFromEvent(
  event: DragEvent<HTMLDivElement> | MouseEvent<HTMLDivElement>,
  board: GridBoard
): { x: number; y: number } | null {
  const rect = event.currentTarget.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = Math.floor(((event.clientX - rect.left) / rect.width) * board.cols);
  const y = Math.floor(((event.clientY - rect.top) / rect.height) * board.rows);
  if (x < 0 || y < 0 || x >= board.cols || y >= board.rows) return null;
  return { x, y };
}

export function GridBoardView({
  board,
  items,
  locale,
  selectionUid,
  validOrigins,
  hover,
  ariaLabel,
  className,
  onItemClick,
  onItemDragStart,
  onItemDragEnd,
  onCellClick,
  onCellDragOver,
  onCellDrop,
  onDragLeave,
}: GridBoardViewProps) {
  const itemByUid = new Map(items.map((item) => [item.uid, item]));
  const hoverItem = hover ? itemByUid.get(hover.uid) : undefined;
  const hoverSize = hoverItem
    ? effectiveGridSize(hoverItem, hover?.rotated ?? false)
    : null;

  return (
    <div
      role="grid"
      aria-label={ariaLabel}
      data-testid="grid-board"
      data-cols={board.cols}
      data-rows={board.rows}
      className={`relative select-none overflow-hidden border border-white/12 bg-[#0B0C0E] ${
        className ?? ''
      }`}
      style={{ aspectRatio: `${board.cols} / ${board.rows}` }}
      onClick={(event) => {
        const cell = cellFromEvent(event, board);
        if (cell) onCellClick(cell.x, cell.y);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        const cell = cellFromEvent(event, board);
        if (cell) onCellDragOver(cell.x, cell.y);
      }}
      onDrop={(event) => {
        event.preventDefault();
        const cell = cellFromEvent(event, board);
        if (cell) onCellDrop(cell.x, cell.y);
      }}
      onDragLeave={(event) => {
        const related = event.relatedTarget;
        if (related instanceof Node && event.currentTarget.contains(related)) {
          return;
        }
        onDragLeave();
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 grid"
        style={{
          gridTemplateColumns: `repeat(${board.cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${board.rows}, minmax(0, 1fr))`,
        }}
      >
        {Array.from({ length: board.cols * board.rows }, (_, index) => {
          const x = index % board.cols;
          const y = Math.floor(index / board.cols);
          const isValidOrigin = validOrigins?.has(`${x},${y}`) ?? false;
          return (
            <div
              key={`cell-${x}-${y}`}
              className={`border-r border-b border-white/[0.055] ${
                isValidOrigin ? 'bg-[#8FB88A]/[0.065]' : ''
              }`}
            />
          );
        })}
      </div>

      {items.map((item) => {
        const placement = board.placements.find((entry) => entry.uid === item.uid);
        if (!placement) return null;
        const size = effectiveGridSize(item, placement.rotated);
        const isSelected = selectionUid === item.uid;
        const showName = item.width * item.height >= 3;
        const label = `${getLocalizedText(item.name, locale)}${
          item.quantity > 1 ? ` ×${item.quantity}` : ''
        }`;

        return (
          <div
            key={item.uid}
            className="absolute p-[2px]"
            style={{
              left: `${(placement.x / board.cols) * 100}%`,
              top: `${(placement.y / board.rows) * 100}%`,
              width: `${(size.width / board.cols) * 100}%`,
              height: `${(size.height / board.rows) * 100}%`,
            }}
          >
            <button
              type="button"
              draggable
              data-testid={`grid-item-${item.itemId}`}
              data-instance-id={item.uid}
              data-selected={isSelected ? 'true' : 'false'}
              aria-label={label}
              aria-pressed={isSelected}
              title={label}
              onClick={(event) => {
                event.stopPropagation();
                onItemClick(item.uid);
              }}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData(
                  'application/x-strandkin-item',
                  JSON.stringify({ scope: 'grid', uid: item.uid })
                );
                onItemDragStart(item.uid);
              }}
              onDragEnd={onItemDragEnd}
              className={`group relative flex h-full w-full cursor-grab flex-col items-center justify-center gap-0.5 border px-1 py-1 text-[#E6E2D8] transition-colors duration-100 active:cursor-grabbing ${
                isSelected
                  ? 'border-[#8FB88A]/70 bg-[#8FB88A]/14 text-[#F4F1EA]'
                  : 'border-white/16 bg-[#101114] hover:border-white/38 hover:bg-[#15161A]'
              }`}
            >
              <ItemGlyph
                itemId={item.itemId}
                category={item.category}
                className={`${
                  item.width >= 2 || item.height >= 2 ? 'h-5 w-5' : 'h-4 w-4'
                } shrink-0`}
              />
              {showName && (
                <span className="line-clamp-2 w-full text-center text-[8px] leading-[1.05] text-[#C8BFA8]">
                  {getLocalizedText(item.name, locale)}
                </span>
              )}
              {item.quantity > 1 && (
                <span className="absolute right-0.5 top-0.5 border border-white/16 bg-[#070809]/90 px-1 font-mono-tabular text-[8px] leading-[1.25] text-[#E6E2D8]">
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

      {hover && hoverSize && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute border-2 ${
            hover.valid
              ? 'border-[#8FB88A] bg-[#8FB88A]/18'
              : 'border-[#C85A46] bg-[#C85A46]/18'
          }`}
          style={{
            left: `${(hover.x / board.cols) * 100}%`,
            top: `${(hover.y / board.rows) * 100}%`,
            width: `${(hoverSize.width / board.cols) * 100}%`,
            height: `${(hoverSize.height / board.rows) * 100}%`,
          }}
        />
      )}
    </div>
  );
}
