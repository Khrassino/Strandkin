import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowDownUp,
  ChevronLeft,
  Hand,
  Minimize2,
  Minus,
  MoreVertical,
  Package,
  RotateCw,
  Trash2,
} from 'lucide-react';
import {
  EQUIPMENT_SLOT_IDS,
  getLocalizedText,
  type ContentRegistry,
  type EquipmentSlotId,
  type InteractiveItemCategory,
  type LocalizedText,
} from '../../game/dataValidator';
import type { GameEventBus } from '../../game/events';
import {
  checkPlacement,
  reconcileBoard,
  type GridBoard,
  type GridItemShape,
} from '../../game/gridInventory';
import type {
  ContainerGridSlotSnapshot,
  InteractionHudSnapshot,
} from '../../game/interaction';
import type {
  InventoryCompartmentSnapshot,
  InventoryEquippedSlotSnapshot,
  InventoryHudItemSnapshot,
  InventoryHudSnapshot,
  InventoryMutationReason,
} from '../../game/inventory';
import type { InventoryLayoutId } from '../../game/settings';
import type { LocaleId, LocaleTexts } from '../../i18n/texts';
import { EquipmentPanel } from './EquipmentPanel';
import {
  GridBoardView,
  type GridBoardItem,
  type GridHoverPreview,
} from './GridBoardView';
import { HandSlotPanel } from './HandSlotPanel';
import { ItemDetailCard, type DetailContent } from './ItemDetailCard';
import { ScrollIndicatorRail } from './ScrollIndicatorRail';
import { EquipmentGlyph, ItemGlyph } from './itemVisuals';

interface InventoryWorkspaceProps {
  texts: LocaleTexts;
  locale: LocaleId;
  registry: ContentRegistry;
  inventory: InventoryHudSnapshot;
  interaction: InteractionHudSnapshot;
  inventoryLayout: InventoryLayoutId;
  bus: GameEventBus;
  onClose: () => void;
}

const CELL_PX = 34;
const CONTAINER_BOARD_ID = '__container__';

type PersonalSelection =
  | { kind: 'inventory'; uid: string }
  | { kind: 'equipped'; slot: EquipmentSlotId }
  | { kind: 'hand' };

type ContextTarget =
  | { kind: 'inventory'; uid: string }
  | { kind: 'container'; uid: string }
  | { kind: 'equipped'; slot: EquipmentSlotId }
  | { kind: 'hand' };

type DragSource =
  | {
      kind: 'inventory';
      uid: string;
      itemId: string;
      category: InteractiveItemCategory;
      name: LocalizedText;
      quantity: number;
      width: number;
      height: number;
      equipSlot?: EquipmentSlotId;
    }
  | {
      kind: 'container';
      objectId: string;
      uid: string;
      itemId: string;
      category: InteractiveItemCategory;
      name: LocalizedText;
      quantity: number;
      width: number;
      height: number;
      equipSlot?: EquipmentSlotId;
    }
  | {
      kind: 'equipped';
      slot: EquipmentSlotId;
      itemId: string;
      category: InteractiveItemCategory;
      name: LocalizedText;
      width: number;
      height: number;
    }
  | {
      kind: 'hand';
      uid: string;
      itemId: string;
      category: InteractiveItemCategory;
      name: LocalizedText;
      quantity: number;
      width: number;
      height: number;
      equipSlot?: EquipmentSlotId;
    };

interface ActiveDragState {
  source: DragSource;
  rotated: boolean;
  hoverBoardId: string | null;
  hoverCellX: number | null;
  hoverCellY: number | null;
  hoverValid: boolean;
  hoverEquipSlot: EquipmentSlotId | null;
  hoverHand: boolean;
}

interface PendingDragState {
  source: DragSource;
  initialRotated: boolean;
  startX: number;
  startY: number;
}

