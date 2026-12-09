import * as Phaser from 'phaser';
import { ContentRegistry } from '../game/dataValidator';
import { GameEventBus } from '../game/events';
import { GameRunSave } from '../game/saves';
import { createWorldSystemsBridge, WorldSystemsHandle } from '../game/worldSim';
import { TestZoneScene } from './TestZoneScene';

export interface WorldControllerHandle {
  setInputEnabled: (enabled: boolean) => void;
  setInventoryOpen: (open: boolean) => void;
  getRunSave: () => GameRunSave;
  destroy: () => void;
}

export function mountPhaserWorld(
  container: HTMLElement,
  bus: GameEventBus,
  initialRunSave: GameRunSave,
  registry: ContentRegistry
): WorldControllerHandle {
  const bridge: WorldSystemsHandle = createWorldSystemsBridge(
    bus,
    initialRunSave,
    registry
  );
  const zone = bridge.getZone();
  const terrain = bridge.getTerrain();
  const initialSeason =
    initialRunSave.world.season ?? zone.defaultSeason;

  const scene = new TestZoneScene({
    bus,
    zone,
    profile: initialRunSave.character,
    appearanceCatalog: registry.appearance,
    initialPosition: {
      x: initialRunSave.world.x,
      y: initialRunSave.world.y,
      facingAngle: initialRunSave.world.facingAngle,
    },
    terrain,
    initialSeason,
    initialInteractiveObjects: bridge.getInteractionSystem().getVisualEntries(),
  });

  const width = Math.max(320, container.clientWidth || window.innerWidth);
  const height = Math.max(240, container.clientHeight || window.innerHeight);
  const rendererParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('renderer')
      : null;
  const rendererType =
    rendererParam === 'canvas' ? Phaser.CANVAS : Phaser.AUTO;

  const game = new Phaser.Game({
    type: rendererType,
    parent: container,
    width,
    height,
    backgroundColor: zone.palette.ground,
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    render: {
      antialias: true,
      pixelArt: false,
      maxTextures: 1,
    },
    scene: [scene],
  });

  return {
    setInputEnabled: (enabled: boolean) => {
      scene.setInputEnabled(enabled);
    },
    setInventoryOpen: (open: boolean) => {
      scene.setInventoryOpen(open);
    },
    getRunSave: () => bridge.getRunSave(),
    destroy: () => {
      bridge.dispose();
      game.destroy(true);
    },
  };
}
