import { useEffect, useRef, useState } from 'react';
import { ContentRegistry, TreeSeasonId } from '../game/dataValidator';
import {
  GameEventBus,
  WorldStateUpdatedEvent,
  WorldStatsUpdatedEvent,
} from '../game/events';
import {
  InteractionHudSnapshot,
  InventoryTransferPayload,
} from '../game/interaction';
import {
  CharacterInventory,
  type InventoryHudSnapshot,
  type InventoryRefusalReason,
} from '../game/inventory';
import { GameRunSave, SaveSlotRecord } from '../game/saves';
import type { InventoryLayoutId } from '../game/settings';
import { LocaleId, LocaleTexts } from '../i18n/texts';
import { mountPhaserWorld, WorldControllerHandle } from '../world/PhaserWorldController';
import { FatiguePostProcessOverlay } from './FatiguePostProcessOverlay';
import { WorldHud } from './WorldHud';

const EMPTY_INTERACTION_SNAPSHOT: InteractionHudSnapshot = {
  target: null,
  nearbyCount: 0,
  nearbyIds: [],
  pendingTransferCount: 0,
};

interface WorldViewportProps {
  texts: LocaleTexts;
  locale: LocaleId;
  registry: ContentRegistry;
  initialRunSave: GameRunSave;
  initialSlotIndex: number | null;
  saveSlots: SaveSlotRecord[];
  showControlHints: boolean;
  inventoryLayout: InventoryLayoutId;
  bus: GameEventBus;
}

