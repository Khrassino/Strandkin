import { useMemo } from 'react';
import { getLocalizedText } from '../game/dataValidator';
import { GameEventBus } from '../game/events';
import { reconcileBoard, type GridBoard, type GridItemShape } from '../game/gridInventory';
import {
  ContainerGridSlotSnapshot,
  InteractionActionType,
  InteractionHudSnapshot,
  InventoryTransferPayload,
} from '../game/interaction';
import { LocaleId, LocaleTexts } from '../i18n/texts';
import { GridBoardView, type GridBoardItem } from './inventory/GridBoardView';

interface InteractionPanelProps {
  texts: LocaleTexts;
  locale: LocaleId;
  snapshot: InteractionHudSnapshot;
  feedbackTransfer: InventoryTransferPayload | null;
  pixelsPerMeter: number;
  bus: GameEventBus;
}

const WRECKAGE_VISUAL_KINDS = new Set(['fuselagem_aviao', 'asa_aviao']);

function buildContainerHudGrid(
  slots: readonly ContainerGridSlotSnapshot[],
  cols: number,
  rows: number
): { board: GridBoard; discoveredItems: GridBoardItem[] } {
  const safeCols = Math.max(4, cols);
  const safeRows = Math.max(3, rows);
  const allShapes: GridItemShape[] = slots.map((s) => ({
    uid: s.instanceId,
    width: s.gridWidth,
    height: s.gridHeight,
  }));
  const initialBoard: GridBoard = {
    cols: safeCols,
    rows: safeRows,
    placements: slots.map((s) => ({
      uid: s.instanceId,
      x: s.gridX,
      y: s.gridY,
      rotated: s.gridRotated,
    })),
  };
  const reconciled = reconcileBoard(
    initialBoard,
    allShapes,
    safeCols,
    safeRows
  ).board;

  const discoveredItems: GridBoardItem[] = slots
    .filter(
      (s): s is Extract<ContainerGridSlotSnapshot, { discovered: true }> =>
        s.discovered
    )
    .map((s) => ({
      uid: s.instanceId,
      itemId: s.itemId,
      category: s.category,
      name: s.name,
      quantity: s.quantity,
      width: s.gridWidth,
      height: s.gridHeight,
    }));
  const discoveredUids = new Set(discoveredItems.map((d) => d.uid));

  return {
    board: {
      cols: reconciled.cols,
      rows: reconciled.rows,
      placements: reconciled.placements.filter((p) => discoveredUids.has(p.uid)),
    },
    discoveredItems,
  };
}

