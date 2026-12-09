import { useEffect, useState } from 'react';
import { InventoryWorkspace } from './inventory/InventoryWorkspace';
import { ContentRegistry, TreeSeasonId, getLocalizedText } from '../game/dataValidator';
import {
  DEFAULT_DEBUG_LAYER_VISIBILITY,
  DebugLayerVisibility,
  GameEventBus,
  WorldStateUpdatedEvent,
  WorldStatsUpdatedEvent,
} from '../game/events';
import {
  kmhToPixelsPerSecond,
  resolveBodyWeightLevelDef,
  resolveCarryLoadSpeedMultiplier,
  resolveCarryLoadStaminaDrainMultiplier,
  resolveConditioningLevelDef,
  resolveEffectiveStaminaDrainPerSecond,
  resolveEffectiveStaminaRegenPerSecond,
  resolveModeEffectiveBaseSpeedKmh,
  resolveStaminaDrainMultiplier,
} from '../game/movement';
import {
  InteractionHudSnapshot,
  InventoryTransferPayload,
} from '../game/interaction';
import type {
  InventoryHudSnapshot,
  InventoryRefusalReason,
} from '../game/inventory';
import { Hand } from 'lucide-react';
import { GameRunSave, SaveSlotRecord } from '../game/saves';
import type { InventoryLayoutId } from '../game/settings';
import { LocaleId, LocaleTexts } from '../i18n/texts';
import { InteractionPanel } from './InteractionPanel';
import { InventoryPanel } from './InventoryPanel';
import { ItemGlyph } from './inventory/itemVisuals';

type DebugPanelTabId = 'physique' | 'world' | 'metrics';

interface WorldHudProps {
  texts: LocaleTexts;
  locale: LocaleId;
  registry: ContentRegistry;
  runSave: GameRunSave;
  worldPosition: WorldStateUpdatedEvent;
  worldStats: WorldStatsUpdatedEvent | null;
  activeSeason: TreeSeasonId;
  saveSlots: SaveSlotRecord[];
  activeSlotIndex: number | null;
  paused: boolean;
  savedFeedbackSlot: number | null;
  showControlHints: boolean;
  inventoryLayout: InventoryLayoutId;
  debugVisible: boolean;
  interactionSnapshot: InteractionHudSnapshot;
  interactionFeedback: InventoryTransferPayload | null;
  inventorySnapshot: InventoryHudSnapshot;
  inventoryRefusal: InventoryRefusalReason | null;
  bus: GameEventBus;
  onInventoryOpenChange?: (open: boolean) => void;
  onTogglePause: () => void;
}