export function WorldViewport({
  texts,
  locale,
  registry,
  initialRunSave,
  initialSlotIndex,
  saveSlots,
  showControlHints,
  inventoryLayout,
  bus,
}: WorldViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<WorldControllerHandle | null>(null);
  const lastPositionPushRef = useRef(0);

  const lastSqueezingRef = useRef(false);

  const [runSave, setRunSave] = useState<GameRunSave>(initialRunSave);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(initialSlotIndex);
  const [worldPosition, setWorldPosition] = useState<WorldStateUpdatedEvent>({
    zoneId: initialRunSave.world.zoneId,
    x: initialRunSave.world.x,
    y: initialRunSave.world.y,
    facingAngle: initialRunSave.world.facingAngle,
    moving: false,
    squeezing: false,
    speedMultiplier: 1,
    sidewaysAngle: null,
    stamina: registry.movement.stamina.max,
    staminaDrainRate: 0,
    movementMode: 'idle',
    exhausted: false,
    carryLoadRatio: 0,
    conditioningLevel: registry.movement.conditioning.defaultLevelId,
    bodyWeightLevel: registry.movement.bodyWeight.defaultLevelId,
  });
  const [worldStats, setWorldStats] = useState<WorldStatsUpdatedEvent | null>(null);
  const initialZone =
    registry.zones.zones.find((z) => z.id === initialRunSave.world.zoneId) ??
    registry.zones.zones[0];
  const [activeSeason, setActiveSeason] = useState<TreeSeasonId>(
    initialRunSave.world.season ?? initialZone?.defaultSeason ?? 'summer'
  );
  const [paused, setPaused] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [debugVisible, setDebugVisible] = useState(false);
  const [savedFeedbackSlot, setSavedFeedbackSlot] = useState<number | null>(null);
  const [interactionSnapshot, setInteractionSnapshot] = useState<InteractionHudSnapshot>(
    EMPTY_INTERACTION_SNAPSHOT
  );
  const [interactionFeedback, setInteractionFeedback] =
    useState<InventoryTransferPayload | null>(null);
  const [inventorySnapshot, setInventorySnapshot] =
    useState<InventoryHudSnapshot>(() =>
      new CharacterInventory({
        limits: registry.inventory,
        items: registry.interactions.items,
        saveState: initialRunSave.inventory,
      }).getSnapshot()
    );
  const [inventoryRefusal, setInventoryRefusal] =
    useState<InventoryRefusalReason | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const controller = mountPhaserWorld(container, bus, initialRunSave, registry);
    controllerRef.current = controller;

    const unsubWorldState = bus.on('world:stateUpdated', (state) => {
      // The scene needs 60 Hz state internally; React only needs a readable HUD,
      // except squeezing state changes which surface immediately.
      const now =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      const squeezeChanged = state.squeezing !== lastSqueezingRef.current;
      if (!squeezeChanged && now - lastPositionPushRef.current < 100) return;
      lastSqueezingRef.current = state.squeezing;
      lastPositionPushRef.current = now;
      setWorldPosition(state);
    });

    const unsubStats = bus.on('world:statsUpdated', (stats) => {
      setWorldStats(stats);
    });

    const unsubSeason = bus.on('world:seasonChanged', ({ season }) => {
      setActiveSeason(season);
    });

    const unsubSaveCompleted = bus.on('save:completed', ({ slotIndex, runSave: saved }) => {
      setActiveSlotIndex(slotIndex);
      setRunSave(saved);
      setSavedFeedbackSlot(slotIndex);
    });

    const unsubPresetSwitched = bus.on('preset:switched', ({ runSave: updated }) => {
      setRunSave(updated);
    });

    const unsubInteractionState = bus.on('interaction:stateUpdated', (snapshot) => {
      setInteractionSnapshot(snapshot);
    });

    const unsubItemTransferred = bus.on('interaction:itemTransferred', (transfer) => {
      setInteractionFeedback(transfer);
      setInventoryRefusal(null);
    });

    const unsubInventory = bus.on('inventory:stateUpdated', (snapshot) => {
      setInventorySnapshot(snapshot);
    });

    const unsubInventoryRefused = bus.on(
      'inventory:transferRefused',
      ({ reason }) => {
        setInventoryRefusal(reason);
      }
    );

    return () => {
      unsubWorldState();
      unsubStats();
      unsubSeason();
      unsubSaveCompleted();
      unsubPresetSwitched();
      unsubInteractionState();
      unsubItemTransferred();
      unsubInventory();
      unsubInventoryRefused();
      controller.destroy();
      controllerRef.current = null;
    };
  }, [bus, initialRunSave, registry]);

  useEffect(() => {
    controllerRef.current?.setInputEnabled(!paused);
    bus.emit('world:pauseChanged', { paused });
  }, [bus, paused]);

  useEffect(() => {
    controllerRef.current?.setInventoryOpen(inventoryOpen);
  }, [inventoryOpen]);

  useEffect(() => {
    if (savedFeedbackSlot === null) return;
    const timer = window.setTimeout(() => setSavedFeedbackSlot(null), 2200);
    return () => window.clearTimeout(timer);
  }, [savedFeedbackSlot]);

  useEffect(() => {
    if (!interactionFeedback) return;
    const timer = window.setTimeout(() => setInteractionFeedback(null), 2400);
    return () => window.clearTimeout(timer);
  }, [interactionFeedback]);

  useEffect(() => {
    if (!inventoryRefusal) return;
    const timer = window.setTimeout(() => setInventoryRefusal(null), 2400);
    return () => window.clearTimeout(timer);
  }, [inventoryRefusal]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('[data-testid="inventory-workspace"]')) {
          return;
        }
        e.preventDefault();
        setPaused((prev) => !prev);
      } else if (e.key === 'F3') {
        e.preventDefault();
        setDebugVisible((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-[#070809]"
      data-testid="world-viewport"
      data-squeezing={worldPosition.squeezing ? 'true' : 'false'}
      data-speed-multiplier={String(worldPosition.speedMultiplier)}
      data-movement-mode={worldPosition.movementMode}
      data-stamina={worldPosition.stamina.toFixed(1)}
      data-conditioning-level={worldPosition.conditioningLevel}
      data-weight-level={worldPosition.bodyWeightLevel}
      data-interaction-target={interactionSnapshot.target?.id ?? ''}
    >
      <div
        ref={containerRef}
        className="h-full w-full cursor-crosshair [&>canvas]:cursor-crosshair"
      />
      <FatiguePostProcessOverlay
        bus={bus}
        maxStamina={registry.movement.stamina.max}
        paused={paused}
        targetRef={containerRef}
      />
      <WorldHud
        texts={texts}
        locale={locale}
        registry={registry}
        runSave={runSave}
        worldPosition={worldPosition}
        worldStats={worldStats}
        activeSeason={activeSeason}
        saveSlots={saveSlots}
        activeSlotIndex={activeSlotIndex}
        paused={paused}
        savedFeedbackSlot={savedFeedbackSlot}
        showControlHints={showControlHints}
        inventoryLayout={inventoryLayout}
        debugVisible={debugVisible}
        interactionSnapshot={interactionSnapshot}
        interactionFeedback={interactionFeedback}
        inventorySnapshot={inventorySnapshot}
        inventoryRefusal={inventoryRefusal}
        bus={bus}
        onInventoryOpenChange={setInventoryOpen}
        onTogglePause={() => setPaused((prev) => !prev)}
      />
    </div>
  );
}
