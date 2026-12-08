import { useEffect, useMemo, useState } from 'react';
import { getLocalizedText } from '../../game/dataValidator';
import type { ContentRegistry } from '../../game/dataValidator';
import type { GameEventBus } from '../../game/events';
import type { InteractionHudSnapshot } from '../../game/interaction';
import type { InventoryHudSnapshot } from '../../game/inventory';
import {
  autoPlaceAll,
  createEmptyBoard,
  listValidOrigins,
  placeItem,
  reconcileBoard,
  rotateItem,
  type GridBoard,
} from '../../game/gridInventory';
import type { LocaleId, LocaleTexts } from '../../i18n/texts';
import { EquipmentPanel } from './EquipmentPanel';
import {
  INITIAL_EQUIPPED,
  INITIAL_EQUIPMENT_STASH,
  getDemoEquipment,
  type EquipmentSlotId,
} from './equipmentDemo';
import { GridBoardView, type GridBoardItem } from './GridBoardView';
import { ItemDetailCard, type DetailContent } from './ItemDetailCard';
import { ItemGlyph } from './itemVisuals';

interface InventoryWorkspaceProps {
  texts: LocaleTexts;
  locale: LocaleId;
  registry: ContentRegistry;
  inventory: InventoryHudSnapshot;
  interaction: InteractionHudSnapshot;
  bus: GameEventBus;
  onClose: () => void;
}

type Scope = 'pack' | 'loot';

function makeGridItems(
  records: readonly {
    instanceId: string;
    itemId: string;
    category: GridBoardItem['category'];
    name: GridBoardItem['name'];
    quantity: number;
  }[],
  registry: ContentRegistry
): GridBoardItem[] {
  return records.map((item) => {
    const definition = registry.interactions.items[item.itemId];
    return {
      uid: item.instanceId,
      itemId: item.itemId,
      category: item.category,
      name: item.name,
      quantity: item.quantity,
      width: Math.max(1, Math.floor(definition?.gridWidth ?? 1)),
      height: Math.max(1, Math.floor(definition?.gridHeight ?? 1)),
    };
  });
}