interface CachedBoardTarget {
  boardId: string;
  cols: number;
  rows: number;
  cellPx: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface CachedSlotTarget {
  slot: EquipmentSlotId;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface CachedRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface DragRectCache {
  boards: CachedBoardTarget[];
  equipSlots: CachedSlotTarget[];
  handSlot: CachedRect | null;
}

interface ContextMenuState {
  clientX: number;
  clientY: number;
  target: ContextTarget;
  splitOpen: boolean;
  splitQty: number;
}

interface HoverTooltipState {
  clientX: number;
  clientY: number;
  title: string;
  categoryLabel: string;
  quantity: number;
  unitWeightKg: number;
  dimensions: { width: number; height: number };
}

function buildContainerBoardModel(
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
  const boardForDiscovered: GridBoard = {
    cols: reconciled.cols,
    rows: reconciled.rows,
    placements: reconciled.placements.filter((p) => discoveredUids.has(p.uid)),
  };

  return { board: boardForDiscovered, discoveredItems };
}

function resolveMutationMessage(
  reason: InventoryMutationReason | undefined,
  ti: LocaleTexts['world']['inventory']
): string {
  if (!reason) return ti.mutationErrors.generic;
  if (reason in ti.mutationErrors) {
    return ti.mutationErrors[reason as keyof typeof ti.mutationErrors];
  }
  return ti.mutationErrors.generic;
}

export function InventoryWorkspace({
  texts,
  locale,
  registry,
  inventory,
  interaction,
  inventoryLayout,
  bus,
  onClose,
}: InventoryWorkspaceProps) {
  const ti = texts.world.inventory;
  const tiInt = texts.world.interaction;
  const target = interaction.target;
  const isContainerTarget = target?.type === 'container';
  const isContainerAccessible = Boolean(
    isContainerTarget && target && (target.open || !target.requiresOpenToSearch)
  );

  const [containerSelection, setContainerSelection] = useState<string | null>(null);
  const [personalSelection, setPersonalSelection] =
    useState<PersonalSelection | null>(null);
  const [lastDetailSide, setLastDetailSide] = useState<'left' | 'right'>('right');
  const [dockExpanded, setDockExpanded] = useState(true);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [hoverTooltip, setHoverTooltip] = useState<HoverTooltipState | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const [inlineSplitQty, setInlineSplitQty] = useState<number>(1);
  const [inlineSplitOpen, setInlineSplitOpen] = useState(false);

  const containerScrollRef = useRef<HTMLDivElement | null>(null);
  const personalScrollRef = useRef<HTMLDivElement | null>(null);
  const dragGhostRef = useRef<HTMLDivElement | null>(null);
  const dragPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRafRef = useRef<number | null>(null);
  const dragCacheRef = useRef<DragRectCache>({
    boards: [],
    equipSlots: [],
    handSlot: null,
  });

  const pendingDragRef = useRef<PendingDragState | null>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  activeDragRef.current = activeDrag;
  const suppressNextClickRef = useRef(false);

  const itemByUid = useMemo(() => {
    const map = new Map<string, InventoryHudItemSnapshot>();
    for (const item of inventory.items) {
      map.set(item.instanceId, item);
    }
    return map;
  }, [inventory.items]);

  const containerModel = useMemo(() => {
    if (!target || !isContainerTarget) {
      return {
        board: { cols: 6, rows: 5, placements: [] } as GridBoard,
        discoveredItems: [] as GridBoardItem[],
        slotByUid: new Map<string, ContainerGridSlotSnapshot>(),
      };
    }
    const built = buildContainerBoardModel(
      target.containerGridSlots,
      target.containerCols,
      target.containerRows
    );
    const slotByUid = new Map<string, ContainerGridSlotSnapshot>(
      target.containerGridSlots.map((s) => [s.instanceId, s])
    );
    return { ...built, slotByUid };
  }, [target, isContainerTarget]);

  // Clear stale selections when items leave or move
  useEffect(() => {
    if (containerSelection && !containerModel.slotByUid.has(containerSelection)) {
      setContainerSelection(null);
    }
  }, [containerSelection, containerModel.slotByUid]);

  useEffect(() => {
    if (!personalSelection) return;
    if (personalSelection.kind === 'inventory' && !itemByUid.has(personalSelection.uid)) {
      setPersonalSelection(null);
      setInlineSplitOpen(false);
    } else if (
      personalSelection.kind === 'equipped' &&
      !inventory.equipped[personalSelection.slot]
    ) {
      setPersonalSelection(null);
    } else if (personalSelection.kind === 'hand' && !inventory.inHand) {
      setPersonalSelection(null);
    }
  }, [personalSelection, itemByUid, inventory.equipped, inventory.inHand]);

  // Listen to backend mutation feedback & transfer refusals
  useEffect(() => {
    const unsubMutation = bus.on('inventory:mutationFeedback', ({ ok, reason }) => {
      if (!ok) {
        setFeedbackMsg(resolveMutationMessage(reason, ti));
      }
    });
    const unsubRefusal = bus.on('inventory:transferRefused', ({ reason }) => {
      setFeedbackMsg(reason === 'weight' ? ti.refusedWeight : ti.refusedSlots);
    });
    return () => {
      unsubMutation();
      unsubRefusal();
    };
  }, [bus, ti]);

  useEffect(() => {
    if (!feedbackMsg) return;
    const timer = window.setTimeout(() => setFeedbackMsg(null), 2800);
    return () => window.clearTimeout(timer);
  }, [feedbackMsg]);

  const rebuildDragCache = useCallback(() => {
    const boards: CachedBoardTarget[] = [];
    const boardEls = document.querySelectorAll<HTMLElement>('[data-board-id]');
    for (const el of boardEls) {
      const boardId = el.dataset.boardId ?? '';
      const cols = Number(el.dataset.cols ?? '0');
      const rows = Number(el.dataset.rows ?? '0');
      const cellPx = Number(el.dataset.cellPx ?? String(CELL_PX)) || CELL_PX;
      if (!boardId || cols <= 0 || rows <= 0) continue;
      const rect = el.getBoundingClientRect();
      boards.push({
        boardId,
        cols,
        rows,
        cellPx,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      });
    }

    const equipSlots: CachedSlotTarget[] = [];
    const slotEls = document.querySelectorAll<HTMLElement>('[data-equip-slot]');
    for (const el of slotEls) {
      const slot = el.dataset.equipSlot as EquipmentSlotId | undefined;
      if (!slot) continue;
      const rect = el.getBoundingClientRect();
      equipSlots.push({
        slot,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      });
    }

    let handSlot: CachedRect | null = null;
    const handEl = document.querySelector<HTMLElement>('[data-hand-slot="true"]');
    if (handEl) {
      const rect = handEl.getBoundingClientRect();
      handSlot = {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      };
    }

    dragCacheRef.current = { boards, equipSlots, handSlot };
  }, []);

  const evaluateDropOnBoard = useCallback(
    (
      drag: ActiveDragState,
      boardId: string,
      cellX: number,
      cellY: number,
      rotated: boolean
    ): boolean => {
      if (boardId === CONTAINER_BOARD_ID) {
        if (!isContainerAccessible || !target) return false;
        if (drag.source.kind === 'container') return false;
        if (drag.source.kind === 'equipped') return false;
        const { board } = containerModel;
        const shapes: GridItemShape[] = target.containerGridSlots.map((s) => ({
          uid: s.instanceId,
          width: s.gridWidth,
          height: s.gridHeight,
        }));
        const allBoard: GridBoard = {
          cols: board.cols,
          rows: board.rows,
          placements: target.containerGridSlots.map((s) => ({
            uid: s.instanceId,
            x: s.gridX,
            y: s.gridY,
            rotated: s.gridRotated,
          })),
        };
        const probeId = `__drop_${drag.source.uid}`;
        const check = checkPlacement(
          allBoard,
          [
            ...shapes,
            { uid: probeId, width: drag.source.width, height: drag.source.height },
          ],
          probeId,
          cellX,
          cellY,
          rotated
        );
        return check.ok;
      }

      const comp = inventory.compartments.find((c) => c.id === boardId);
      if (!comp) return false;
      if (
        comp.allowedCategories &&
        !comp.allowedCategories.includes(drag.source.category)
      ) {
        return false;
      }

      const itemsInBoard: GridItemShape[] = comp.board.placements
        .map((p) => {
          const rec = itemByUid.get(p.uid);
          if (!rec) return null;
          return {
            uid: rec.instanceId,
            width: rec.gridWidth,
            height: rec.gridHeight,
          };
        })
        .filter((x): x is GridItemShape => x !== null);

      const sourceInventoryUid =
        drag.source.kind === 'inventory' ? drag.source.uid : undefined;
      const ignoreUid = sourceInventoryUid;

      // Check stack merge onto a compatible stack origin
      if (
        drag.source.kind === 'inventory' ||
        drag.source.kind === 'hand'
      ) {
        const hitPlacement = comp.board.placements.find((p) => {
          if (sourceInventoryUid && p.uid === sourceInventoryUid) return false;
          const hitItem = itemByUid.get(p.uid);
          if (!hitItem) return false;
          const w = p.rotated ? hitItem.gridHeight : hitItem.gridWidth;
          const h = p.rotated ? hitItem.gridWidth : hitItem.gridHeight;
          return cellX >= p.x && cellX < p.x + w && cellY >= p.y && cellY < p.y + h;
        });
        if (hitPlacement) {
          const targetItem = itemByUid.get(hitPlacement.uid);
          if (
            targetItem &&
            targetItem.itemId === drag.source.itemId &&
            targetItem.stackable &&
            targetItem.quantity < targetItem.maxStack
          ) {
            return true;
          }
        }
      }

      const probeUid = sourceInventoryUid ?? `__drop_${drag.source.itemId}`;
      const nextItems = itemsInBoard.some((i) => i.uid === probeUid)
        ? itemsInBoard
        : [
            ...itemsInBoard,
            {
              uid: probeUid,
              width: drag.source.width,
              height: drag.source.height,
            },
          ];

      const check = checkPlacement(
        comp.board,
        nextItems,
        probeUid,
        cellX,
        cellY,
        rotated,
        ignoreUid
      );
      return check.ok;
    },
    [
      isContainerAccessible,
      target,
      containerModel,
      inventory.compartments,
      itemByUid,
    ]
  );

  // Sync ghost immediately when drag enters active state so it never flashes at (0,0)
  useLayoutEffect(() => {
    if (!activeDrag || !dragGhostRef.current) return;
    const { x, y } = dragPointerRef.current;
    dragGhostRef.current.style.transform = `translate3d(${x + 10}px, ${y + 10}px, 0)`;
  }, [activeDrag]);

  // Refresh cached target rects whenever panel scrolls or viewport resizes during drag
  useEffect(() => {
    if (!activeDrag) return;
    const onReflow = () => rebuildDragCache();
    const cEl = containerScrollRef.current;
    const pEl = personalScrollRef.current;
    cEl?.addEventListener('scroll', onReflow, { passive: true });
    pEl?.addEventListener('scroll', onReflow, { passive: true });
    window.addEventListener('resize', onReflow, { passive: true });
    return () => {
      cEl?.removeEventListener('scroll', onReflow);
      pEl?.removeEventListener('scroll', onReflow);
      window.removeEventListener('resize', onReflow);
    };
  }, [activeDrag !== null, rebuildDragCache]);

  // Global pointer tracking for fluid drag & drop without per-frame React re-renders
  useEffect(() => {
    const computeDragHoverAt = (
      drag: ActiveDragState,
      clientX: number,
      clientY: number,
      rotated: boolean
    ): Pick<
      ActiveDragState,
      | 'hoverBoardId'
      | 'hoverCellX'
      | 'hoverCellY'
      | 'hoverValid'
      | 'hoverEquipSlot'
      | 'hoverHand'
    > => {
      const cache = dragCacheRef.current;
      let hoverBoardId: string | null = null;
      let hoverCellX: number | null = null;
      let hoverCellY: number | null = null;
      let hoverValid = false;
      let hoverEquipSlot: EquipmentSlotId | null = null;
      let hoverHand = false;

      for (const b of cache.boards) {
        if (
          clientX >= b.left &&
          clientX <= b.right &&
          clientY >= b.top &&
          clientY <= b.bottom
        ) {
          const cx = Math.min(
            b.cols - 1,
            Math.max(0, Math.floor((clientX - b.left) / b.cellPx))
          );
          const cy = Math.min(
            b.rows - 1,
            Math.max(0, Math.floor((clientY - b.top) / b.cellPx))
          );
          hoverBoardId = b.boardId;
          hoverCellX = cx;
          hoverCellY = cy;
          hoverValid = evaluateDropOnBoard(drag, b.boardId, cx, cy, rotated);
          break;
        }
      }

      if (!hoverBoardId) {
        for (const s of cache.equipSlots) {
          if (
            clientX >= s.left &&
            clientX <= s.right &&
            clientY >= s.top &&
            clientY <= s.bottom
          ) {
            hoverEquipSlot = s.slot;
            break;
          }
        }
      }

      if (!hoverBoardId && !hoverEquipSlot && cache.handSlot) {
        const h = cache.handSlot;
        if (
          clientX >= h.left &&
          clientX <= h.right &&
          clientY >= h.top &&
          clientY <= h.bottom &&
          (drag.source.kind === 'inventory' || drag.source.kind === 'container')
        ) {
          hoverHand = true;
        }
      }

      return {
        hoverBoardId,
        hoverCellX,
        hoverCellY,
        hoverValid,
        hoverEquipSlot,
        hoverHand,
      };
    };

    const scheduleGhostTransform = () => {
      if (dragRafRef.current !== null) return;
      dragRafRef.current = window.requestAnimationFrame(() => {
        dragRafRef.current = null;
        if (dragGhostRef.current) {
          const { x, y } = dragPointerRef.current;
          dragGhostRef.current.style.transform = `translate3d(${x + 10}px, ${y + 10}px, 0)`;
        }
      });
    };

    const onPointerMove = (event: PointerEvent) => {
      const pending = pendingDragRef.current;
      const current = activeDragRef.current;
      dragPointerRef.current = { x: event.clientX, y: event.clientY };

      if (!current && pending) {
        if (
          Math.hypot(
            event.clientX - pending.startX,
            event.clientY - pending.startY
          ) >= 5
        ) {
          setHoverTooltip(null);
          setContextMenu(null);
          rebuildDragCache();
          const initial: ActiveDragState = {
            source: pending.source,
            rotated: pending.initialRotated,
            hoverBoardId: null,
            hoverCellX: null,
            hoverCellY: null,
            hoverValid: false,
            hoverEquipSlot: null,
            hoverHand: false,
          };
          const hover = computeDragHoverAt(
            initial,
            event.clientX,
            event.clientY,
            pending.initialRotated
          );
          setActiveDrag({ ...initial, ...hover });
        }
        return;
      }

      if (current) {
        scheduleGhostTransform();
        const nextHover = computeDragHoverAt(
          current,
          event.clientX,
          event.clientY,
          current.rotated
        );
        if (
          nextHover.hoverBoardId !== current.hoverBoardId ||
          nextHover.hoverCellX !== current.hoverCellX ||
          nextHover.hoverCellY !== current.hoverCellY ||
          nextHover.hoverValid !== current.hoverValid ||
          nextHover.hoverEquipSlot !== current.hoverEquipSlot ||
          nextHover.hoverHand !== current.hoverHand
        ) {
          setActiveDrag({ ...current, ...nextHover });
        }
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      const current = activeDragRef.current;
      pendingDragRef.current = null;
      if (dragRafRef.current !== null) {
        window.cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }
      if (!current) return;

      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 60);

      rebuildDragCache();
      const hover = computeDragHoverAt(
        current,
        event.clientX,
        event.clientY,
        current.rotated
      );
      setActiveDrag(null);

      if (
        hover.hoverBoardId &&
        hover.hoverCellX !== null &&
        hover.hoverCellY !== null
      ) {
        const bx = hover.hoverCellX;
        const by = hover.hoverCellY;
        const boardId = hover.hoverBoardId;

        if (boardId === CONTAINER_BOARD_ID) {
          if (
            (current.source.kind === 'inventory' || current.source.kind === 'hand') &&
            target &&
            target.type === 'container'
          ) {
            bus.emit('interaction:depositRequested', {
              objectId: target.id,
              instanceId: current.source.uid,
              quantity: current.source.quantity,
              x: bx,
              y: by,
              rotated: current.rotated,
              fromHand: current.source.kind === 'hand',
            });
          }
          return;
        }

        if (current.source.kind === 'inventory') {
          bus.emit('inventory:moveRequested', {
            instanceId: current.source.uid,
            targetCompartmentId: boardId,
            x: bx,
            y: by,
            rotated: current.rotated,
          });
        } else if (current.source.kind === 'container') {
          bus.emit('interaction:collectToPlacementRequested', {
            objectId: current.source.objectId,
            itemInstanceId: current.source.uid,
            targetCompartmentId: boardId,
            x: bx,
            y: by,
            rotated: current.rotated,
          });
        } else if (current.source.kind === 'equipped') {
          bus.emit('inventory:unequipRequested', {
            slot: current.source.slot,
            targetCompartmentId: boardId,
            x: bx,
            y: by,
          });
        } else if (current.source.kind === 'hand') {
          bus.emit('inventory:stowHandRequested', {
            targetCompartmentId: boardId,
            x: bx,
            y: by,
            rotated: current.rotated,
          });
        }
        return;
      }

      if (hover.hoverEquipSlot) {
        if (current.source.kind === 'inventory') {
          bus.emit('inventory:equipRequested', {
            instanceId: current.source.uid,
            targetSlot: hover.hoverEquipSlot,
          });
        } else if (current.source.kind === 'hand') {
          bus.emit('inventory:equipHandRequested', {
            targetSlot: hover.hoverEquipSlot,
          });
        } else if (current.source.kind === 'container') {
          bus.emit('interaction:collectToPlacementRequested', {
            objectId: current.source.objectId,
            itemInstanceId: current.source.uid,
            targetCompartmentId: `equip:${hover.hoverEquipSlot}`,
            x: 0,
            y: 0,
            rotated: false,
          });
        }
        return;
      }

      if (hover.hoverHand) {
        if (current.source.kind === 'inventory') {
          bus.emit('inventory:holdRequested', {
            instanceId: current.source.uid,
          });
        } else if (current.source.kind === 'container') {
          bus.emit('interaction:collectToPlacementRequested', {
            objectId: current.source.objectId,
            itemInstanceId: current.source.uid,
            targetCompartmentId: 'in_hand',
            x: 0,
            y: 0,
            rotated: false,
          });
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      if (dragRafRef.current !== null) {
        window.cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [bus, evaluateDropOnBoard, rebuildDragCache, target]);

  // Keyboard shortcuts: R rotates active drag or selected inventory item; Esc cancels cleanly
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const targetEl = event.target;
      if (
        targetEl instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetEl.tagName)
      ) {
        return;
      }

      if (event.key.toLowerCase() === 'r') {
        event.preventDefault();
        if (activeDragRef.current) {
          setActiveDrag((prev) => {
            if (!prev) return null;
            const nextRot = !prev.rotated;
            const nextValid =
              prev.hoverBoardId &&
              prev.hoverCellX !== null &&
              prev.hoverCellY !== null
                ? evaluateDropOnBoard(
                    prev,
                    prev.hoverBoardId,
                    prev.hoverCellX,
                    prev.hoverCellY,
                    nextRot
                  )
                : prev.hoverValid;
            return { ...prev, rotated: nextRot, hoverValid: nextValid };
          });
          return;
        }
        if (personalSelection?.kind === 'inventory') {
          bus.emit('inventory:rotateRequested', { instanceId: personalSelection.uid });
        }
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (activeDragRef.current) {
          setActiveDrag(null);
        } else if (contextMenu) {
          setContextMenu(null);
        } else if (inlineSplitOpen) {
          setInlineSplitOpen(false);
        } else if (personalSelection || containerSelection) {
          setPersonalSelection(null);
          setContainerSelection(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    bus,
    containerSelection,
    contextMenu,
    evaluateDropOnBoard,
    inlineSplitOpen,
    onClose,
    personalSelection,
  ]);

  useEffect(() => {
    if (!contextMenu) return;
    const onClickOutside = () => setContextMenu(null);
    window.addEventListener('click', onClickOutside);
    return () => window.removeEventListener('click', onClickOutside);
  }, [contextMenu]);

  const startInventoryDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    item: InventoryHudItemSnapshot
  ) => {
    if (event.button !== 0) return;
    const placement = inventory.placements[item.instanceId];
    pendingDragRef.current = {
      source: {
        kind: 'inventory',
        uid: item.instanceId,
        itemId: item.itemId,
        category: item.category,
        name: item.name,
        quantity: item.quantity,
        width: item.gridWidth,
        height: item.gridHeight,
        equipSlot: item.equipSlot,
      },
      initialRotated: Boolean(placement?.rotated),
      startX: event.clientX,
      startY: event.clientY,
    };
  };

  const startContainerDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    slot: Extract<ContainerGridSlotSnapshot, { discovered: true }>
  ) => {
    if (event.button !== 0 || !target) return;
    const def = registry.interactions.items[slot.itemId];
    pendingDragRef.current = {
      source: {
        kind: 'container',
        objectId: target.id,
        uid: slot.instanceId,
        itemId: slot.itemId,
        category: slot.category,
        name: slot.name,
        quantity: slot.quantity,
        width: slot.gridWidth,
        height: slot.gridHeight,
        equipSlot: def?.equipSlot,
      },
      initialRotated: slot.gridRotated,
      startX: event.clientX,
      startY: event.clientY,
    };
  };

  const startEquippedDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    slot: EquipmentSlotId
  ) => {
    if (event.button !== 0) return;
    const gear = inventory.equipped[slot];
    if (!gear) return;
    pendingDragRef.current = {
      source: {
        kind: 'equipped',
        slot,
        itemId: gear.itemId,
        category: gear.category,
        name: gear.name,
        width: gear.gridWidth,
        height: gear.gridHeight,
      },
      initialRotated: false,
      startX: event.clientX,
      startY: event.clientY,
    };
  };

  const startHandDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !inventory.inHand) return;
    const hand = inventory.inHand;
    pendingDragRef.current = {
      source: {
        kind: 'hand',
        uid: hand.instanceId,
        itemId: hand.itemId,
        category: hand.category,
        name: hand.name,
        quantity: hand.quantity,
        width: hand.gridWidth,
        height: hand.gridHeight,
        equipSlot: hand.equipSlot,
      },
      initialRotated: false,
      startX: event.clientX,
      startY: event.clientY,
    };
  };

  const openContextMenuAt = (
    clientX: number,
    clientY: number,
    menuTarget: ContextTarget
  ) => {
    setHoverTooltip(null);
    if (menuTarget.kind === 'container') {
      setContainerSelection(menuTarget.uid);
      setLastDetailSide('left');
    } else {
      setPersonalSelection(menuTarget);
      setLastDetailSide('right');
    }
    const maxW = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const maxH = typeof window !== 'undefined' ? window.innerHeight : 900;
    const initialQty =
      menuTarget.kind === 'inventory'
        ? Math.max(
            1,
            Math.floor((itemByUid.get(menuTarget.uid)?.quantity ?? 2) / 2)
          )
        : 1;
    setContextMenu({
      clientX: Math.min(clientX, maxW - 190),
      clientY: Math.min(clientY, maxH - 240),
      target: menuTarget,
      splitOpen: false,
      splitQty: initialQty,
    });
  };

  // Group compartments: Backpack first (only if equipped), then equipped garments
  const backpackCompartments = useMemo(
    () => inventory.compartments.filter((c) => c.ownerSlot === 'backpack'),
    [inventory.compartments]
  );
  const backpackGear = inventory.equipped.backpack;

  const garmentSections = useMemo(() => {
    const sections: Array<{
      slot: EquipmentSlotId;
      gear: InventoryEquippedSlotSnapshot;
      compartments: InventoryCompartmentSnapshot[];
    }> = [];
    for (const slot of EQUIPMENT_SLOT_IDS) {
      if (slot === 'backpack') continue;
      const gear = inventory.equipped[slot];
      if (!gear) continue;
      const comps = inventory.compartments.filter((c) => c.ownerSlot === slot);
      if (comps.length === 0) continue;
      sections.push({ slot, gear, compartments: comps });
    }
    return sections;
  }, [inventory.compartments, inventory.equipped]);

  const unownedCompartments = useMemo(
    () => inventory.compartments.filter((c) => !c.ownerSlot),
    [inventory.compartments]
  );

  const containerDetailContent: DetailContent | null = useMemo(() => {
    if (!containerSelection || !target || !isContainerTarget) return null;
    const slot = containerModel.slotByUid.get(containerSelection);
    if (!slot || !slot.discovered) return null;
    const def = registry.interactions.items[slot.itemId];
    return {
      title: getLocalizedText(slot.name, locale),
      categoryLabel: tiInt.categories[slot.category],
      description: getLocalizedText(slot.description, locale),
      dimensions: { width: slot.gridWidth, height: slot.gridHeight },
      unitWeightKg: slot.unitWeightKg,
      totalWeightKg:
        Math.round(slot.unitWeightKg * slot.quantity * 1000) / 1000,
      quantity: slot.quantity,
      ...(def?.maxStack ? { maxStack: def.maxStack } : {}),
      ...(def?.equipSlot
        ? { equipSlotLabel: ti.equipmentSlots[def.equipSlot] }
        : {}),
      ...(def?.compartments?.length
        ? { compartmentsCount: def.compartments.length }
        : {}),
      icon: (
        <ItemGlyph
          itemId={slot.itemId}
          category={slot.category}
          className="h-5 w-5"
        />
      ),
      actions: [
        {
          label: ti.collect,
          primary: true,
          onClick: () =>
            bus.emit('interaction:collectToPlacementRequested', {
              objectId: target.id,
              itemInstanceId: slot.instanceId,
            }),
        },
        {
          label: ti.holdInHand,
          onClick: () =>
            bus.emit('interaction:collectToPlacementRequested', {
              objectId: target.id,
              itemInstanceId: slot.instanceId,
              targetCompartmentId: 'in_hand',
              x: 0,
              y: 0,
              rotated: false,
            }),
        },
      ],
    };
  }, [
    containerSelection,
    target,
    isContainerTarget,
    containerModel.slotByUid,
    registry.interactions.items,
    locale,
    tiInt.categories,
    ti.equipmentSlots,
    ti.collect,
    ti.holdInHand,
    bus,
  ]);

  const personalDetailContent: DetailContent | null = useMemo(() => {
    if (!personalSelection) return null;

    if (personalSelection.kind === 'inventory') {
      const item = itemByUid.get(personalSelection.uid);
      if (!item) return null;
      const def = registry.interactions.items[item.itemId];
      const actions: NonNullable<DetailContent['actions']> = [];

      if (item.equipSlot) {
        actions.push({
          label: ti.equip,
          primary: true,
          onClick: () =>
            bus.emit('inventory:equipRequested', {
              instanceId: item.instanceId,
              targetSlot: item.equipSlot,
            }),
        });
      }
      actions.push({
        label: ti.holdInHand,
        primary: !item.equipSlot,
        onClick: () =>
          bus.emit('inventory:holdRequested', {
            instanceId: item.instanceId,
          }),
      });
      if (item.gridWidth !== item.gridHeight) {
        actions.push({
          label: ti.rotate,
          onClick: () =>
            bus.emit('inventory:rotateRequested', {
              instanceId: item.instanceId,
            }),
        });
      }
      if (item.stackable && item.quantity > 1) {
        actions.push({
          label: ti.split,
          onClick: () => {
            setInlineSplitQty(Math.max(1, Math.floor(item.quantity / 2)));
            setInlineSplitOpen((prev) => !prev);
          },
        });
      }
      if (isContainerAccessible && target) {
        actions.push({
          label: ti.store,
          onClick: () =>
            bus.emit('interaction:depositRequested', {
              objectId: target.id,
              instanceId: item.instanceId,
              quantity: item.quantity,
            }),
        });
      }
      actions.push({
        label: ti.drop,
        onClick: () => {
          bus.emit('inventory:dropRequested', {
            instanceId: item.instanceId,
            quantity: item.quantity,
          });
          setPersonalSelection(null);
        },
      });

      return {
        title: getLocalizedText(item.name, locale),
        categoryLabel: tiInt.categories[item.category],
        description: getLocalizedText(item.description, locale),
        dimensions: { width: item.gridWidth, height: item.gridHeight },
        unitWeightKg: item.unitWeightKg,
        totalWeightKg: item.totalWeightKg,
        quantity: item.quantity,
        maxStack: item.maxStack,
        ...(item.equipSlot
          ? { equipSlotLabel: ti.equipmentSlots[item.equipSlot] }
          : {}),
        ...(def?.compartments?.length
          ? { compartmentsCount: def.compartments.length }
          : {}),
        icon: (
          <ItemGlyph
            itemId={item.itemId}
            category={item.category}
            className="h-5 w-5"
          />
        ),
        actions,
      };
    }

    if (personalSelection.kind === 'hand') {
      const hand = inventory.inHand;
      if (!hand) return null;
      const def = registry.interactions.items[hand.itemId];
      const actions: NonNullable<DetailContent['actions']> = [
        {
          label: ti.stowFromHand,
          primary: true,
          onClick: () => bus.emit('inventory:stowHandRequested', {}),
        },
      ];
      if (hand.equipSlot) {
        actions.push({
          label: ti.equip,
          onClick: () =>
            bus.emit('inventory:equipHandRequested', {
              targetSlot: hand.equipSlot,
            }),
        });
      }
      if (isContainerAccessible && target) {
        actions.push({
          label: ti.store,
          onClick: () =>
            bus.emit('interaction:depositRequested', {
              objectId: target.id,
              instanceId: hand.instanceId,
              quantity: hand.quantity,
              fromHand: true,
            }),
        });
      }
      actions.push({
        label: ti.drop,
        onClick: () => {
          bus.emit('inventory:dropRequested', { inHand: true });
          setPersonalSelection(null);
        },
      });

      return {
        title: getLocalizedText(hand.name, locale),
        categoryLabel: tiInt.categories[hand.category],
        description: getLocalizedText(hand.description, locale),
        dimensions: { width: hand.gridWidth, height: hand.gridHeight },
        unitWeightKg: hand.unitWeightKg,
        totalWeightKg: hand.totalWeightKg,
        quantity: hand.quantity,
        maxStack: hand.maxStack,
        ...(hand.equipSlot
          ? { equipSlotLabel: ti.equipmentSlots[hand.equipSlot] }
          : {}),
        ...(def?.compartments?.length
          ? { compartmentsCount: def.compartments.length }
          : {}),
        icon: (
          <ItemGlyph
            itemId={hand.itemId}
            category={hand.category}
            className="h-5 w-5"
          />
        ),
        actions,
      };
    }

    const gear = inventory.equipped[personalSelection.slot];
    if (!gear) return null;
    return {
      title: getLocalizedText(gear.name, locale),
      categoryLabel: tiInt.categories[gear.category],
      description: getLocalizedText(gear.description, locale),
      dimensions: { width: gear.gridWidth, height: gear.gridHeight },
      unitWeightKg: gear.weightKg,
      equipSlotLabel: ti.equipmentSlots[gear.slot],
      ...(gear.compartments.length > 0
        ? { compartmentsCount: gear.compartments.length }
        : {}),
      icon: <EquipmentGlyph slot={gear.slot} className="h-5 w-5" />,
      actions: [
        {
          label: ti.unequip,
          primary: true,
          onClick: () =>
            bus.emit('inventory:unequipRequested', { slot: gear.slot }),
        },
        {
          label: ti.drop,
          onClick: () => {
            bus.emit('inventory:dropRequested', { equipSlot: gear.slot });
          },
        },
      ],
    };
  }, [
    personalSelection,
    itemByUid,
    inventory.inHand,
    inventory.equipped,
    registry.interactions.items,
    ti,
    tiInt.categories,
    locale,
    bus,
    isContainerAccessible,
    target,
  ]);

  const weightRatio = Math.max(
    0,
    Math.min(1, inventory.currentWeightKg / Math.max(0.001, inventory.maxWeightKg))
  );
  const nearWeightLimit = weightRatio >= 0.9;

  const hoverForBoard = (boardId: string): GridHoverPreview | null => {
    if (
      !activeDrag ||
      activeDrag.hoverBoardId !== boardId ||
      activeDrag.hoverCellX === null ||
      activeDrag.hoverCellY === null
    ) {
      return null;
    }
    return {
      uid:
        activeDrag.source.kind === 'equipped'
          ? `equip_${activeDrag.source.slot}`
          : activeDrag.source.uid,
      x: activeDrag.hoverCellX,
      y: activeDrag.hoverCellY,
      width: activeDrag.source.width,
      height: activeDrag.source.height,
      rotated: activeDrag.rotated,
      valid: activeDrag.hoverValid,
    };
  };

  const detailLabels = {
    dimensions: ti.dimensionsLabel,
    quantity: ti.quantityLabel,
    weight: ti.weightLabel,
    total: ti.totalWeightLabel,
    category: ti.categoryLabel,
    equipSlot: ti.equipSlotLabel,
    compartments: ti.compartmentsCountLabel,
    closeAria: ti.closeAria,
  };

  const handleEquipmentSlotClick = (slot: EquipmentSlotId) => {
    if (suppressNextClickRef.current) return;
    const existing = inventory.equipped[slot];
    if (existing) {
      setPersonalSelection({ kind: 'equipped', slot });
      setLastDetailSide('right');
      setInlineSplitOpen(false);
    } else if (personalSelection?.kind === 'inventory') {
      bus.emit('inventory:equipRequested', {
        instanceId: personalSelection.uid,
        targetSlot: slot,
      });
    } else if (personalSelection?.kind === 'hand') {
      bus.emit('inventory:equipHandRequested', { targetSlot: slot });
    }
  };

  const handleHandSlotClick = () => {
    if (suppressNextClickRef.current) return;
    if (inventory.inHand) {
      setPersonalSelection({ kind: 'hand' });
      setLastDetailSide('right');
      setInlineSplitOpen(false);
      return;
    }
    if (personalSelection?.kind === 'inventory') {
      bus.emit('inventory:holdRequested', { instanceId: personalSelection.uid });
    } else if (containerSelection && target && isContainerTarget) {
      bus.emit('interaction:collectToPlacementRequested', {
        objectId: target.id,
        itemInstanceId: containerSelection,
        targetCompartmentId: 'in_hand',
        x: 0,
        y: 0,
        rotated: false,
      });
    }
  };

  const renderCompartmentBlock = (comp: InventoryCompartmentSnapshot) => {
    const boardItems: GridBoardItem[] = comp.board.placements
      .map((p) => {
        const item = itemByUid.get(p.uid);
        if (!item) return null;
        return {
          uid: item.instanceId,
          itemId: item.itemId,
          category: item.category,
          name: item.name,
          quantity: item.quantity,
          width: item.gridWidth,
          height: item.gridHeight,
        };
      })
      .filter((x): x is GridBoardItem => x !== null);

    return (
      <div
        key={comp.id}
        data-testid={`inventory-compartment-${comp.id}`}
        className={`flex flex-col gap-1 border border-white/10 bg-[#0B0C0E] p-2 ${
          comp.cols >= 4 ? 'sm:col-span-2' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-[8px] uppercase tracking-[0.04em] text-[#A8AAB0]">
            {getLocalizedText(comp.label, locale)}{' '}
            <span className="font-mono-tabular text-[#6F7378]">
              {comp.cols}×{comp.rows}
            </span>
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid={`compartment-compact-${comp.id}`}
              aria-label={`${ti.compact}: ${getLocalizedText(comp.label, locale)}`}
              title={ti.compact}
              disabled={boardItems.length === 0}
              onClick={() =>
                bus.emit('inventory:compactCompartmentRequested', {
                  compartmentId: comp.id,
                })
              }
              className="border border-white/12 bg-white/[0.03] p-1 text-[#9A9E9F] hover:border-white/30 hover:text-[#F1EDE4] disabled:opacity-30 cursor-pointer"
            >
              <Minimize2 className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid={`compartment-sort-${comp.id}`}
              aria-label={`${ti.sort}: ${getLocalizedText(comp.label, locale)}`}
              title={ti.sort}
              disabled={boardItems.length === 0}
              onClick={() =>
                bus.emit('inventory:sortCompartmentRequested', {
                  compartmentId: comp.id,
                })
              }
              className="border border-white/12 bg-white/[0.03] p-1 text-[#9A9E9F] hover:border-white/30 hover:text-[#F1EDE4] disabled:opacity-30 cursor-pointer"
            >
              <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>

        <GridBoardView
          boardId={comp.id}
          board={comp.board}
          items={boardItems}
          locale={locale}
          cellSizePx={CELL_PX}
          selectionUid={
            personalSelection?.kind === 'inventory' ? personalSelection.uid : null
          }
          draggingUid={
            activeDrag?.source.kind === 'inventory'
              ? activeDrag.source.uid
              : null
          }
          hover={hoverForBoard(comp.id)}
          ariaLabel={getLocalizedText(comp.label, locale)}
          onItemClick={(uid) => {
            if (suppressNextClickRef.current) return;
            setPersonalSelection({ kind: 'inventory', uid });
            setLastDetailSide('right');
            setInlineSplitOpen(false);
          }}
          onItemPointerDown={(event, uid) => {
            const rec = itemByUid.get(uid);
            if (rec) startInventoryDrag(event, rec);
          }}
          onItemHover={(uid, cx, cy) => {
            if (!uid || activeDrag || contextMenu) {
              setHoverTooltip(null);
              return;
            }
            const rec = itemByUid.get(uid);
            if (!rec || cx === undefined || cy === undefined) return;
            setHoverTooltip({
              clientX: cx,
              clientY: cy,
              title: getLocalizedText(rec.name, locale),
              categoryLabel: tiInt.categories[rec.category],
              quantity: rec.quantity,
              unitWeightKg: rec.unitWeightKg,
              dimensions: { width: rec.gridWidth, height: rec.gridHeight },
            });
          }}
          onItemContextMenu={(event, uid) => {
            openContextMenuAt(event.clientX, event.clientY, {
              kind: 'inventory',
              uid,
            });
          }}
          onCellClick={(x, y) => {
            if (suppressNextClickRef.current) return;
            if (personalSelection?.kind === 'inventory') {
              const currentPlacement = inventory.placements[personalSelection.uid];
              bus.emit('inventory:moveRequested', {
                instanceId: personalSelection.uid,
                targetCompartmentId: comp.id,
                x,
                y,
                rotated: Boolean(currentPlacement?.rotated),
              });
            } else if (personalSelection?.kind === 'hand') {
              bus.emit('inventory:stowHandRequested', {
                targetCompartmentId: comp.id,
                x,
                y,
                rotated: false,
              });
            } else if (containerSelection && target) {
              bus.emit('interaction:collectToPlacementRequested', {
                objectId: target.id,
                itemInstanceId: containerSelection,
                targetCompartmentId: comp.id,
                x,
                y,
              });
            }
          }}
        />
      </div>
    );
  };

  const activeFocusedSlot = target?.activeSearchInstanceId
    ? containerModel.slotByUid.get(target.activeSearchInstanceId)
    : undefined;
  const focusedSlotPercent = activeFocusedSlot
    ? Math.round(activeFocusedSlot.progressRatio * 100)
    : 0;
  const searchPercent = target ? Math.round(target.searchProgressRatio * 100) : 0;

  const mobileDetail =
    lastDetailSide === 'left'
      ? containerDetailContent ?? personalDetailContent
      : personalDetailContent ?? containerDetailContent;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={ti.title}
      data-testid="inventory-workspace"
      data-layout={inventoryLayout}
      className="pointer-events-none fixed inset-0 z-40"
    >
      {/* Intercepts canvas pointer events during active drag so canvas never polls underneath */}
      {activeDrag && (
        <div
          aria-hidden="true"
          className="pointer-events-auto fixed inset-0 z-30 cursor-grabbing"
        />
      )}

      <div className="pointer-events-auto fixed inset-x-3 top-3 bottom-3 flex flex-col gap-2 md:pointer-events-none md:inset-0 md:block">
        <div className="strandkin-scroll-hidden flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto md:contents">
          {/* LEFT FLOATING PANEL: Nearby container (only when near a container) */}
        {isContainerTarget && target && (
          <section
            data-testid="inventory-container-panel"
            aria-label={getLocalizedText(target.label, locale)}
            className="pointer-events-auto relative flex w-full shrink-0 flex-col border border-white/16 bg-[#090A0C]/[0.97] text-xs text-[#E6E2D8] shadow-2xl md:fixed md:left-5 md:top-16 md:max-h-[calc(100vh-5.5rem)] md:w-[356px]"
          >
            <ScrollIndicatorRail
              scrollRef={containerScrollRef}
              side="left"
              ariaLabel={getLocalizedText(target.label, locale)}
            />

            <header className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5">
              <div className="min-w-0">
                <h3 className="truncate font-display text-[12px] font-semibold uppercase tracking-[0.15em] text-[#F1EDE4]">
                  {getLocalizedText(target.label, locale)}
                </h3>
                <p className="font-mono-tabular text-[9px] uppercase tracking-[0.1em] text-[#8E9196]">
                  {target.open || !target.requiresOpenToSearch
                    ? tiInt.states.open
                    : tiInt.states.closed}
                  {target.searchable
                    ? ` · ${tiInt.searchStates[target.searchStatus === 'not_searchable' ? 'unsearched' : target.searchStatus]}`
                    : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {target.availableActions
                  .filter(
                    (a) =>
                      a === 'open' ||
                      a === 'close' ||
                      a === 'search' ||
                      a === 'pause_search'
                  )
                  .map((action) => (
                    <button
                      key={action}
                      type="button"
                      data-testid={`workspace-container-${action}`}
                      onClick={() =>
                        bus.emit('interaction:actionRequested', {
                          objectId: target.id,
                          action,
                        })
                      }
                      className="border border-white/18 bg-white/[0.06] px-2 py-1 text-[9px] uppercase tracking-[0.12em] text-[#E6E2D8] hover:border-white/36 hover:bg-white/[0.14] cursor-pointer whitespace-nowrap"
                    >
                      {action === 'search' && target.searchStatus === 'paused'
                        ? tiInt.actions.resumeSearch
                        : tiInt.actions[action]}
                    </button>
                  ))}
              </div>
            </header>

            {target.searchable &&
              (target.open ||
                !target.requiresOpenToSearch ||
                target.searchProgressSec > 0) && (
                <div className="border-b border-white/10 px-3 py-2">
                  <div className="flex items-center justify-between gap-2 font-mono-tabular text-[9px] uppercase tracking-[0.1em] text-[#9A9E9F]">
                    <span>
                      {target.searchStatus === 'completed'
                        ? tiInt.searchCompletePrompt
                        : tiInt.searchingSlotPrompt}
                    </span>
                    <span className="text-[#C8BFA8]">
                      {searchPercent}% · {target.searchProgressSec.toFixed(1)}/
                      {target.searchTotalSec.toFixed(1)}s
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden bg-white/10">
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
                    <div className="mt-1.5">
                      <div className="flex items-center justify-between gap-2 font-mono-tabular text-[9px] text-[#D6B36A]">
                        <span>{tiInt.slotAnalyzing}</span>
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

            <div
              ref={containerScrollRef}
              className="strandkin-scroll-hidden flex min-h-0 flex-1 flex-col items-center overflow-y-auto overflow-x-hidden p-3"
            >
              {!isContainerAccessible ? (
                <p className="py-2 text-center text-[11px] text-[#8E9196]">
                  {ti.containerClosed}
                </p>
              ) : target.containerGridSlots.length === 0 ? (
                <p className="py-2 text-center text-[11px] text-[#7D8085]">
                  {target.searchable && target.searchStatus !== 'completed'
                    ? ti.containerSearchHint
                    : ti.containerEmpty}
                </p>
              ) : (
                <>
                  <GridBoardView
                    boardId={CONTAINER_BOARD_ID}
                    board={containerModel.board}
                    items={containerModel.discoveredItems}
                    maskedSlots={target.containerGridSlots}
                    locale={locale}
                    cellSizePx={CELL_PX}
                    selectionUid={containerSelection}
                    draggingUid={
                      activeDrag?.source.kind === 'container'
                        ? activeDrag.source.uid
                        : null
                    }
                    hover={hoverForBoard(CONTAINER_BOARD_ID)}
                    ariaLabel={getLocalizedText(target.label, locale)}
                    onItemClick={(uid) => {
                      if (suppressNextClickRef.current) return;
                      setContainerSelection(uid);
                      setLastDetailSide('left');
                      setInlineSplitOpen(false);
                    }}
                    onItemPointerDown={(event, uid) => {
                      const slot = containerModel.slotByUid.get(uid);
                      if (slot && slot.discovered) {
                        startContainerDrag(event, slot);
                      }
                    }}
                    onItemHover={(uid, cx, cy) => {
                      if (!uid || activeDrag || contextMenu) {
                        setHoverTooltip(null);
                        return;
                      }
                      const slot = containerModel.slotByUid.get(uid);
                      if (
                        !slot ||
                        !slot.discovered ||
                        cx === undefined ||
                        cy === undefined
                      ) {
                        return;
                      }
                      setHoverTooltip({
                        clientX: cx,
                        clientY: cy,
                        title: getLocalizedText(slot.name, locale),
                        categoryLabel: tiInt.categories[slot.category],
                        quantity: slot.quantity,
                        unitWeightKg: slot.unitWeightKg,
                        dimensions: {
                          width: slot.gridWidth,
                          height: slot.gridHeight,
                        },
                      });
                    }}
                    onItemContextMenu={(event, uid) => {
                      openContextMenuAt(event.clientX, event.clientY, {
                        kind: 'container',
                        uid,
                      });
                    }}
                    onMaskedSlotClick={(instanceId) => {
                      bus.emit('interaction:focusSearchItemRequested', {
                        objectId: target.id,
                        itemInstanceId: instanceId,
                      });
                    }}
                    onCellClick={(x, y) => {
                      if (suppressNextClickRef.current) return;
                      if (personalSelection?.kind === 'inventory') {
                        const rec = itemByUid.get(personalSelection.uid);
                        if (!rec) return;
                        const currentPlacement =
                          inventory.placements[personalSelection.uid];
                        bus.emit('interaction:depositRequested', {
                          objectId: target.id,
                          instanceId: rec.instanceId,
                          quantity: rec.quantity,
                          x,
                          y,
                          rotated: Boolean(currentPlacement?.rotated),
                        });
                      } else if (
                        personalSelection?.kind === 'hand' &&
                        inventory.inHand
                      ) {
                        bus.emit('interaction:depositRequested', {
                          objectId: target.id,
                          instanceId: inventory.inHand.instanceId,
                          quantity: inventory.inHand.quantity,
                          x,
                          y,
                          rotated: false,
                          fromHand: true,
                        });
                      }
                    }}
                  />
                  {target.undiscoveredCount > 0 && (
                    <p className="mt-2 text-[9px] uppercase tracking-[0.1em] text-[#8E9196]">
                      {tiInt.clickToFocusSearch}
                    </p>
                  )}
                </>
              )}
            </div>
          </section>
        )}

        {/* DESKTOP LEFT FLANKING DETAIL CARD (Container selection) */}
        {containerDetailContent && (
          <div className="pointer-events-none hidden md:fixed md:left-[386px] md:top-16 md:z-40 md:block">
            <ItemDetailCard
              testId="inventory-container-detail"
              detail={containerDetailContent}
              labels={detailLabels}
              className="md:w-[236px] xl:w-[268px]"
              onClose={() => setContainerSelection(null)}
            />
          </div>
        )}

        {/* DESKTOP RIGHT FLANKING DETAIL CARD (Personal / Equipment / Hand selection) */}
        {personalDetailContent && (
          <div className="pointer-events-none hidden md:fixed md:right-[456px] md:top-16 md:z-40 md:block">
            <ItemDetailCard
              testId="inventory-detail"
              detail={personalDetailContent}
              labels={detailLabels}
              className="md:w-[236px] xl:w-[268px]"
              onClose={() => {
                setPersonalSelection(null);
                setInlineSplitOpen(false);
              }}
            />

            {inlineSplitOpen && personalSelection?.kind === 'inventory' && (() => {
              const splitItem = itemByUid.get(personalSelection.uid);
              if (!splitItem || !splitItem.stackable || splitItem.quantity <= 1) {
                return null;
              }
              return (
                <div
                  data-testid="inventory-split-picker"
                  className="pointer-events-auto mt-1.5 flex w-[236px] xl:w-[268px] flex-col gap-2 border border-white/16 bg-[#090A0C]/95 p-2.5 text-xs text-[#E6E2D8]"
                >
                  <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.12em] text-[#C8BFA8]">
                    <span>{ti.split}</span>
                    <span className="font-mono-tabular">
                      {inlineSplitQty} / {splitItem.quantity - 1}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label={ti.quantityLabel}
                    min={1}
                    max={splitItem.quantity - 1}
                    value={Math.min(inlineSplitQty, splitItem.quantity - 1)}
                    onChange={(e) => setInlineSplitQty(Number(e.target.value))}
                    className="w-full accent-[#8FB88A]"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setInlineSplitOpen(false)}
                      className="border border-white/16 px-2 py-1 text-[9px] uppercase tracking-[0.12em] text-[#9A9E9F] hover:text-[#E6E2D8] cursor-pointer"
                    >
                      {ti.cancel}
                    </button>
                    <button
                      type="button"
                      data-testid="inventory-split-confirm"
                      onClick={() => {
                        bus.emit('inventory:splitRequested', {
                          instanceId: splitItem.instanceId,
                          quantity: Math.min(inlineSplitQty, splitItem.quantity - 1),
                        });
                        setInlineSplitOpen(false);
                      }}
                      className="border border-[#8FB88A]/60 bg-[#8FB88A]/18 px-2.5 py-1 text-[9px] uppercase tracking-[0.12em] text-[#F1EDE4] hover:bg-[#8FB88A]/28 cursor-pointer"
                    >
                      {ti.splitConfirm}
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* MOBILE INLINE DETAIL CARD */}
        {mobileDetail && (
          <div className="pointer-events-none shrink-0 md:hidden">
            <ItemDetailCard
              testId="inventory-detail-mobile"
              detail={mobileDetail}
              labels={detailLabels}
              onClose={() => {
                if (lastDetailSide === 'left' && containerDetailContent) {
                  setContainerSelection(null);
                } else {
                  setPersonalSelection(null);
                  setInlineSplitOpen(false);
                }
              }}
            />
          </div>
        )}

        {/* RIGHT FLOATING PANEL: Personal Inventory */}
        <section
          data-testid="inventory-personal-panel"
          className="pointer-events-auto relative flex w-full shrink-0 flex-col border border-white/16 bg-[#090A0C]/[0.97] text-xs text-[#E6E2D8] shadow-2xl md:fixed md:right-5 md:top-16 md:max-h-[calc(100vh-5.5rem)] md:w-[426px]"
        >
          <ScrollIndicatorRail
            scrollRef={personalScrollRef}
            side="right"
            ariaLabel={ti.title}
          />

          {inventoryLayout === 'docked' && !dockExpanded && (
            <button
              type="button"
              data-testid="dock-expand-btn"
              aria-label={ti.dockExpand}
              title={ti.dockExpand}
              onClick={() => setDockExpanded(true)}
              className="pointer-events-auto hidden items-center justify-center border border-white/18 bg-[#090A0C]/[0.96] text-[#C8BFA8] shadow-2xl transition-colors duration-150 hover:border-white/38 hover:text-[#F1EDE4] cursor-pointer md:absolute md:bottom-0 md:right-[calc(100%+10px)] md:flex md:h-28 md:w-8"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          {/* Header */}
          <header className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5">
            <div className="min-w-0">
              <h2 className="font-display text-[12px] font-semibold uppercase tracking-[0.16em] text-[#F1EDE4]">
                {ti.title}
              </h2>
              <p className="text-[9px] uppercase tracking-[0.1em] text-[#7D8085]">
                {ti.keyboardHint}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                aria-label={ti.closeAria}
                data-testid="inventory-close-btn"
                onClick={onClose}
                className="border border-white/18 bg-white/[0.04] px-2.5 py-1 text-[10px] uppercase tracking-[0.12em] text-[#E6E2D8] hover:border-white/38 hover:bg-white/[0.12] cursor-pointer"
              >
                {ti.closeButton}
              </button>
            </div>
          </header>

          {/* Global Carry Load / Weight Indicator */}
          <div className="border-b border-white/10 px-3 py-2">
            <div className="flex items-center justify-between gap-2 font-mono-tabular text-[10px] uppercase tracking-[0.12em]">
              <span className="text-[#8E9196]">
                {ti.weightLabel} · {inventory.usedSlots} {ti.slotsLabel}
              </span>
              <span
                data-testid="inventory-weight"
                className={nearWeightLimit ? 'text-[#D6B36A]' : 'text-[#C8BFA8]'}
              >
                {inventory.currentWeightKg.toFixed(2)} /{' '}
                {inventory.maxWeightKg.toFixed(1)} kg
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
                  nearWeightLimit ? 'bg-[#D6B36A]' : 'bg-[#8FB88A]'
                }`}
                style={{ width: `${weightRatio * 100}%` }}
              />
            </div>
          </div>

          {feedbackMsg && (
            <div
              role="status"
              data-testid="inventory-mutation-feedback"
              className="border-b border-[#B09A7A]/45 bg-[#B09A7A]/14 px-3 py-1.5 text-[10px] text-[#E8DFC8]"
            >
              {feedbackMsg}
            </div>
          )}

          {/* Equipment (classic only) + Scrollable Vertical Storage Stack */}
          <div
            ref={personalScrollRef}
            className="strandkin-scroll-hidden flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-2.5"
          >
            {inventoryLayout === 'classic' && (
              <EquipmentPanel
                texts={texts}
                locale={locale}
                equipped={inventory.equipped}
                selectedSlot={
                  personalSelection?.kind === 'equipped'
                    ? personalSelection.slot
                    : null
                }
                draggingEquipSlot={
                  activeDrag?.source.kind === 'equipped'
                    ? activeDrag.source.slot
                    : null
                }
                dragExpectedSlot={
                  activeDrag?.source.kind === 'inventory' ||
                  activeDrag?.source.kind === 'container' ||
                  activeDrag?.source.kind === 'hand'
                    ? activeDrag.source.equipSlot ?? null
                    : null
                }
                hoveredSlot={activeDrag?.hoverEquipSlot ?? null}
                onSlotClick={handleEquipmentSlotClick}
                onSlotContextMenu={(event, slot) => {
                  openContextMenuAt(event.clientX, event.clientY, {
                    kind: 'equipped',
                    slot,
                  });
                }}
                onSlotPointerDown={startEquippedDrag}
                onSlotHoverEnter={() => {}}
                onSlotHoverLeave={() => {}}
              />
            )}

            {/* Vertical Storage Stack */}
            <div
              data-testid="inventory-storage-stack"
              className="flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between px-0.5 text-[10px] uppercase tracking-[0.14em] text-[#8E9196]">
                <span>{ti.compartmentsHeading}</span>
              </div>

              {/* Equipped Backpack (ONLY rendered if equipped) */}
              {backpackGear && backpackCompartments.length > 0 && (
                <div
                  data-testid="storage-group-backpack"
                  className="flex flex-col gap-1.5 border border-white/14 bg-[#0D0E11] p-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-display text-[11px] uppercase tracking-[0.14em] text-[#E6E2D8]">
                      {getLocalizedText(backpackGear.name, locale)}
                    </span>
                    <span className="text-[9px] uppercase tracking-[0.12em] text-[#8FB88A]">
                      {ti.equipmentSlots.backpack}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {backpackCompartments.map(renderCompartmentBlock)}
                  </div>
                </div>
              )}

              {/* Equipped Garment Compartments */}
              {garmentSections.map(({ slot, gear, compartments }) => (
                <div
                  key={slot}
                  data-testid={`storage-group-${slot}`}
                  className="flex flex-col gap-1.5 border border-white/12 bg-[#0D0E11] p-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-display text-[11px] uppercase tracking-[0.14em] text-[#E6E2D8]">
                      {getLocalizedText(gear.name, locale)}
                    </span>
                    <span className="text-[9px] uppercase tracking-[0.12em] text-[#8E9196]">
                      {ti.equipmentSlots[slot]}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {compartments.map(renderCompartmentBlock)}
                  </div>
                </div>
              ))}

              {/* Unowned compartments fallback if any */}
              {unownedCompartments.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {unownedCompartments.map(renderCompartmentBlock)}
                </div>
              )}

              {inventory.compartments.length === 0 && (
                <p className="border border-dashed border-white/12 p-3 text-center text-[11px] text-[#7D8085]">
                  {ti.noStorageEquipped}
                </p>
              )}
            </div>
          </div>

          {/* Mobile quick action bar for selected personal item */}
          {personalSelection && (
            <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-1.5 text-[10px] text-[#9A9E9F] md:hidden">
              <span className="truncate">{ti.selectedLabel}</span>
              <button
                type="button"
                onClick={(e) =>
                  openContextMenuAt(
                    e.currentTarget.getBoundingClientRect().left,
                    e.currentTarget.getBoundingClientRect().top - 120,
                    personalSelection
                  )
                }
                className="flex items-center gap-1 border border-white/18 px-2 py-0.5 text-[9px] uppercase tracking-[0.12em] text-[#E6E2D8]"
              >
                <MoreVertical className="h-3 w-3" aria-hidden="true" />
                {ti.detailsTitle}
              </button>
            </div>
          )}
        </section>
        </div>

        {/* CLASSIC LAYOUT: Centered bottom "Item na mão" bar */}
        {inventoryLayout === 'classic' && (
          <div className="pointer-events-none flex shrink-0 justify-center md:fixed md:bottom-4 md:left-1/2 md:z-40 md:-translate-x-1/2">
            <HandSlotPanel
              texts={texts}
              locale={locale}
              inHand={inventory.inHand}
              selected={personalSelection?.kind === 'hand'}
              dragging={activeDrag?.source.kind === 'hand'}
              dragHovered={Boolean(activeDrag?.hoverHand)}
              dragActive={Boolean(
                activeDrag &&
                  (activeDrag.source.kind === 'inventory' ||
                    activeDrag.source.kind === 'container')
              )}
              variant="classic"
              onClick={handleHandSlotClick}
              onContextMenu={(event) =>
                openContextMenuAt(event.clientX, event.clientY, { kind: 'hand' })
              }
              onPointerDown={startHandDrag}
            />
          </div>
        )}

        {/* DOCKED LAYOUT: Collapsible / Expandable Bottom Equipment + "Item na mão" Dock */}
        {inventoryLayout === 'docked' && (
          <>
            {dockExpanded ? (
              <div
                data-testid="inventory-bottom-dock"
                className="pointer-events-none flex shrink-0 flex-col items-center md:fixed md:bottom-4 md:left-[386px] md:right-[456px] md:z-40"
              >
                <div className="flex w-full max-w-[548px] flex-col">
                  <div className="mb-1 flex justify-end">
                    <button
                      type="button"
                      data-testid="dock-collapse-btn"
                      aria-label={ti.dockCollapse}
                      title={ti.dockCollapse}
                      onClick={() => setDockExpanded(false)}
                      className="pointer-events-auto flex h-6 w-8 items-center justify-center border border-white/18 bg-[#090A0C]/95 text-[#C8BFA8] transition-colors duration-150 hover:border-white/38 hover:text-[#F1EDE4] cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="strandkin-scroll-hidden pointer-events-auto flex max-h-[38vh] flex-col overflow-y-auto border border-white/16 bg-[#090A0C]/[0.97] p-2 text-xs text-[#E6E2D8] shadow-2xl md:max-h-none md:overflow-visible">
                    {/* Dual compact header strips matching wireframe */}
                    <div className="mb-1.5 flex flex-col gap-1 border-b border-white/10 pb-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-[11px] font-semibold uppercase tracking-[0.15em] text-[#F1EDE4]">
                          {ti.equipmentTitle}
                        </span>
                        <span className="text-[9px] uppercase tracking-[0.12em] text-[#8E9196]">
                          {ti.inHandTitle}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[9px] uppercase tracking-[0.08em] text-[#7D8085]">
                        <span>{ti.equipmentHint}</span>
                        <span className="font-mono-tabular text-[#9A9E9F]">
                          {inventory.inHand
                            ? getLocalizedText(inventory.inHand.name, locale)
                            : ti.inHandEmpty}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                      <div className="min-w-0 flex-1">
                        <EquipmentPanel
                          texts={texts}
                          locale={locale}
                          equipped={inventory.equipped}
                          selectedSlot={
                            personalSelection?.kind === 'equipped'
                              ? personalSelection.slot
                              : null
                          }
                          draggingEquipSlot={
                            activeDrag?.source.kind === 'equipped'
                              ? activeDrag.source.slot
                              : null
                          }
                          dragExpectedSlot={
                            activeDrag?.source.kind === 'inventory' ||
                            activeDrag?.source.kind === 'container' ||
                            activeDrag?.source.kind === 'hand'
                              ? activeDrag.source.equipSlot ?? null
                              : null
                          }
                          hoveredSlot={activeDrag?.hoverEquipSlot ?? null}
                          compact
                          onSlotClick={handleEquipmentSlotClick}
                          onSlotContextMenu={(event, slot) => {
                            openContextMenuAt(event.clientX, event.clientY, {
                              kind: 'equipped',
                              slot,
                            });
                          }}
                          onSlotPointerDown={startEquippedDrag}
                          onSlotHoverEnter={() => {}}
                          onSlotHoverLeave={() => {}}
                        />
                      </div>

                      <div className="shrink-0 sm:w-[138px] lg:w-[156px]">
                        <HandSlotPanel
                          texts={texts}
                          locale={locale}
                          inHand={inventory.inHand}
                          selected={personalSelection?.kind === 'hand'}
                          dragging={activeDrag?.source.kind === 'hand'}
                          dragHovered={Boolean(activeDrag?.hoverHand)}
                          dragActive={Boolean(
                            activeDrag &&
                              (activeDrag.source.kind === 'inventory' ||
                                activeDrag.source.kind === 'container')
                          )}
                          variant="docked"
                          onClick={handleHandSlotClick}
                          onContextMenu={(event) =>
                            openContextMenuAt(event.clientX, event.clientY, {
                              kind: 'hand',
                            })
                          }
                          onPointerDown={startHandDrag}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="pointer-events-none flex shrink-0 justify-end md:hidden">
                <button
                  type="button"
                  data-testid="dock-expand-btn-mobile"
                  aria-label={ti.dockExpand}
                  title={ti.dockExpand}
                  onClick={() => setDockExpanded(true)}
                  className="pointer-events-auto flex h-9 w-full items-center justify-center gap-2 border border-white/18 bg-[#090A0C]/[0.96] px-3 text-[10px] uppercase tracking-[0.12em] text-[#C8BFA8] shadow-2xl transition-colors duration-150 hover:border-white/38 hover:text-[#F1EDE4] cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {ti.equipmentTitle} · {ti.inHandTitle}
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* HOVER TOOLTIP */}
      {hoverTooltip && !activeDrag && !contextMenu && (
        <div
          role="tooltip"
          data-testid="inventory-hover-tooltip"
          className="pointer-events-none fixed z-50 w-48 border border-white/18 bg-[#08090B]/96 px-2.5 py-2 text-[10px] text-[#E6E2D8] shadow-xl"
          style={{
            left: `${Math.min(
              hoverTooltip.clientX + 14,
              (typeof window !== 'undefined' ? window.innerWidth : 1440) - 208
            )}px`,
            top: `${Math.min(
              hoverTooltip.clientY + 14,
              (typeof window !== 'undefined' ? window.innerHeight : 900) - 96
            )}px`,
          }}
        >
          <div className="truncate font-medium text-[#F1EDE4]">
            {hoverTooltip.title}
          </div>
          <div className="mt-0.5 font-mono-tabular text-[9px] text-[#9A9E9F]">
            {hoverTooltip.categoryLabel} · {hoverTooltip.dimensions.width}×
            {hoverTooltip.dimensions.height}
          </div>
          <div className="mt-0.5 font-mono-tabular text-[9px] text-[#C8BFA8]">
            {ti.quantityLabel} ×{hoverTooltip.quantity} ·{' '}
            {(hoverTooltip.unitWeightKg * hoverTooltip.quantity).toFixed(2)} kg
          </div>
        </div>
      )}

      {/* CONTEXT MENU */}
      {contextMenu && (
        <div
          role="menu"
          data-testid="inventory-context-menu"
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed z-50 flex w-48 flex-col border border-white/20 bg-[#090A0C]/98 py-1 text-xs text-[#E6E2D8] shadow-2xl"
          style={{ left: `${contextMenu.clientX}px`, top: `${contextMenu.clientY}px` }}
        >
          {(() => {
            const mt = contextMenu.target;
            if (mt.kind === 'inventory') {
              const item = itemByUid.get(mt.uid);
              if (!item) return null;
              const canRotate = item.gridWidth !== item.gridHeight;
              return (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPersonalSelection({ kind: 'inventory', uid: mt.uid });
                      setLastDetailSide('right');
                      setContextMenu(null);
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 text-left text-[11px] hover:bg-white/[0.08] cursor-pointer"
                  >
                    <Package className="h-3.5 w-3.5 text-[#9A9E9F]" />
                    <span>{ti.examine}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      bus.emit('inventory:holdRequested', {
                        instanceId: item.instanceId,
                      });
                      setContextMenu(null);
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 text-left text-[11px] text-[#C8BFA8] hover:bg-white/[0.08] cursor-pointer"
                  >
                    <Hand className="h-3.5 w-3.5 text-[#C8BFA8]" />
                    <span>{ti.holdInHand}</span>
                  </button>
                  {canRotate && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        bus.emit('inventory:rotateRequested', {
                          instanceId: item.instanceId,
                        });
                        setContextMenu(null);
                      }}
                      className="flex items-center gap-2 px-3 py-1.5 text-left text-[11px] hover:bg-white/[0.08] cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5 text-[#9A9E9F]" />
                      <span>{ti.rotate}</span>
                    </button>
                  )}
                  {item.equipSlot && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        bus.emit('inventory:equipRequested', {
                          instanceId: item.instanceId,
                          targetSlot: item.equipSlot,
                        });
                        setContextMenu(null);
                      }}
                      className="px-3 py-1.5 text-left text-[11px] text-[#8FB88A] hover:bg-white/[0.08] cursor-pointer"
                    >
                      {ti.equip}
                    </button>
                  )}
                  {isContainerAccessible && target && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        bus.emit('interaction:depositRequested', {
                          objectId: target.id,
                          instanceId: item.instanceId,
                          quantity: item.quantity,
                        });
                        setContextMenu(null);
                      }}
                      className="px-3 py-1.5 text-left text-[11px] hover:bg-white/[0.08] cursor-pointer"
                    >
                      {ti.store}
                    </button>
                  )}
                  {item.stackable && item.quantity > 1 && !contextMenu.splitOpen && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() =>
                        setContextMenu((prev) =>
                          prev ? { ...prev, splitOpen: true } : null
                        )
                      }
                      className="px-3 py-1.5 text-left text-[11px] hover:bg-white/[0.08] cursor-pointer"
                    >
                      {ti.split}
                    </button>
                  )}
                  {item.stackable && item.quantity > 1 && contextMenu.splitOpen && (
                    <div className="border-y border-white/10 bg-white/[0.03] px-3 py-2">
                      <div className="flex justify-between font-mono-tabular text-[10px] text-[#C8BFA8]">
                        <span>{ti.split}</span>
                        <span>
                          {contextMenu.splitQty}/{item.quantity - 1}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={item.quantity - 1}
                        value={Math.min(contextMenu.splitQty, item.quantity - 1)}
                        onChange={(e) =>
                          setContextMenu((prev) =>
                            prev
                              ? { ...prev, splitQty: Number(e.target.value) }
                              : null
                          )
                        }
                        className="mt-1 w-full accent-[#8FB88A]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          bus.emit('inventory:splitRequested', {
                            instanceId: item.instanceId,
                            quantity: Math.min(
                              contextMenu.splitQty,
                              item.quantity - 1
                            ),
                          });
                          setContextMenu(null);
                        }}
                        className="mt-1 w-full border border-[#8FB88A]/60 bg-[#8FB88A]/16 py-1 text-[10px] uppercase tracking-[0.12em] text-[#F1EDE4] cursor-pointer"
                      >
                        {ti.splitConfirm}
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      bus.emit('inventory:dropRequested', {
                        instanceId: item.instanceId,
                        quantity: item.quantity,
                      });
                      setPersonalSelection(null);
                      setContextMenu(null);
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 text-left text-[11px] text-[#D6B36A] hover:bg-white/[0.08] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{ti.drop}</span>
                  </button>
                </>
              );
            }

            if (mt.kind === 'container' && target) {
              const slot = containerModel.slotByUid.get(mt.uid);
              if (!slot || !slot.discovered) return null;
              return (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setContainerSelection(mt.uid);
                      setLastDetailSide('left');
                      setContextMenu(null);
                    }}
                    className="px-3 py-1.5 text-left text-[11px] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {ti.examine}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      bus.emit('interaction:collectToPlacementRequested', {
                        objectId: target.id,
                        itemInstanceId: slot.instanceId,
                      });
                      setContextMenu(null);
                    }}
                    className="px-3 py-1.5 text-left text-[11px] text-[#8FB88A] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {ti.collect}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      bus.emit('interaction:collectToPlacementRequested', {
                        objectId: target.id,
                        itemInstanceId: slot.instanceId,
                        targetCompartmentId: 'in_hand',
                        x: 0,
                        y: 0,
                        rotated: false,
                      });
                      setContextMenu(null);
                    }}
                    className="px-3 py-1.5 text-left text-[11px] text-[#C8BFA8] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {ti.holdInHand}
                  </button>
                </>
              );
            }

            if (mt.kind === 'equipped') {
              return (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPersonalSelection({ kind: 'equipped', slot: mt.slot });
                      setLastDetailSide('right');
                      setContextMenu(null);
                    }}
                    className="px-3 py-1.5 text-left text-[11px] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {ti.examine}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      bus.emit('inventory:unequipRequested', { slot: mt.slot });
                      setContextMenu(null);
                    }}
                    className="px-3 py-1.5 text-left text-[11px] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {ti.unequip}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      bus.emit('inventory:dropRequested', { equipSlot: mt.slot });
                      setContextMenu(null);
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 text-left text-[11px] text-[#D6B36A] hover:bg-white/[0.08] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{ti.drop}</span>
                  </button>
                </>
              );
            }

            if (mt.kind === 'hand') {
              const hand = inventory.inHand;
              if (!hand) return null;
              return (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPersonalSelection({ kind: 'hand' });
                      setLastDetailSide('right');
                      setContextMenu(null);
                    }}
                    className="px-3 py-1.5 text-left text-[11px] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {ti.examine}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      bus.emit('inventory:stowHandRequested', {});
                      setContextMenu(null);
                    }}
                    className="px-3 py-1.5 text-left text-[11px] text-[#8FB88A] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {ti.stowFromHand}
                  </button>
                  {hand.equipSlot && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        bus.emit('inventory:equipHandRequested', {
                          targetSlot: hand.equipSlot,
                        });
                        setContextMenu(null);
                      }}
                      className="px-3 py-1.5 text-left text-[11px] hover:bg-white/[0.08] cursor-pointer"
                    >
                      {ti.equip}
                    </button>
                  )}
                  {isContainerAccessible && target && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        bus.emit('interaction:depositRequested', {
                          objectId: target.id,
                          instanceId: hand.instanceId,
                          quantity: hand.quantity,
                          fromHand: true,
                        });
                        setContextMenu(null);
                      }}
                      className="px-3 py-1.5 text-left text-[11px] hover:bg-white/[0.08] cursor-pointer"
                    >
                      {ti.store}
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      bus.emit('inventory:dropRequested', { inHand: true });
                      setPersonalSelection(null);
                      setContextMenu(null);
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 text-left text-[11px] text-[#D6B36A] hover:bg-white/[0.08] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{ti.drop}</span>
                  </button>
                </>
              );
            }

            return null;
          })()}
        </div>
      )}

      {/* GPU-ACCELERATED CURSOR-FOLLOWING DRAG GHOST */}
      {activeDrag && (
        <div
          ref={dragGhostRef}
          aria-hidden="true"
          data-testid="inventory-drag-ghost"
          className={`pointer-events-none fixed left-0 top-0 z-50 flex flex-col items-center justify-center border bg-[#121418]/92 shadow-2xl will-change-transform ${
            activeDrag.hoverBoardId
              ? activeDrag.hoverValid
                ? 'border-[#8FB88A]'
                : 'border-[#B09A7A]'
              : activeDrag.hoverHand || activeDrag.hoverEquipSlot
                ? 'border-[#8FB88A]'
                : 'border-white/50'
          }`}
          style={{
            transform: `translate3d(${dragPointerRef.current.x + 10}px, ${dragPointerRef.current.y + 10}px, 0)`,
            width: `${
              (activeDrag.rotated
                ? activeDrag.source.height
                : activeDrag.source.width) * CELL_PX
            }px`,
            height: `${
              (activeDrag.rotated
                ? activeDrag.source.width
                : activeDrag.source.height) * CELL_PX
            }px`,
          }}
        >
          <ItemGlyph
            itemId={activeDrag.source.itemId}
            category={activeDrag.source.category}
            className="h-4 w-4 text-[#F1EDE4]"
          />
          {activeDrag.rotated && (
            <span className="absolute bottom-0.5 left-0.5 font-mono-tabular text-[8px] leading-none text-[#8FB88A]">
              ↻
            </span>
          )}
          {activeDrag.source.width !== activeDrag.source.height && (
            <span className="absolute right-0.5 top-0.5 font-mono-tabular text-[8px] leading-none text-[#8E9196]">
              R
            </span>
          )}
        </div>
      )}
    </div>
  );
}
