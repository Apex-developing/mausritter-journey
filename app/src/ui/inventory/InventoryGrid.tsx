import { useMemo, useRef, useState } from 'react';
import { assetUrl, itemAssetKey } from '../../assets/manifest';
import { AnimatePresence, motion } from 'motion/react';
import { placeable } from '../../core/character';
import { cellKey, checkPlace, coveredCells, occupancy, type Cell } from '../../core/inventory';
import type { ItemInstance, Mouse } from '../../core/model';
import { addItem, gridOf, isEncumbered, markItem, moveItem, removeItem, unmarkItem } from '../../core/mouseOps';
import { depositItem, gritFor, putInGrit } from '../../core/advance';
import { ITEMS, getItem, type ItemCategory } from '../../data/items';
import { itemName, itemText } from '../../data/text';
import { haptic } from '../../platform';
import { useMice } from '../../state/mice';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { useToast } from '../Toast';
import { useGesture, type DragPoint } from '../gesture';
import s from './Inventory.module.css';

const GAP = 6;

const PICKER_TABS: { id: string; label: string; cats: ItemCategory[] }[] = [
  { id: 'weapons', label: 'Зброя', cats: ['weapon', 'ammo'] },
  { id: 'armour', label: 'Обладунки', cats: ['armour'] },
  { id: 'supplies', label: 'Світло і їжа', cats: ['light', 'food'] },
  { id: 'gear', label: 'Спорядження', cats: ['gear', 'treasure'] },
  { id: 'spells', label: 'Руни', cats: ['spell'] },
  { id: 'conditions', label: 'Стани', cats: ['condition'] },
];

interface DragState {
  uid: string;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  w: number;
  h: number;
  target: Cell | null;
  valid: boolean;
}