export function WorldHud({
  texts,
  locale,
  registry,
  runSave,
  worldPosition,
  worldStats,
  activeSeason,
  saveSlots,
  activeSlotIndex,
  paused,
  savedFeedbackSlot,
  showControlHints,
  inventoryLayout,
  debugVisible,
  interactionSnapshot,
  interactionFeedback,
  inventorySnapshot,
  inventoryRefusal,
  bus,
  onInventoryOpenChange,
  onTogglePause,
}: WorldHudProps) {
  const t = texts.world;
  const zone =
    registry.zones.zones.find((z) => z.id === worldPosition.zoneId) ??
    registry.zones.zones[0];
  const preset =
    registry.presets.presets.find((p) => p.id === runSave.character.presetId) ??
    registry.presets.presets[0];

  const quickTargetSlot = activeSlotIndex ?? 1;
  const maxStamina = registry.movement.stamina.max;
  const staminaRatio = Math.max(
    0,
    Math.min(1, worldPosition.stamina / Math.max(1, maxStamina))
  );
  const intenseEnabled = registry.movement.modes.intenseRun.enabled !== false;
  const activeMovementMode =
    worldPosition.movementMode === 'intenseRun' && !intenseEnabled
      ? 'lightRun'
      : worldPosition.movementMode;
  const isRunning =
    activeMovementMode === 'lightRun' || activeMovementMode === 'intenseRun';
  const showStaminaBar =
    !paused &&
    (isRunning ||
      worldPosition.exhausted ||
      worldPosition.stamina < maxStamina - 0.01);
  const exhaustedThresholdPercent = Math.max(
    0,
    Math.min(100, (registry.movement.stamina.exhaustedUntil / Math.max(1, maxStamina)) * 100)
  );
  const [activeDebugTab, setActiveDebugTab] =
    useState<DebugPanelTabId>('physique');
  const [inventoryOpen, setInventoryOpen] = useState(false);

  useEffect(() => {
    onInventoryOpenChange?.(inventoryOpen);
  }, [inventoryOpen, onInventoryOpenChange]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }
      if (event.key.toLowerCase() === 'i' && !paused) {
        event.preventDefault();
        setInventoryOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paused]);

  const activeConditioning = resolveConditioningLevelDef(
    worldPosition.conditioningLevel,
    registry.movement
  );
  const activeBodyWeight = resolveBodyWeightLevelDef(
    worldPosition.bodyWeightLevel,
    registry.movement
  );
  const carryDrainMultiplier = resolveCarryLoadStaminaDrainMultiplier(
    worldPosition.carryLoadRatio,
    registry.movement
  );
  const carrySpeedMultiplier = resolveCarryLoadSpeedMultiplier(
    worldPosition.carryLoadRatio,
    registry.movement
  );
  const effectiveRunBaseKmh = resolveModeEffectiveBaseSpeedKmh(
    'lightRun',
    registry.movement,
    worldPosition.conditioningLevel,
    worldPosition.bodyWeightLevel
  );
  const effectiveRunLoadedKmh = effectiveRunBaseKmh * carrySpeedMultiplier;
  const effectiveRunLoadedPx = kmhToPixelsPerSecond(
    effectiveRunLoadedKmh,
    registry.movement.scale.pixelsPerMeter
  );
  const effectiveRunDrainPerSecond = resolveEffectiveStaminaDrainPerSecond({
    mode: 'lightRun',
    conditioningLevel: worldPosition.conditioningLevel,
    bodyWeightLevel: worldPosition.bodyWeightLevel,
    carryLoadRatio: worldPosition.carryLoadRatio,
    drainMultiplier: resolveStaminaDrainMultiplier(runSave.character.flags),
    catalog: registry.movement,
  });
  const effectiveIdleRegenPerSecond = resolveEffectiveStaminaRegenPerSecond({
    moving: false,
    conditioningLevel: worldPosition.conditioningLevel,
    bodyWeightLevel: worldPosition.bodyWeightLevel,
    catalog: registry.movement,
  });
  const effectiveWalkRegenPerSecond = resolveEffectiveStaminaRegenPerSecond({
    moving: true,
    conditioningLevel: worldPosition.conditioningLevel,
    bodyWeightLevel: worldPosition.bodyWeightLevel,
    catalog: registry.movement,
  });

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Corners Only — keeps >= 85% of viewport completely unobstructed */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Survivor, Background, Objective, Zone */}
        {!inventoryOpen ? (
          <div className="pointer-events-auto max-w-md border border-white/14 bg-[#090A0C]/88 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="hud-survivor-name"
                className="font-display text-sm font-semibold uppercase tracking-[0.14em] text-[#F1EDE4]"
              >
                {runSave.character.survivorName}
              </span>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <span
                data-testid="hud-preset-name"
                className="uppercase tracking-[0.14em] text-[#C8BFA8]"
              >
                {getLocalizedText(preset.label, locale)}
              </span>
            </div>

            <p className="mt-1 text-[11px] uppercase tracking-[0.14em] text-[#8E9196]">
              {t.zoneLabel}:{' '}
              <span data-testid="hud-zone-name" className="text-[#D6D2C9]">
                {getLocalizedText(zone.name, locale)}
              </span>
            </p>

            <p className="mt-1.5 text-[11px] leading-relaxed text-[#B8B4AA]">
              <span className="uppercase tracking-[0.12em] text-[#8E9196]">
                {t.objectiveLabel}:{' '}
              </span>
              <span data-testid="hud-objective">{runSave.character.objective}</span>
            </p>
          </div>
        ) : (
          <div aria-hidden="true" />
        )}

        {/* Top-Right: Position + Quick Save + Menu */}
        <div
          className={`pointer-events-auto max-w-full flex-col items-end gap-2 ${
            inventoryOpen ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="flex flex-wrap items-center justify-end gap-2 border border-white/14 bg-[#090A0C]/88 px-3 py-2 text-xs">
            <span
              data-testid="hud-coordinates"
              className="font-mono-tabular text-[11px] text-[#B6B2A8]"
            >
              {Math.round(worldPosition.x)}, {Math.round(worldPosition.y)}
            </span>

            <span className="h-3 w-px bg-white/15" aria-hidden="true" />

            <button
              type="button"
              data-testid="hud-quick-save"
              onClick={() => bus.emit('save:requested', { slotIndex: quickTargetSlot })}
              className="border border-white/18 bg-white/[0.05] px-2.5 py-1 text-[11px] uppercase tracking-[0.14em] text-[#ECE8DF] transition-colors duration-150 hover:bg-white/[0.12] cursor-pointer whitespace-nowrap"
            >
              {t.quickSave}
            </button>

            <button
              type="button"
              data-testid="hud-inventory-toggle"
              aria-expanded={inventoryOpen}
              onClick={() => setInventoryOpen((open) => !open)}
              className="border border-white/18 bg-white/[0.05] px-2.5 py-1 text-[11px] uppercase tracking-[0.14em] text-[#ECE8DF] transition-colors duration-150 hover:bg-white/[0.12] cursor-pointer whitespace-nowrap"
            >
              {t.inventory.openButton}
            </button>

            <button
              type="button"
              data-testid="hud-menu-toggle"
              onClick={onTogglePause}
              className="border border-white/18 bg-white/[0.05] px-2.5 py-1 text-[11px] uppercase tracking-[0.14em] text-[#ECE8DF] transition-colors duration-150 hover:bg-white/[0.12] cursor-pointer whitespace-nowrap"
            >
              {t.menuButton}
            </button>
          </div>

          {!inventoryOpen && (
            <div
              role="group"
              aria-label={t.seasons.label}
              className="flex flex-wrap items-center justify-end gap-1 border border-white/14 bg-[#090A0C]/88 px-2 py-1.5 text-[10px]"
            >
              <span className="px-1.5 uppercase tracking-[0.14em] text-[#8E9196]">
                {t.seasons.label}
              </span>
              {(
                [
                  ['spring', t.seasons.spring],
                  ['summer', t.seasons.summer],
                  ['autumn', t.seasons.autumn],
                  ['winter', t.seasons.winter],
                  ['winter_snow', t.seasons.winter_snow],
                ] as const
              ).map(([seasonId, label]) => {
                const isSelected = activeSeason === seasonId;
                return (
                  <button
                    key={seasonId}
                    type="button"
                    data-testid={`hud-season-${seasonId}`}
                    aria-pressed={isSelected}
                    onClick={() =>
                      bus.emit('world:seasonChangeRequested', { season: seasonId })
                    }
                    className={`border px-2 py-0.5 uppercase tracking-[0.12em] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'border-white/45 bg-white/[0.14] text-[#F1EDE4]'
                        : 'border-white/12 bg-transparent text-[#8E9196] hover:border-white/28 hover:text-[#D6D2C9]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {savedFeedbackSlot !== null && (
            <div
              role="status"
              data-testid="hud-save-toast"
              className="border border-white/20 bg-[#090A0C]/92 px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] text-[#E6E2D8]"
            >
              {t.savedFlash} 0{savedFeedbackSlot}
            </div>
          )}
        </div>
      </div>

      {/* Contextual Object Interaction Panel */}
      {!paused && !inventoryOpen && (
        <InteractionPanel
          texts={texts}
          locale={locale}
          snapshot={interactionSnapshot}
          feedbackTransfer={interactionFeedback}
          pixelsPerMeter={registry.movement.scale.pixelsPerMeter}
          bus={bus}
        />
      )}

      {/* Character inventory, separate from container contents on the left */}
      {!paused && !inventoryOpen && (
        <InventoryPanel
          texts={texts}
          locale={locale}
          snapshot={inventorySnapshot}
          refusal={inventoryRefusal}
        />
      )}

      {!paused && inventoryOpen && (
        <InventoryWorkspace
          texts={texts}
          locale={locale}
          registry={registry}
          inventory={inventorySnapshot}
          interaction={interactionSnapshot}
          inventoryLayout={inventoryLayout}
          bus={bus}
          onClose={() => setInventoryOpen(false)}
        />
      )}

      {/* Centered bottom-bar in-hand item indicator */}
      {!paused && !inventoryOpen && (
        <button
          type="button"
          data-testid="hud-hand-indicator"
          aria-label={`${t.inventory.inHandTitle}: ${
            inventorySnapshot.inHand
              ? getLocalizedText(inventorySnapshot.inHand.name, locale)
              : t.inventory.inHandEmpty
          }`}
          onClick={() => setInventoryOpen(true)}
          className={`pointer-events-auto fixed left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 border border-white/14 bg-[#090A0C]/88 px-3 py-1.5 text-[11px] transition-colors duration-150 hover:border-white/30 cursor-pointer ${
            showStaminaBar ? 'bottom-20 sm:bottom-14' : 'bottom-14 sm:bottom-5'
          }`}
        >
          {inventorySnapshot.inHand ? (
            <ItemGlyph
              itemId={inventorySnapshot.inHand.itemId}
              category={inventorySnapshot.inHand.category}
              className="h-3.5 w-3.5 shrink-0 text-[#E6E2D8]"
            />
          ) : (
            <Hand className="h-3.5 w-3.5 shrink-0 text-[#6F7378]" aria-hidden="true" />
          )}
          <span className="text-[9px] uppercase tracking-[0.14em] text-[#8E9196]">
            {t.inventory.inHandTitle}
          </span>
          <span className="h-3 w-px bg-white/12" aria-hidden="true" />
          <span
            className={`max-w-[160px] truncate ${
              inventorySnapshot.inHand ? 'text-[#F1EDE4]' : 'text-[#7D8085]'
            }`}
          >
            {inventorySnapshot.inHand
              ? getLocalizedText(inventorySnapshot.inHand.name, locale)
              : t.inventory.inHandEmpty}
          </span>
          {inventorySnapshot.inHand && inventorySnapshot.inHand.quantity > 1 && (
            <span className="font-mono-tabular text-[10px] text-[#C8BFA8]">
              ×{inventorySnapshot.inHand.quantity}
            </span>
          )}
        </button>
      )}

      {/* Bottom-Left Controls Hint */}
      {showControlHints && !paused && !inventoryOpen && (
        <div className="flex justify-start">
          <span className="border border-white/10 bg-[#090A0C]/80 px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] text-[#8E9196]">
            {t.controlsHint}
          </span>
        </div>
      )}

      {/* Minimalist stamina indicator: icon + segmented threshold bar without visible text */}
      {showStaminaBar && (
        <div
          data-testid="hud-stamina"
          data-exhausted={worldPosition.exhausted ? 'true' : 'false'}
          role="progressbar"
          aria-label={worldPosition.exhausted ? t.exhaustedLabel : t.staminaLabel}
          aria-valuemin={0}
          aria-valuemax={Math.round(maxStamina)}
          aria-valuenow={Math.round(worldPosition.stamina)}
          className="pointer-events-none fixed bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 border border-white/14 bg-[#090A0C]/88 px-2.5 py-1.5"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 transition-colors duration-150 ${
              worldPosition.exhausted
                ? 'text-[#C85A46]'
                : isRunning
                  ? 'text-[#D6B36A]'
                  : 'text-[#8FB88A]'
            }`}
          >
            {worldPosition.exhausted ? (
              <>
                <path
                  d="M13.5 3L6 13.5H11.5L10.5 21L18 10.5H12.5L13.5 3Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
                <path
                  d="M4.5 19.5L19.5 4.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <path
                d="M13.5 3L6 13.5H11.5L10.5 21L18 10.5H12.5L13.5 3Z"
                fill="currentColor"
                stroke="#090A0C"
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
            )}
          </svg>

          <div className="relative h-[5px] w-[168px] overflow-hidden bg-white/10">
            <div
              className="absolute inset-y-0 left-0 bg-white/25 transition-[width] duration-500"
              style={{ width: `${staminaRatio * 100}%` }}
            />
            <div
              className={`relative h-full transition-[width] duration-150 ${
                worldPosition.exhausted
                  ? 'bg-[#C85A46]'
                  : isRunning
                    ? 'bg-[#D6B36A]'
                    : 'bg-[#8FB88A]'
              }`}
              style={{ width: `${staminaRatio * 100}%` }}
            />
            {exhaustedThresholdPercent > 0 && exhaustedThresholdPercent < 100 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 w-px bg-white/45"
                style={{ left: `${exhaustedThresholdPercent}%` }}
              />
            )}
          </div>
        </div>
      )}

      {/* F3 Debug Panel (Tabbed) */}
      {debugVisible && worldStats && !paused && (
        <div
          data-testid="hud-perf"
          className="pointer-events-auto fixed bottom-4 right-4 z-20 w-[320px] border border-white/12 bg-[#090A0C]/92 px-3 py-2 font-mono-tabular text-[10px] leading-relaxed text-[#8E9196]"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="uppercase tracking-[0.18em] text-[#B6B2A8]">
              f3 · debug
            </span>
            <span
              className={
                worldStats.fps >= 55
                  ? 'text-[#8FB88A]'
                  : worldStats.fps >= 35
                    ? 'text-[#D6B36A]'
                    : 'text-[#D27B6B]'
              }
            >
              {worldStats.fps.toFixed(1)} fps · {worldStats.frameMs.toFixed(1)} ms
            </span>
          </div>

          {worldStats.mapId && (
            <div className="mt-1 border-t border-white/10 pt-1 text-[#9FB08E]">
              <div>
                mapa {worldStats.mapId} · zona{' '}
                {worldStats.insideZone ? '1' : 'fora'}
              </div>
              <div>
                bloco {worldStats.mapBlockX},{worldStats.mapBlockY} ·{' '}
                {(worldStats.mapMetersX ?? 0).toFixed(1)} m,{' '}
                {(worldStats.mapMetersY ?? 0).toFixed(1)} m
              </div>
              <div>
                terreno {worldStats.terrainId}{' '}
                {worldStats.terrainName
                  ? getLocalizedText(worldStats.terrainName, locale)
                  : ''}
              </div>
              <div>densidade {worldStats.densityRaw}</div>
            </div>
          )}

          <div
            role="tablist"
            aria-label="F3 Debug"
            className="mt-2 grid grid-cols-3 gap-1 border-b border-white/10 pb-2"
          >
            {(
              [
                ['physique', t.debugTabs.physique],
                ['world', t.debugTabs.world],
                ['metrics', t.debugTabs.metrics],
              ] as const
            ).map(([tabId, label]) => {
              const selected = activeDebugTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`hud-debug-tab-${tabId}`}
                  onClick={() => setActiveDebugTab(tabId)}
                  className={`border py-1 text-center text-[10px] uppercase tracking-[0.12em] cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'border-white/45 bg-white/[0.14] text-[#F1EDE4]'
                      : 'border-white/12 bg-transparent text-[#8E9196] hover:border-white/28 hover:text-[#D6D2C9]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {activeDebugTab === 'physique' && (
            <div role="tabpanel" data-testid="hud-debug-panel-physique" className="mt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="uppercase tracking-[0.12em]">
                  {t.movementLabel}
                </span>
                <span data-testid="hud-movement-mode" className="text-[#D6D2C9]">
                  {t.movementModes[activeMovementMode]}
                  {worldPosition.exhausted ? ` · ${t.exhaustedLabel}` : ''}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[#6F7378]">
                <span>{t.staminaLabel}</span>
                <span data-testid="hud-stamina-value" className="font-mono-tabular">
                  {worldPosition.stamina.toFixed(1)} / {maxStamina}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[#6F7378]">
                <span>{t.runSpeedLabel}</span>
                <span
                  data-testid="hud-run-speed"
                  className="font-mono-tabular text-[#D6D2C9]"
                >
                  {effectiveRunLoadedKmh.toFixed(1)} km/h · {effectiveRunLoadedPx.toFixed(1)} px/s
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[#6F7378]">
                <span>{t.staminaDrainLabel}</span>
                <span
                  data-testid="hud-stamina-drain-rate"
                  className="font-mono-tabular text-[#D6D2C9]"
                >
                  {effectiveRunDrainPerSecond.toFixed(2)}/s
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[#6F7378]">
                <span>{t.staminaRegenLabel}</span>
                <span
                  data-testid="hud-stamina-regen-rate"
                  className="font-mono-tabular text-[#8FB88A]"
                >
                  +{effectiveIdleRegenPerSecond.toFixed(2)} / +{effectiveWalkRegenPerSecond.toFixed(2)}/s
                </span>
              </div>

              <div className="mt-2 border-t border-white/10 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="uppercase tracking-[0.12em]">
                    {t.carryLoadLabel}
                  </span>
                  <span className="text-[#D6D2C9]">
                    {Math.round(worldPosition.carryLoadRatio * 100)}% · {carryDrainMultiplier.toFixed(2)}×
                  </span>
                </div>
                <input
                  data-testid="hud-carry-load-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={worldPosition.carryLoadRatio}
                  onChange={(event) =>
                    bus.emit('world:carryLoadChangeRequested', {
                      ratio: Number(event.target.value),
                    })
                  }
                  className="mt-1 w-full accent-[#C8BFA8]"
                />
              </div>

              <div className="mt-2 border-t border-white/10 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="uppercase tracking-[0.12em]">
                    {t.conditioningLabel}
                  </span>
                  <span
                    data-testid="hud-conditioning-active"
                    className="text-[#D6D2C9] whitespace-nowrap"
                  >
                    {t.conditioningLevelPrefix} {activeConditioning.level} ·{' '}
                    {getLocalizedText(activeConditioning.label, locale)} (
                    {activeConditioning.runSpeedMultiplier.toFixed(1)}×)
                  </span>
                </div>
                <div
                  role="group"
                  aria-label={t.conditioningLabel}
                  className="mt-1 grid grid-cols-5 gap-1"
                >
                  {registry.movement.conditioning.levels.map((lvl) => {
                    const selected = lvl.id === activeConditioning.id;
                    const lvlName = getLocalizedText(lvl.label, locale);
                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        data-testid={`hud-conditioning-${lvl.id}`}
                        aria-pressed={selected}
                        title={`${t.conditioningLevelPrefix} ${lvl.level} · ${lvlName} (${lvl.staminaCostPerSecond.toFixed(1)}/s · ${lvl.runSpeedMultiplier.toFixed(1)}× · recup ${lvl.staminaRegenMultiplier.toFixed(1)}×)`}
                        onClick={() =>
                          bus.emit('world:conditioningChangeRequested', {
                            level: lvl.id,
                          })
                        }
                        className={`border py-0.5 text-center text-[10px] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                          selected
                            ? 'border-white/45 bg-white/[0.14] text-[#F1EDE4]'
                            : 'border-white/12 bg-transparent text-[#8E9196] hover:border-white/28 hover:text-[#D6D2C9]'
                        }`}
                      >
                        {lvl.level}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-2 border-t border-white/10 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="uppercase tracking-[0.12em]">
                    {t.bodyWeightLabel}
                  </span>
                  <span
                    data-testid="hud-weight-active"
                    className="text-[#D6D2C9] whitespace-nowrap"
                  >
                    {t.conditioningLevelPrefix} {activeBodyWeight.level} ·{' '}
                    {getLocalizedText(activeBodyWeight.label, locale)}
                  </span>
                </div>
                <div
                  role="group"
                  aria-label={t.bodyWeightLabel}
                  className="mt-1 grid grid-cols-5 gap-1"
                >
                  {registry.movement.bodyWeight.levels.map((lvl) => {
                    const selected = lvl.id === activeBodyWeight.id;
                    const lvlName = getLocalizedText(lvl.label, locale);
                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        data-testid={`hud-weight-${lvl.id}`}
                        aria-pressed={selected}
                        title={`${t.conditioningLevelPrefix} ${lvl.level} · ${lvlName} (${lvl.runBaseSpeedKmh.toFixed(1)} km/h · ${lvl.staminaDrainMultiplier.toFixed(1)}× · recup ${lvl.staminaRegenMultiplier.toFixed(1)}×)`}
                        onClick={() =>
                          bus.emit('world:bodyWeightChangeRequested', {
                            level: lvl.id,
                          })
                        }
                        className={`border py-0.5 text-center text-[10px] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                          selected
                            ? 'border-white/45 bg-white/[0.14] text-[#F1EDE4]'
                            : 'border-white/12 bg-transparent text-[#8E9196] hover:border-white/28 hover:text-[#D6D2C9]'
                        }`}
                      >
                        {lvl.level}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-[#6F7378]">
                  <span>{t.weightBaseSpeedLabel}</span>
                  <span
                    data-testid="hud-weight-stats"
                    className="font-mono-tabular text-[#D6D2C9]"
                  >
                    {activeBodyWeight.runBaseSpeedKmh.toFixed(1)} km/h ·{' '}
                    {activeBodyWeight.staminaDrainMultiplier.toFixed(2)}×
                  </span>
                </div>
              </div>
            </div>
          )}

          {activeDebugTab === 'world' && (
            <div role="tabpanel" data-testid="hud-debug-panel-world" className="mt-2">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="uppercase tracking-[0.12em]">
                    {t.densityLabel ?? 'árvores (interior)'}
                  </span>
                  <span className="text-[#D6D2C9]">
                    {worldStats.densityMultiplier.toFixed(1)}×
                  </span>
                </div>
                <input
                  data-testid="hud-density-slider"
                  type="range"
                  min={registry.terrainDensity.multiplier.min}
                  max={registry.terrainDensity.multiplier.max}
                  step={registry.terrainDensity.multiplier.step}
                  value={worldStats.densityMultiplier}
                  onChange={(event) =>
                    bus.emit('world:densityChangeRequested', {
                      multiplier: Number(event.target.value),
                    })
                  }
                  className="mt-1 w-full accent-[#8FB88A]"
                />
              </div>

              <button
                type="button"
                data-testid="hud-path-map-toggle"
                aria-pressed={worldStats.pathMapVisible}
                onClick={() =>
                  bus.emit('world:pathMapToggleRequested', {
                    visible: !worldStats.pathMapVisible,
                  })
                }
                className={`mt-2 w-full border px-2 py-1 text-[10px] uppercase tracking-[0.12em] transition-colors duration-150 cursor-pointer ${
                  worldStats.pathMapVisible
                    ? 'border-white/40 bg-white/[0.12] text-[#F1EDE4]'
                    : 'border-white/14 bg-transparent text-[#9A9E9F] hover:border-white/28'
                }`}
              >
                {t.pathMapLabel ?? 'mapa de caminhos'}
                {worldStats.pathMapVisible
                  ? ` · ${worldStats.reachablePercent.toFixed(1)}%`
                  : ''}
              </button>

              <div className="mt-2 border-t border-white/10 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="uppercase tracking-[0.12em]">
                    {t.layers.label}
                  </span>
                  {Object.values(worldStats.debugVisibility).some((v) => !v) && (
                    <button
                      type="button"
                      data-testid="hud-layer-all"
                      onClick={() =>
                        bus.emit('world:debugVisibilityChangeRequested', {
                          visibility: { ...DEFAULT_DEBUG_LAYER_VISIBILITY },
                        })
                      }
                      className="text-[9px] uppercase tracking-[0.12em] text-[#C8BFA8] hover:text-[#F1EDE4] cursor-pointer"
                    >
                      {t.layers.showAll}
                    </button>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {(
                    [
                      ['trees', t.layers.trees],
                      ['bushes', t.layers.bushes],
                      ['rocks', t.layers.rocks],
                      ['grass', t.layers.grass],
                      ['logs', t.layers.logs],
                    ] as ReadonlyArray<readonly [keyof DebugLayerVisibility, string]>
                  ).map(([layerKey, label]) => {
                    const active = worldStats.debugVisibility[layerKey];
                    return (
                      <button
                        key={layerKey}
                        type="button"
                        data-testid={`hud-layer-${layerKey}`}
                        aria-pressed={active}
                        onClick={() =>
                          bus.emit('world:debugVisibilityChangeRequested', {
                            visibility: { [layerKey]: !active },
                          })
                        }
                        className={`border px-1.5 py-0.5 text-[9px] uppercase tracking-[0.1em] transition-colors duration-150 cursor-pointer ${
                          active
                            ? 'border-white/35 bg-white/[0.1] text-[#E6E2D8]'
                            : 'border-white/10 bg-transparent text-[#5F646A] line-through hover:border-white/22 hover:text-[#9A9E9F]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeDebugTab === 'metrics' && (
            <div role="tabpanel" data-testid="hud-debug-panel-metrics" className="mt-2 space-y-0.5">
              <div>
                tiles {worldStats.chunksLoaded}/{worldStats.totalChunks} · draw{' '}
                {worldStats.drawCalls} · obj {worldStats.visibleObjects}
              </div>
              <div>
                árv {worldStats.visibleTrees} · arb {worldStats.visibleBushes} · props{' '}
                {worldStats.visibleProps}
              </div>
              <div>
                sprites {worldStats.treeSprites + worldStats.propSprites} · lod{' '}
                {worldStats.lodTrees} · bakes {worldStats.bakeQueue} ({worldStats.lastBakeMs}ms)
              </div>
              <div className="text-[#6F7378]">
                {worldStats.season} · gen {worldStats.generatedChunks}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pause / Field Log / Save & Preset Flags Overlay */}
      {paused && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/70 px-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.pauseHeading}
            data-testid="world-pause-modal"
            className="w-full max-w-lg border border-white/16 bg-[#090A0C]/96 p-6 sm:p-7"
          >
            <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
              <h2 className="font-display text-lg font-semibold uppercase tracking-[0.18em] text-[#F1EDE4]">
                {t.pauseHeading}
              </h2>
              <button
                type="button"
                onClick={onTogglePause}
                className="border border-white/18 px-3.5 py-1.5 text-xs uppercase tracking-[0.14em] text-[#ECE8DF] hover:bg-white/[0.08] cursor-pointer"
              >
                {t.resumeButton}
              </button>
            </div>

            {/* Save Slots */}
            <div className="mt-5">
              <span className="block text-xs uppercase tracking-[0.16em] text-[#9A9E9F]">
                {t.saveToSlotLabel}
              </span>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {saveSlots.map((slot) => (
                  <button
                    key={slot.slotIndex}
                    type="button"
                    data-testid={`save-slot-btn-${slot.slotIndex}`}
                    onClick={() => bus.emit('save:requested', { slotIndex: slot.slotIndex })}
                    className={`border px-3 py-2.5 text-left text-xs transition-colors duration-150 cursor-pointer ${
                      activeSlotIndex === slot.slotIndex
                        ? 'border-white/40 bg-white/[0.1] text-[#F4F1EA]'
                        : 'border-white/14 bg-[#0D0E10] text-[#D6D2C9] hover:border-white/30'
                    }`}
                  >
                    <div className="font-mono-tabular text-[11px] uppercase tracking-[0.14em]">
                      Slot 0{slot.slotIndex}
                    </div>
                    <div className="mt-1 truncate text-[11px] text-[#8E9196]">
                      {slot.occupied ? slot.survivorName : t.slotEmptyTag}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Safe Preset Switcher (Alters Only Flags) */}
            <div className="mt-5 border-t border-white/10 pt-4">
              <span className="block text-xs uppercase tracking-[0.16em] text-[#9A9E9F]">
                {t.switchPresetTitle}
              </span>
              <p className="mt-1 text-[11px] leading-relaxed text-[#8E9196]">
                {t.switchPresetHint}
              </p>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {registry.presets.presets.map((p) => {
                  const active = runSave.character.presetId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      data-testid={`world-switch-preset-${p.id}`}
                      onClick={() => bus.emit('preset:switchRequested', { presetId: p.id })}
                      className={`border px-2.5 py-2 text-xs uppercase tracking-[0.12em] transition-colors duration-150 cursor-pointer ${
                        active
                          ? 'border-white/45 bg-white/[0.1] text-[#F4F1EA]'
                          : 'border-white/12 bg-[#0D0E10] text-[#9A9E9F] hover:border-white/28'
                      }`}
                    >
                      {getLocalizedText(p.label, locale)}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 border border-white/10 bg-[#0D0E10] p-3">
                <span className="block text-[10px] uppercase tracking-[0.16em] text-[#8E9196]">
                  {t.activeFlagsTitle}
                </span>
                <div
                  data-testid="world-active-flags"
                  className="mt-1.5 flex flex-wrap gap-1.5"
                >
                  {Object.entries(runSave.character.flags).map(([k, v]) => (
                    <span
                      key={k}
                      className="border border-white/10 bg-[#090A0C] px-2 py-0.5 font-mono-tabular text-[10px] text-[#A2A5AA]"
                    >
                      {k}: {String(v)}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
              <button
                type="button"
                data-testid="world-exit-menu"
                onClick={() => bus.emit('world:exitToMenu', {})}
                className="border border-white/16 px-4 py-2 text-xs uppercase tracking-[0.14em] text-[#A2A5AA] hover:border-[#C85A46]/60 hover:text-[#FCEEEC] cursor-pointer"
              >
                {t.returnToMenu}
              </button>

              <button
                type="button"
                onClick={onTogglePause}
                className="border border-white/30 bg-white/[0.08] px-5 py-2 text-xs font-medium uppercase tracking-[0.16em] text-[#F1EDE4] hover:bg-white/[0.14] cursor-pointer"
              >
                {t.resumeButton}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