export function InventoryWorkspace({
  texts,
  locale,
  registry,
  inventory,
  interaction,
  bus,
  onClose,
}: InventoryWorkspaceProps) {
  const ti = texts.world.inventory;
  const target = interaction.target;
  const packItems = useMemo(
    () => makeGridItems(inventory.items, registry),
    [inventory.items, registry]
  );
  const lootItems = useMemo(
    () => makeGridItems(target?.contents ?? [], registry),
    [target?.contents, registry]
  );
  const [packBoard, setPackBoard] = useState<GridBoard>(() => autoPlaceAll([], 6, 5).board);
  const [lootBoard, setLootBoard] = useState<GridBoard>(() => autoPlaceAll([], 6, 5).board);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [selectedScope, setSelectedScope] = useState<Scope>('pack');
  const [equipped, setEquipped] = useState(INITIAL_EQUIPPED);
  const [stash, setStash] = useState<readonly string[]>(INITIAL_EQUIPMENT_STASH);
  const [selectedGearId, setSelectedGearId] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<EquipmentSlotId | null>(null);
  const [hoverSlot, setHoverSlot] = useState<EquipmentSlotId | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setPackBoard((previous) => reconcileBoard(previous, packItems, 6, 5).board);
  }, [packItems]);
  useEffect(() => {
    setLootBoard((previous) => reconcileBoard(previous, lootItems, 6, 5).board);
  }, [lootItems]);

  const selectedItems = selectedScope === 'pack' ? packItems : lootItems;
  const selectedItem = selectedItems.find((item) => item.uid === selectedUid) ?? null;
  const selectedGear = selectedGearId ? getDemoEquipment(selectedGearId) : undefined;
  const validOrigins = selectedItem
    ? listValidOrigins(
        selectedScope === 'pack' ? packBoard : lootBoard,
        selectedItems,
        selectedItem.uid,
        false
      )
    : null;

  const moveWithinBoard = (scope: Scope, uid: string, x: number, y: number) => {
    const items = scope === 'pack' ? packItems : lootItems;
    const setter = scope === 'pack' ? setPackBoard : setLootBoard;
    setter((board) => placeItem(board, items, uid, x, y, false) ?? board);
    setSelectedUid(uid);
    setSelectedScope(scope);
  };

  const transfer = (from: Scope, uid: string) => {
    if (!target || target.type !== 'container') {
      setMessage(ti.transferUnavailable);
      return;
    }
    if (from === 'loot') {
      if (!target.availableActions.includes('collect')) {
        setMessage(ti.transferUnavailable);
        return;
      }
      bus.emit('interaction:actionRequested', {
        objectId: target.id,
        action: 'collect',
        itemInstanceId: uid,
      });
    } else {
      bus.emit('interaction:depositRequested', {
        objectId: target.id,
        instanceId: uid,
        quantity: packItems.find((item) => item.uid === uid)?.quantity ?? 0,
      });
    }
    setSelectedUid(null);
  };

  const handleCell = (scope: Scope, x: number, y: number) => {
    if (!selectedUid) return;
    if (selectedScope === scope) {
      moveWithinBoard(scope, selectedUid, x, y);
    } else {
      if (!selectedItem) return;
      const destinationBoard = scope === 'pack' ? packBoard : lootBoard;
      const destinationItems = scope === 'pack'
        ? [...packItems, selectedItem]
        : [...lootItems, selectedItem];
      const preview = placeItem(
        destinationBoard,
        destinationItems,
        selectedUid,
        x,
        y,
        false
      );
      if (!preview) {
        setMessage(ti.placementInvalid);
        return;
      }
      transfer(selectedScope, selectedUid);
    }
  };

  const rotateSelected = () => {
    if (!selectedUid || selectedScope !== 'pack') return;
    setPackBoard((board) => rotateItem(board, packItems, selectedUid) ?? board);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'r') {
        event.preventDefault();
        rotateSelected();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (selectedUid || selectedGearId) {
          setSelectedUid(null);
          setSelectedGearId(null);
          setSelectedSlot(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, rotateSelected, selectedUid, selectedGearId]);

  const detail: DetailContent | null = selectedItem
    ? {
        kind: 'item',
        title: getLocalizedText(selectedItem.name, locale),
        description: getLocalizedText(
          (selectedScope === 'pack'
            ? inventory.items.find((item) => item.instanceId === selectedUid)
            : target?.contents.find((item) => item.instanceId === selectedUid)
          )?.description ?? { 'pt-BR': '', en: '' },
          locale
        ),
        dimensions: { width: selectedItem.width, height: selectedItem.height },
        weightKg:
          selectedScope === 'pack'
            ? inventory.items.find((item) => item.instanceId === selectedUid)?.unitWeightKg
            : target?.contents.find((item) => item.instanceId === selectedUid)?.unitWeightKg,
        quantity: selectedItem.quantity,
        icon: <ItemGlyph itemId={selectedItem.itemId} category={selectedItem.category} className="h-5 w-5" />,
        actions: selectedScope === 'pack'
          ? [{ label: ti.store, onClick: () => transfer('pack', selectedItem.uid) }]
          : [{ label: ti.collect, onClick: () => transfer('loot', selectedItem.uid), primary: true }],
      }
    : selectedGear
      ? {
          kind: 'equipment',
          title: getLocalizedText(selectedGear.name, locale),
          description: getLocalizedText(selectedGear.description, locale),
          dimensions: { width: selectedGear.width, height: selectedGear.height },
          weightKg: selectedGear.weightKg,
          icon: <span className="text-[10px]">{ti.equipmentSlots[selectedGear.slot]}</span>,
          actions: [{
            label: stash.includes(selectedGear.id) ? ti.equip : ti.unequip,
            onClick: () => {
              if (stash.includes(selectedGear.id)) {
                if (equipped[selectedGear.slot]) {
                  setMessage(ti.incompatibleSlot);
                  return;
                }
                setEquipped((current) => ({ ...current, [selectedGear.slot]: selectedGear.id }));
                setStash((current) => current.filter((id) => id !== selectedGear.id));
              } else {
                setEquipped((current) => {
                  const next = { ...current };
                  delete next[selectedGear.slot];
                  return next;
                });
                setStash((current) => [...current, selectedGear.id]);
              }
            },
            primary: true,
          }],
        }
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ti.title}
      data-testid="inventory-workspace"
      className="pointer-events-auto fixed inset-3 z-40 flex max-h-[calc(100vh-1.5rem)] flex-col overflow-hidden border border-white/16 bg-[#08090B]/[0.97] text-[#E6E2D8] shadow-2xl sm:inset-6"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/12 px-3 py-2 sm:px-4">
        <div className="min-w-0">
          <h2 className="font-display text-xs font-semibold uppercase tracking-[0.16em] text-[#F1EDE4]">{ti.title}</h2>
          <p className="text-[9px] uppercase tracking-[0.12em] text-[#777C80]">{ti.keyboardHint}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={ti.closeAria} className="border border-white/16 px-3 py-1.5 text-[10px] uppercase tracking-[0.12em] hover:bg-white/[0.08]">{ti.closeButton}</button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto p-2 lg:grid-cols-[minmax(0,1fr)_minmax(220px,0.8fr)_minmax(0,1fr)] lg:overflow-hidden">
        <section className="flex min-h-[210px] min-w-0 flex-col border border-white/12 bg-[#0B0C0E] p-2">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-[10px] uppercase tracking-[0.14em] text-[#C8BFA8]">{target ? getLocalizedText(target.label, locale) : ti.containerTitle}</h3>
            <span className="font-mono-tabular text-[9px] text-[#85898D]">{lootItems.length}</span>
          </div>
          {target?.type === 'container' && target.requiresOpenToSearch && !target.open ? (
            <p className="py-3 text-[10px] text-[#85898D]">{ti.containerClosed}</p>
          ) : !target ? (
            <p className="py-3 text-[10px] text-[#85898D]">{ti.containerHint}</p>
          ) : lootItems.length === 0 ? (
            <p className="py-3 text-[10px] text-[#85898D]">{ti.containerEmpty}</p>
          ) : (
            <GridBoardView board={lootBoard} items={lootItems} locale={locale} selectionUid={selectedScope === 'loot' ? selectedUid : null} ariaLabel={ti.containerTitle} className="w-full max-w-[360px] self-center" onItemClick={(uid) => { setSelectedUid(uid); setSelectedScope('loot'); }} onItemDragStart={(uid) => { setSelectedUid(uid); setSelectedScope('loot'); }} onItemDragEnd={() => {}} onCellClick={(x,y) => handleCell('loot',x,y)} onCellDragOver={() => {}} onCellDrop={(x,y) => handleCell('loot',x,y)} onDragLeave={() => {}} />
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-2">
          <EquipmentPanel texts={texts} locale={locale} equipped={equipped} stash={stash} selectedGearId={selectedGearId} selectedSlot={selectedSlot} hoverSlot={hoverSlot} onSlotClick={(slot) => {
            setSelectedSlot(slot);
            const gearId = equipped[slot];
            if (gearId) setSelectedGearId(gearId);
            else if (selectedGearId) {
              const gear = getDemoEquipment(selectedGearId);
              if (gear?.slot === slot) {
                setEquipped((current) => ({ ...current, [slot]: selectedGearId }));
                setStash((current) => current.filter((id) => id !== selectedGearId));
                setSelectedGearId(null);
              } else setMessage(ti.incompatibleSlot);
            }
          }} onStashClick={(gearId) => { setSelectedGearId(gearId); setSelectedUid(null); }} onGearDragStart={setSelectedGearId} onGearDragEnd={() => {}} onSlotDragOver={setHoverSlot} onSlotDrop={(slot) => {
            const gear = selectedGearId ? getDemoEquipment(selectedGearId) : undefined;
            if (!gear) return;
            if (gear.slot !== slot) { setMessage(ti.incompatibleSlot); return; }
            setEquipped((current) => ({ ...current, [slot]: gear.id }));
            setStash((current) => current.filter((id) => id !== gear.id));
          }} onStashDrop={() => {
            if (!selectedSlot) return;
            const gearId = equipped[selectedSlot];
            if (gearId) {
              setEquipped((current) => { const next = { ...current }; delete next[selectedSlot]; return next; });
              setStash((current) => [...current, gearId]);
            }
          }} />
          <div className="border border-white/12 bg-[#0B0C0E] p-2">
            <div className="flex items-center justify-between text-[9px] uppercase tracking-[0.12em] text-[#85898D]"><span>{ti.title}</span><span>{inventory.usedSlots}/{inventory.maxSlots} · {inventory.currentWeightKg.toFixed(2)}/{inventory.maxWeightKg.toFixed(1)} kg</span></div>
            <div className="mt-1.5 h-1 bg-white/10"><div className="h-full bg-[#8FB88A]" style={{ width: `${Math.min(100, inventory.currentWeightKg / Math.max(0.01, inventory.maxWeightKg) * 100)}%` }} /></div>
          </div>
        </div>

        <section className="flex min-h-[210px] min-w-0 flex-col border border-white/12 bg-[#0B0C0E] p-2">
          <div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-[10px] uppercase tracking-[0.14em] text-[#C8BFA8]">{ti.title}</h3><span className="font-mono-tabular text-[9px] text-[#85898D]">{inventory.usedSlots}/{inventory.maxSlots}</span></div>
          <GridBoardView board={packBoard} items={packItems} locale={locale} selectionUid={selectedScope === 'pack' ? selectedUid : null} ariaLabel={ti.title} className="w-full max-w-[360px] self-center" onItemClick={(uid) => { setSelectedUid(uid); setSelectedScope('pack'); }} onItemDragStart={(uid) => { setSelectedUid(uid); setSelectedScope('pack'); }} onItemDragEnd={() => {}} onCellClick={(x,y) => handleCell('pack',x,y)} onCellDragOver={() => {}} onCellDrop={(x,y) => handleCell('pack',x,y)} onDragLeave={() => {}} />
          <div className="mt-2 flex items-center justify-between gap-2 text-[9px] text-[#85898D]"><span>{ti.gridHint}</span><button type="button" onClick={rotateSelected} disabled={!selectedUid || selectedScope !== 'pack'} className="border border-white/14 px-2 py-1 uppercase tracking-[0.1em] disabled:opacity-35">{ti.rotate}</button></div>
        </section>
      </div>

      {message && <p role="status" className="border-t border-white/10 px-3 py-1.5 text-[10px] text-[#D6B36A]">{message}</p>}
      <ItemDetailCard emptyHint={ti.containerHint} keyboardHint={ti.keyboardHint} detail={detail} labels={{ dimensions: ti.dimensionsLabel, quantity: ti.quantityLabel, weight: ti.weightLabel, total: ti.totalWeightLabel }} />
    </div>
  );
}