/** Інвентар мишеняти (SPEC 6.2): сітка з картками, жести, меню, вибір предмета. */
export function InventoryGrid({ mouse, onCast }: { mouse: Mouse; onCast?: (uid: string) => void }) {
  const mutate = useMice((st) => st.mutate);
  const grid = gridOf(mouse);
  const gridRef = useRef<HTMLDivElement>(null);
  const toast = useToast();

  const [drag, setDrag] = useState<DragState | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [pickerAt, setPickerAt] = useState<Cell | null>(null);
  const [movingUid, setMovingUid] = useState<string | null>(null);

  const items = mouse.items;
  const taken = useMemo(() => occupancy(items.map(placeable)), [items]);
  const loose = items.filter((i) => i.cell === null && !mouse.grit.includes(i.uid));

  const cellSize = () => {
    const r = gridRef.current!.getBoundingClientRect();
    return {
      r,
      cw: (r.width - GAP * (grid.cols - 1)) / grid.cols,
      ch: (r.height - GAP * (grid.rows - 1)) / grid.rows,
    };
  };

  /** Клітинка під лівим верхнім кутом картки, що тягнеться. */
  const cellUnder = (p: DragPoint): Cell | null => {
    if (!gridRef.current) return null;
    const { r, cw, ch } = cellSize();
    const col = Math.floor((p.x - p.offsetX - r.left + cw / 2) / (cw + GAP));
    const row = Math.floor((p.y - p.offsetY - r.top + ch / 2) / (ch + GAP));
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return null;
    return { col, row };
  };

  const updateDrag = (it: ItemInstance, p: DragPoint) => {
    const target = cellUnder(p);
    const valid = target !== null && checkPlace(grid, items.map(placeable), placeable(it), target) === null;
    setDrag((d) => {
      if (d && valid && (d.target?.col !== target?.col || d.target?.row !== target?.row)) haptic('tap');
      let size = d ? { w: d.w, h: d.h } : { w: 90, h: 90 };
      if (!d && gridRef.current) {
        const { cw, ch } = cellSize();
        const sh = getItem(it.defId).shape;
        size = { w: cw * sh.w + GAP * (sh.w - 1), h: ch * sh.h + GAP * (sh.h - 1) };
      }
      return { uid: it.uid, x: p.x, y: p.y, offsetX: p.offsetX, offsetY: p.offsetY, ...size, target, valid };
    });
  };

  const tryMove = (uid: string, to: Cell) => {
    const ok = mutate(mouse.id, (m) => moveItem(m, uid, to));
    if (ok) haptic('drop');
    else {
      haptic('error');
      toast.show('Сюди не влазить');
    }
  };

  const onEmptyCellTap = (cell: Cell) => {
    if (movingUid) {
      tryMove(movingUid, cell);
      setMovingUid(null);
      return;
    }
    setPickerAt(cell);
  };

  const mark = (it: ItemInstance) => {
    let outcome: ReturnType<typeof markItem> = null;
    mutate(mouse.id, (m) => {
      outcome = markItem(m, it.uid);
      return outcome?.mouse ?? null;
    });
    const res = (outcome as ReturnType<typeof markItem>)?.result;
    if (!res) return;
    if (res.destroyed) {
      haptic('warning');
      toast.show(`${itemName(it)}: витрачено`);
      setMenuFor(null);
    } else if (res.depleted) {
      haptic('warning');
      toast.show(getItem(it.defId).category === 'spell' ? 'Руна вичерпана — чекає перезарядки' : `${itemName(it)}: вичерпано`);
    } else haptic('tap');
  };

  const menuItem = items.find((i) => i.uid === menuFor);
  const menuDef = menuItem && getItem(menuItem.defId);
  const menuText = menuItem && itemText(menuItem.defId);

  const highlight = new Map<string, 'ok' | 'bad'>();
  const dragItem = drag && items.find((i) => i.uid === drag.uid);
  if (drag?.target && dragItem) {
    for (const c of coveredCells(getItem(dragItem.defId).shape, drag.target))
      highlight.set(cellKey(c), drag.valid ? 'ok' : 'bad');
  }

  const cardHandlers = (it: ItemInstance) => ({
    onTap: () => {
      const t = itemText(it.defId);
      toast.show(t.hint ? `${itemName(it)} — ${t.hint}` : itemName(it));
    },
    onMenu: () => {
      haptic('press');
      setMenuFor(it.uid);
    },
    onDragStart: (p: DragPoint) => {
      haptic('press');
      updateDrag(it, p);
    },
    onDragMove: (p: DragPoint) => updateDrag(it, p),
    onDragEnd: (p: DragPoint) => {
      const target = cellUnder(p);
      if (target) tryMove(it.uid, target);
      setDrag(null);
    },
    onDragCancel: () => setDrag(null),
  });

  const zoneLabel = (col: number) => {
    const z = grid.zoneOfCol[col];
    return z === 'paw' ? 'Лапи' : z === 'body' ? 'Тіло' : 'Рюкзак';
  };
  const packCols = grid.zoneOfCol.filter((z) => z === 'pack').length;
  const firstPack = grid.zoneOfCol.indexOf('pack');

  return (
    <div className={s.wrap} style={{ ['--cols' as string]: grid.cols }}>
      <div className={s.zones} style={{ gridTemplateColumns: `repeat(${grid.cols}, var(--cell))` }}>
        {grid.zoneOfCol.map((z, col) =>
          z === 'pack' && col !== firstPack ? null : (
            <span key={col} style={{ gridColumn: z === 'pack' ? `${col + 1} / span ${packCols}` : `${col + 1}` }}>
              {zoneLabel(col)}
            </span>
          ),
        )}
      </div>

      <div
        ref={gridRef}
        className={`${s.grid} gesture-surface`}
        style={{ gap: GAP, gridTemplateColumns: `repeat(${grid.cols}, var(--cell))` }}
      >
        {Array.from({ length: grid.cols * grid.rows }, (_, i) => {
          const cell = { col: i % grid.cols, row: Math.floor(i / grid.cols) };
          const k = cellKey(cell);
          const zone = grid.zoneOfCol[cell.col];
          const free = !taken.has(k);
          const packNo = zone === 'pack' ? cell.row * packCols + (cell.col - firstPack) + 1 : null;
          return (
            <button
              key={k}
              className={[
                s.cell,
                s[zone],
                highlight.get(k) === 'ok' && s.hlOk,
                highlight.get(k) === 'bad' && s.hlBad,
                movingUid && free && s.moveTarget,
              ]
                .filter(Boolean)
                .join(' ')}
              style={{ gridColumn: cell.col + 1, gridRow: cell.row + 1 }}
              aria-label={free ? `Порожня клітинка: ${zoneLabel(cell.col)}` : undefined}
              onClick={() => free && onEmptyCellTap(cell)}
            >
              {packNo && <span className={s.cellNo}>{packNo}</span>}
              {free && <span className={s.plus}>+</span>}
            </button>
          );
        })}

        {/* Знищений предмет «розсипається»: стискається, крутиться й тане (SPEC 8.1). */}
        <AnimatePresence>
        {items.map((it) =>
          it.cell ? (
            <ItemCard
              key={it.uid}
              item={it}
              dimmed={drag?.uid === it.uid || movingUid === it.uid}
              style={{
                gridColumn: `${it.cell.col + 1} / span ${getItem(it.defId).shape.w}`,
                gridRow: `${it.cell.row + 1} / span ${getItem(it.defId).shape.h}`,
              }}
              {...cardHandlers(it)}
            />
          ) : null,
        )}
        </AnimatePresence>
      </div>

      {loose.length > 0 && (
        <div className={s.overflow}>
          <p className={s.overflowTitle}>
            Перевантаження: не може бігти, усі перевірки з Перешкодою
          </p>
          <div className={`${s.overflowRow} gesture-surface`}>
            {loose.map((it) => (
              <ItemCard key={it.uid} item={it} dimmed={movingUid === it.uid} {...cardHandlers(it)} />
            ))}
          </div>
        </div>
      )}

      {drag && dragItem && (
        <div className={s.ghost} style={{ left: drag.x - drag.offsetX, top: drag.y - drag.offsetY, width: drag.w, height: drag.h }}>
          <CardFace item={dragItem} />
        </div>
      )}

      {movingUid && (
        <div className={s.moveBar}>
          Торкніться вільної клітинки
          <Button variant="ghost" onClick={() => setMovingUid(null)}>
            Скасувати
          </Button>
        </div>
      )}

      {toast.node}

      <Sheet open={!!menuItem} title={menuItem ? itemName(menuItem) : ''} onClose={() => setMenuFor(null)}>
        {menuItem && menuDef && menuText && (
          <div className={s.menu}>
            {menuText.desc && <p className={s.desc}>{menuText.desc}</p>}
            {menuText.clear && (
              <p className={s.clear}>
                {menuDef.category === 'spell' ? 'Перезарядка: ' : 'Зняття: '}
                {menuText.clear}
              </p>
            )}
            {menuDef.category === 'spell' && (
              <div className={s.menuRow}>
                <Button
                  variant="magic"
                  disabled={menuItem.usageMarked >= menuDef.usageMax || !onCast}
                  onClick={() => {
                    setMenuFor(null);
                    onCast?.(menuItem.uid);
                  }}
                >
                  Накласти
                </Button>
                <Button
                  variant="ghost"
                  disabled={menuItem.usageMarked === 0}
                  onClick={() => {
                    mutate(mouse.id, (m) => unmarkItem(m, menuItem.uid, Infinity));
                    toast.show('Руну перезаряджено');
                  }}
                >
                  Перезарядити
                </Button>
              </div>
            )}
            {menuDef.usageMax > 0 && (
              <div className={s.menuRow}>
                <Button onClick={() => mark(menuItem)} disabled={menuItem.usageMarked >= menuDef.usageMax}>
                  Позначити витрату
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => mutate(mouse.id, (m) => unmarkItem(m, menuItem.uid))}
                  disabled={menuItem.usageMarked === 0}
                >
                  Зняти позначку
                </Button>
              </div>
            )}
            <div className={s.menuRow}>
              <Button
                variant="ghost"
                onClick={() => {
                  setMovingUid(menuItem.uid);
                  setMenuFor(null);
                }}
              >
                Перемістити
              </Button>
              {menuDef.category === 'condition' && gritFor(mouse.level) > 0 && !mouse.grit.includes(menuItem.uid) && (
                <Button
                  variant="ghost"
                  disabled={!putInGrit(mouse, menuItem.uid)}
                  onClick={() => {
                    mutate(mouse.id, (m) => putInGrit(m, menuItem.uid));
                    setMenuFor(null);
                  }}
                >
                  У витримку
                </Button>
              )}
              {menuDef.category !== 'condition' && mouse.kind === 'player' && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    mutate(mouse.id, (m) => depositItem(m, menuItem.uid));
                    setMenuFor(null);
                    toast.show(`${itemName(menuItem)}: у банку`);
                  }}
                >
                  Здати в банк
                </Button>
              )}
              <Button
                variant="danger"
                onClick={() => {
                  mutate(mouse.id, (m) => removeItem(m, menuItem.uid));
                  setMenuFor(null);
                  toast.show(`${itemName(menuItem)}: викинуто`);
                }}
              >
                {menuDef.category === 'condition' ? 'Зняти стан' : 'Викинути'}
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      <ItemPicker
        open={!!pickerAt}
        onClose={() => setPickerAt(null)}
        onPick={(defId) => {
          const at = pickerAt ?? undefined;
          setPickerAt(null);
          mutate(mouse.id, (m) => addItem(m, defId, crypto.randomUUID(), at));
          const after = useMice.getState().mice[mouse.id];
          haptic('drop');
          if (after && isEncumbered(after) && !isEncumbered(mouse)) toast.show('Немає місця — мишеня перевантажене');
        }}
      />
    </div>
  );
}

function ItemPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (defId: string) => void }) {
  const [tab, setTab] = useState(PICKER_TABS[0].id);
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const cats = PICKER_TABS.find((t) => t.id === tab)!.cats;
  const list = ITEMS.filter((d) =>
    query ? itemText(d.id).name.toLowerCase().includes(query) : cats.includes(d.category),
  );
  return (
    <Sheet open={open} title="Додати предмет" onClose={onClose}>
      <input
        className={s.search}
        type="search"
        placeholder="Пошук за назвою"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {!query && (
        <div className={s.tabsRow} role="tablist">
          {PICKER_TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? s.tabOn : ''} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className={s.picker}>
        {list.map((def) => {
          const t = itemText(def.id);
          const stat = def.damage ?? (def.defence ? `${def.defence} зах` : t.hint);
          return (
            <button key={def.id} className={s.pick} onClick={() => onPick(def.id)}>
              <span className={`${s.pickShape} ${s[`shape${def.shape.w}${def.shape.h}`]}`} />
              <span className={s.pickName}>{t.name}</span>
              <span className={s.pickHint}>
                {[stat, def.cost ? `${def.cost} з` : null].filter(Boolean).join(' · ')}
              </span>
            </button>
          );
        })}
        {list.length === 0 && <p>Нічого не знайдено.</p>}
      </div>
    </Sheet>
  );
}

function ItemCard({
  item,
  dimmed,
  style,
  ...handlers
}: {
  item: ItemInstance;
  dimmed: boolean;
  style?: React.CSSProperties;
  onTap: () => void;
  onMenu: () => void;
  onDragStart: (p: DragPoint) => void;
  onDragMove: (p: DragPoint) => void;
  onDragEnd: (p: DragPoint) => void;
  onDragCancel: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  const def = getItem(item.defId);
  const g = useGesture({ ...handlers, onPressChange: setPressed });
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1, rotate: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, scale: 0.55, rotate: -10, filter: 'blur(4px)', transition: { duration: 0.45, ease: 'easeIn' } }}
      transition={{ type: 'spring', damping: 26, stiffness: 380 }}
      className={[s.card, s[def.category], pressed && s.pressed, dimmed && s.dimmed].filter(Boolean).join(' ')}
      style={style}
      {...g}
    >
      <CardFace item={item} />
    </motion.div>
  );
}

function CardFace({ item }: { item: ItemInstance }) {
  const def = getItem(item.defId);
  const depleted = def.usageMax > 0 && item.usageMarked >= def.usageMax;
  const stat = def.damage ?? (def.defence ? `${def.defence} зах` : undefined);
  const img = assetUrl(itemAssetKey(item.defId));
  return (
    <div className={`${s.face} ${depleted ? s.depleted : ''} ${img ? s.withImage : ''}`}>
      {img && <img className={s.art} src={img} alt="" draggable={false} />}
      <span className={s.name}>{itemName(item)}</span>
      {stat && <span className={s.stat}>{stat}</span>}
      {def.usageMax > 0 && (
        <span className={s.dots} aria-label={`Витрата ${item.usageMarked} з ${def.usageMax}`}>
          {Array.from({ length: def.usageMax }, (_, i) => (
            <span key={i} className={i < item.usageMarked ? s.dotOn : s.dot} />
          ))}
        </span>
      )}
      {depleted && <span className={s.depletedLabel}>{def.category === 'spell' ? 'вичерпана' : 'вичерпано'}</span>}
    </div>
  );
}
