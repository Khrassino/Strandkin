import { ContentRegistry, TreeSeasonId, getLocalizedText } from '../game/dataValidator';
import {
  DEFAULT_DEBUG_LAYER_VISIBILITY,
  DebugLayerVisibility,
  GameEventBus,
  WorldStateUpdatedEvent,
  WorldStatsUpdatedEvent,
} from '../game/events';
import { GameRunSave, SaveSlotRecord } from '../game/saves';
import { LocaleId, LocaleTexts } from '../i18n/texts';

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
  debugVisible: boolean;
  bus: GameEventBus;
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
  debugVisible,
  bus,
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
  const isRunning =
    worldPosition.movementMode === 'lightRun' ||
    worldPosition.movementMode === 'intenseRun';
  const showStaminaBar =
    !paused &&
    (isRunning ||
      worldPosition.exhausted ||
      worldPosition.stamina < maxStamina - 0.01);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Corners Only — keeps >= 85% of viewport completely unobstructed */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Survivor, Background, Objective, Zone */}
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

        {/* Top-Right: Position + Quick Save + Menu */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-2 border border-white/14 bg-[#090A0C]/88 px-3.5 py-2 text-xs">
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
              data-testid="hud-menu-toggle"
              onClick={onTogglePause}
              className="border border-white/18 bg-white/[0.05] px-2.5 py-1 text-[11px] uppercase tracking-[0.14em] text-[#ECE8DF] transition-colors duration-150 hover:bg-white/[0.12] cursor-pointer whitespace-nowrap"
            >
              {t.menuButton}
            </button>
          </div>

          <div
            role="group"
            aria-label={t.seasons.label}
            className="flex items-center gap-1 border border-white/14 bg-[#090A0C]/88 px-2 py-1.5 text-[10px]"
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

      {/* Bottom-Left Controls Hint */}
      {showControlHints && !paused && (
        <div className="flex justify-start">
          <span className="border border-white/10 bg-[#090A0C]/80 px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] text-[#8E9196]">
            {t.controlsHint}
          </span>
        </div>
      )}

      {/* Subtle stamina bar: only appears while running, exhausted or below max. */}
      {showStaminaBar && (
        <div
          data-testid="hud-stamina"
          className="pointer-events-none fixed bottom-6 left-1/2 z-20 w-[220px] -translate-x-1/2"
        >
          <div className="flex items-center justify-between text-[9px] uppercase tracking-[0.18em] text-[#8E9196]">
            <span>
              {worldPosition.exhausted ? t.exhaustedLabel : t.staminaLabel}
            </span>
            <span className="font-mono-tabular">
              {Math.round(worldPosition.stamina)}/{Math.round(maxStamina)}
            </span>
          </div>
          <div className="mt-1 h-[3px] w-full bg-white/10">
            <div
              className={`h-full transition-[width] duration-150 ${
                worldPosition.exhausted
                  ? 'bg-[#C85A46]'
                  : isRunning
                    ? 'bg-[#D6B36A]'
                    : 'bg-[#8FB88A]'
              }`}
              style={{ width: `${staminaRatio * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* F3 Debug Panel */}
      {debugVisible && worldStats && !paused && (
        <div
          data-testid="hud-perf"
          className="pointer-events-auto fixed bottom-4 right-4 z-20 w-[270px] border border-white/12 bg-[#090A0C]/92 px-3 py-2 font-mono-tabular text-[10px] leading-relaxed text-[#8E9196]"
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
          <div>
            tiles {worldStats.chunksLoaded}/{worldStats.totalChunks} · draw{' '}
            {worldStats.drawCalls} · obj {worldStats.visibleObjects}
          </div>
          <div>
            árv {worldStats.visibleTrees} · arb {worldStats.visibleBushes} · props{' '}
            {worldStats.visibleProps}
          </div>
          <div>
            sprites {worldStats.treeSprites + worldStats.propSprites} · bakes{' '}
            {worldStats.bakeQueue} · {worldStats.lastBakeMs}ms
          </div>
          <div className="text-[#6F7378]">
            {worldStats.season} · gen {worldStats.generatedChunks}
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

          <div className="mt-2 border-t border-white/10 pt-2">
            <div className="flex items-center justify-between gap-2">
              <span className="uppercase tracking-[0.12em]">
                {t.movementLabel}
              </span>
              <span data-testid="hud-movement-mode" className="text-[#D6D2C9]">
                {t.movementModes[worldPosition.movementMode]}
                {worldPosition.exhausted ? ` · ${t.exhaustedLabel}` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[#6F7378]">
              <span>{t.staminaLabel}</span>
              <span data-testid="hud-stamina-value" className="font-mono-tabular">
                {worldPosition.stamina.toFixed(1)} / {maxStamina}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="uppercase tracking-[0.12em]">
                {t.carryLoadLabel}
              </span>
              <span className="text-[#D6D2C9]">
                {Math.round(worldPosition.carryLoadRatio * 100)}%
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
                {t.densityLabel ?? 'densidade'}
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