export function InteractionPanel({
  texts,
  locale,
  snapshot,
  feedbackTransfer,
  pixelsPerMeter,
  bus,
}: InteractionPanelProps) {
  const target = snapshot.target;

  const containerGrid = useMemo(() => {
    if (!target || target.type !== 'container') {
      return null;
    }
    return buildContainerHudGrid(
      target.containerGridSlots,
      target.containerCols,
      target.containerRows
    );
  }, [target]);

  if (!target && !feedbackTransfer) {
    return null;
  }

  const ti = texts.world.interaction;
  const ppm = pixelsPerMeter > 0 ? pixelsPerMeter : 40;
  const extraNearby = Math.max(0, snapshot.nearbyCount - 1);
  const extraNearbyText =
    extraNearby === 1
      ? ti.otherNearbyOne
      : ti.otherNearbyMany.replace('{n}', String(extraNearby));

  const objectTypeLabel = !target
    ? ''
    : WRECKAGE_VISUAL_KINDS.has(target.visualKind)
      ? ti.objectTypes.wreckage
      : ti.objectTypes[target.type];

  const openStateLabel = !target
    ? ''
    : target.type === 'container'
      ? !target.requiresOpenToSearch
        ? ti.states.accessible
        : target.open
          ? ti.states.open
          : ti.states.closed
      : ti.states.available;

  const isEmptyCompleted =
    Boolean(target?.searchable) &&
    target?.searchStatus === 'completed' &&
    target.contents.length === 0 &&
    target.undiscoveredCount === 0;

  const searchStateLabel = !target?.searchable
    ? null
    : isEmptyCompleted
      ? `${ti.searchStates.completed} · ${ti.searchStates.empty}`
      : ti.searchStates[
          target.searchStatus === 'not_searchable'
            ? 'unsearched'
            : target.searchStatus
        ];

  const searchPercent = target
    ? Math.round(target.searchProgressRatio * 100)
    : 0;

  const activeFocusedSlot =
    target?.activeSearchInstanceId && target.containerGridSlots
      ? target.containerGridSlots.find(
          (s) => s.instanceId === target.activeSearchInstanceId
        )
      : undefined;
  const focusedSlotPercent = activeFocusedSlot
    ? Math.round(activeFocusedSlot.progressRatio * 100)
    : 0;

  const showSearchBlock = Boolean(
    target?.searchable &&
      (target.open ||
        !target.requiresOpenToSearch ||
        target.searchStatus === 'paused' ||
        target.searchStatus === 'completed' ||
        target.searchProgressSec > 0)
  );

  const triggerAction = (
    objectId: string,
    action: InteractionActionType,
    itemInstanceId?: string
  ) => {
    bus.emit('interaction:actionRequested', {
      objectId,
      action,
      ...(itemInstanceId ? { itemInstanceId } : {}),
    });
  };

  const resolveActionLabel = (action: InteractionActionType): string => {
    if (action === 'search' && target?.searchStatus === 'paused') {
      return ti.actions.resumeSearch;
    }
    return ti.actions[action];
  };

  return (
    <div
      className="pointer-events-auto fixed bottom-16 sm:bottom-14 left-4 sm:left-5 z-20 flex w-[calc(100vw-2rem)] sm:w-[376px] max-h-[calc(100vh-11rem)] flex-col gap-2"
      aria-live="polite"
    >
      {feedbackTransfer && (
        <div
          role="status"
          data-testid="interaction-feedback"
          className="border border-[#8FB88A]/35 bg-[#090A0C]/92 px-3.5 py-2 text-[11px] text-[#DCE6D8]"
        >
          <span className="uppercase tracking-[0.14em] text-[#8FB88A]">
            {ti.collectedPrefix}:
          </span>{' '}
          <span className="text-[#F1EDE4]">
            {getLocalizedText(feedbackTransfer.name, locale)}
          </span>{' '}
          <span className="font-mono-tabular text-[#B6B2A8]">
            ×{feedbackTransfer.quantity}
          </span>
        </div>
      )}

      {target && (
        <div
          data-testid="interaction-panel"
          data-target-id={target.id}
          data-target-type={target.type}
          data-target-open={target.open ? 'true' : 'false'}
          data-search-status={target.searchStatus}
          data-search-progress={String(searchPercent)}
          className="flex min-h-0 flex-col border border-white/16 bg-[#090A0C]/92 px-3.5 py-3 text-xs text-[#E6E2D8]"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h3
              data-testid="interaction-target-label"
              className="font-display text-[13px] font-semibold uppercase tracking-[0.14em] text-[#F1EDE4]"
            >
              {getLocalizedText(target.label, locale)}
            </h3>
            {extraNearby > 0 && (
              <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#8E9196] whitespace-nowrap">
                {extraNearbyText}
              </span>
            )}
          </div>

          <p
            data-testid="interaction-target-state"
            className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5 font-mono-tabular text-[10px] uppercase tracking-[0.1em] text-[#9A9E9F]"
          >
            <span>{objectTypeLabel}</span>
            <span className="text-white/25" aria-hidden="true">
              ·
            </span>
            <span
              className={
                target.type === 'container' && target.open
                  ? 'text-[#D6B36A]'
                  : 'text-[#C8BFA8]'
              }
            >
              {openStateLabel}
            </span>
            {searchStateLabel && (
              <>
                <span className="text-white/25" aria-hidden="true">
                  ·
                </span>
                <span
                  data-testid="interaction-search-status"
                  className={
                    target.searchStatus === 'searching'
                      ? 'text-[#D6B36A]'
                      : isEmptyCompleted
                        ? 'text-[#8E9196]'
                        : target.searchStatus === 'completed'
                          ? 'text-[#8FB88A]'
                          : target.searchStatus === 'paused'
                            ? 'text-[#C8BFA8]'
                            : 'text-[#8E9196]'
                  }
                >
                  {searchStateLabel}
                </span>
              </>
            )}
            <span className="text-white/25" aria-hidden="true">
              ·
            </span>
            <span>{(target.distancePx / ppm).toFixed(1)} m</span>
          </p>

          <p className="mt-1.5 text-[11px] leading-relaxed text-[#B8B4AA]">
            {getLocalizedText(target.description, locale)}
          </p>

          {target.examined && (
            <div
              data-testid="interaction-examine-note"
              className="mt-2 border-t border-white/10 pt-2 text-[11px] leading-relaxed text-[#D6D2C9]"
            >
              <span className="mr-1.5 text-[10px] uppercase tracking-[0.14em] text-[#C8BFA8]">
                {ti.examinedPrefix}:
              </span>
              {getLocalizedText(target.examineText, locale)}
            </div>
          )}

          {showSearchBlock && (
            <div
              data-testid="interaction-search-section"
              className="mt-2 border-t border-white/10 pt-2"
            >
              <div className="flex items-center justify-between gap-2 font-mono-tabular text-[10px] uppercase tracking-[0.12em]">
                <span className="text-[#A8AAB0]">
                  {target.searchStatus === 'searching'
                    ? ti.searchingSlotPrompt
                    : target.searchStatus === 'paused'
                      ? ti.searchStates.paused
                      : target.searchStatus === 'completed'
                        ? ti.searchCompletePrompt
                        : ti.searchStates.unsearched}
                </span>
                <span
                  data-testid="interaction-search-metrics"
                  className="text-[#C8BFA8] whitespace-nowrap"
                >
                  {searchPercent}% · {target.searchProgressSec.toFixed(1)}/
                  {target.searchTotalSec.toFixed(1)}s
                </span>
              </div>

              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={searchPercent}
                aria-label={ti.searchStates.searching}
                data-testid="interaction-search-progress"
                className="mt-1.5 h-1.5 w-full overflow-hidden bg-white/10"
              >
                <div
                  className={`h-full transition-[width] duration-100 ${
                    target.searchStatus === 'completed'
                      ? 'bg-[#8FB88A]'
                      : target.searchStatus === 'searching'
                        ? 'bg-[#D6B36A]'
                        : 'bg-[#C8BFA8]/70'
                  }`}
                  style={{ width: `${searchPercent}%` }}
                />
              </div>

              {activeFocusedSlot && !activeFocusedSlot.discovered && (
                <div
                  data-testid="interaction-focused-slot-progress"
                  className="mt-1.5"
                >
                  <div className="flex items-center justify-between gap-2 font-mono-tabular text-[9px] text-[#D6B36A]">
                    <span>{ti.slotAnalyzing}</span>
                    <span>{focusedSlotPercent}%</span>
                  </div>
                  <div className="mt-0.5 h-1 w-full overflow-hidden bg-white/10">
                    <div
                      className="h-full bg-[#D6B36A] transition-[width] duration-100"
                      style={{ width: `${focusedSlotPercent}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {target.type === 'container' &&
            (target.open || !target.requiresOpenToSearch) && (
              <div className="mt-2 flex min-h-0 flex-col border-t border-white/10 pt-2">
                <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-[0.14em] text-[#8E9196]">
                  <span>{ti.contentsHeading}</span>
                  <span className="font-mono-tabular text-[#C8BFA8]">
                    {target.contents.length}
                    {target.undiscoveredCount > 0
                      ? ` (+${target.undiscoveredCount} ?)`
                      : ''}
                  </span>
                </div>

                {target.containerGridSlots.length === 0 ? (
                  target.searchable && target.searchStatus === 'unsearched' ? (
                    <p
                      data-testid="interaction-unsearched-prompt"
                      className="mt-1.5 text-[11px] leading-relaxed text-[#8E9196]"
                    >
                      {ti.unsearchedPrompt}
                    </p>
                  ) : (
                    <p
                      data-testid="interaction-empty"
                      className="mt-1.5 text-[11px] text-[#7D8085]"
                    >
                      {ti.emptyContainer}
                    </p>
                  )
                ) : (
                  containerGrid && (
                    <div className="mt-1.5 flex flex-col items-center gap-1.5 overflow-auto">
                      <GridBoardView
                        boardId={`hud-${target.id}`}
                        board={containerGrid.board}
                        items={containerGrid.discoveredItems}
                        maskedSlots={target.containerGridSlots}
                        locale={locale}
                        cellSizePx={28}
                        ariaLabel={ti.contentsHeading}
                        onItemClick={(uid) => {
                          triggerAction(target.id, 'collect', uid);
                        }}
                        onMaskedSlotClick={(instanceId) => {
                          bus.emit('interaction:focusSearchItemRequested', {
                            objectId: target.id,
                            itemInstanceId: instanceId,
                          });
                        }}
                      />

                      {target.undiscoveredCount > 0 && (
                        <p
                          data-testid="interaction-undiscovered-slot"
                          className="w-full text-[10px] text-[#8E9196]"
                        >
                          {ti.clickToFocusSearch}
                        </p>
                      )}
                    </div>
                  )
                )}
              </div>
            )}

          {target.availableActions.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
              {target.availableActions.map((action) => {
                const isPrimary = action === target.primaryAction;
                const actionLabel = resolveActionLabel(action);
                return (
                  <button
                    key={action}
                    type="button"
                    data-testid={`interaction-btn-${action}`}
                    onClick={(event) => {
                      event.currentTarget.blur();
                      triggerAction(target.id, action);
                    }}
                    className={`border px-2.5 py-1 text-[10px] uppercase tracking-[0.14em] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                      isPrimary
                        ? 'border-white/42 bg-white/[0.12] text-[#F4F1EA] hover:bg-white/[0.18]'
                        : 'border-white/16 bg-white/[0.04] text-[#D6D2C9] hover:border-white/32 hover:bg-white/[0.1]'
                    }`}
                  >
                    {isPrimary ? `[E] ${actionLabel}` : actionLabel}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
