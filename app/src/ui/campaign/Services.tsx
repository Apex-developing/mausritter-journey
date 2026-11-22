import { useState } from 'react';
import { generateHireling, hirelingsAvailable } from '../../core/character';
import { log, type Campaign } from '../../core/campaign';
import { save } from '../../core/dice';
import type { Mouse } from '../../core/model';
import { addItem } from '../../core/mouseOps';
import { createRng, randomSeed } from '../../core/rng';
import type { Settlement } from '../../core/worldgen';
import { HIRELINGS } from '../../data/character';
import { ITEMS, type ItemDef } from '../../data/items';
import { hirelingName, itemName, itemText } from '../../data/text';
import { haptic } from '../../platform';
import { useCampaigns } from '../../state/campaigns';
import { useMice } from '../../state/mice';
import { Button } from '../Button';
import { Sheet } from '../Sheet';
import { BankSheet } from '../sheet/Panels';
import { INN_PRICE, innMeal, innNight, sellTreasure, turnInLoot } from './townActions';
import s from './Services.module.css';

/**
 * Що продається за розміром поселення (домашнє правило, SPEC 6.7):
 * хутір — речі мишачого виробництва, село — + зброя й обладунки,
 * місто — усе зі с. 44, зокрема рідкісні привізні товари (у книзі «створені людьми»).
 */
const RARE_GOODS = new Set([
  'gear.fishhook', 'gear.incense', 'gear.lens', 'gear.chain', 'gear.matches', 'gear.lock-large', 'gear.twine',
  'gear.soap', 'gear.thread', 'gear.mousetrap', 'gear.poison', 'gear.batteries', 'light.flashlight',
]);
function forSale(size: number): ItemDef[] {
  return ITEMS.filter((d) => {
    if (!d.cost || d.category === 'condition' || d.category === 'spell') return false;
    if (d.category === 'weapon' || d.category === 'armour' || d.category === 'ammo') return size >= 4;
    if (RARE_GOODS.has(d.id)) return size >= 5;
    return size >= 3;
  });
}

export function ServicesBar({ campaign, settlement, initial }: { campaign: Campaign; settlement: Settlement; initial?: 'shop' | 'hire' }) {
  const mice = useMice((st) => st.mice);
  const players = campaign.playerIds.map((id) => mice[id]).filter(Boolean) as Mouse[];
  const [payerId, setPayerId] = useState(players[0]?.id ?? '');
  const [open, setOpen] = useState<'hire' | 'shop' | 'bank' | null>(initial ?? null);
  const [msg, setMsg] = useState<string[]>([]);
  const payer = mice[payerId] ?? players[0];
  const sv = settlement.services;

  if (!players.length) return <p className={s.muted}>Додайте в пригоду мишенят з цього пристрою, щоб користуватися послугами.</p>;

  return (
    <div className={s.bar}>
      <label className={s.payer}>
        Хто:
        <select value={payer?.id} onChange={(e) => setPayerId(e.target.value)}>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.pips} з)
            </option>
          ))}
        </select>
      </label>
      <div className={s.row}>
        {(sv.some((x) => x.startsWith('service.hire')) || campaign.freeHireSearch) && <Button onClick={() => setOpen('hire')}>Найняти</Button>}
        {sv.includes('service.shop') && <Button onClick={() => setOpen('shop')}>Крамниця</Button>}
        {sv.includes('service.bank') && <Button variant="ghost" onClick={() => setOpen('bank')}>Банк</Button>}
      </div>
      {(sv.includes('service.inn') || sv.includes('service.lodging')) && payer && (
        <div className={s.row}>
          <Button variant="ghost" onClick={() => setMsg(innNight(campaign.id, payer.id, 'bunk'))}>
            Ночівля: нари ({INN_PRICE.bunk} з/миша)
          </Button>
          {sv.includes('service.inn') && (
            <Button variant="ghost" onClick={() => setMsg(innNight(campaign.id, payer.id, 'room'))}>
              Окрема кімната ({INN_PRICE.room} з/миша)
            </Button>
          )}
          <Button variant="ghost" onClick={() => setMsg(innMeal(campaign.id, payer.id))}>
            Страва ({INN_PRICE.meal} з/миша)
          </Button>
        </div>
      )}
      <div className={s.row}>
        <Button onClick={() => setMsg(turnInLoot(campaign.id))}>
          Здобич → ПД{campaign.pendingXp ? ` (${campaign.pendingXp} з у здобичі)` : ''}
        </Button>
      </div>
      {msg.length > 0 && (
        <div className={s.msg}>
          {msg.map((m, i) => (
            <p key={i}>{m}</p>
          ))}
        </div>
      )}
      {payer && <HireSheet open={open === 'hire'} onClose={() => setOpen(null)} campaign={campaign} settlement={settlement} payer={payer} />}
      {payer && <ShopSheet open={open === 'shop'} onClose={() => setOpen(null)} settlement={settlement} payer={payer} campaignId={campaign.id} />}
      {payer && <BankSheet mouse={payer} open={open === 'bank'} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Найм (с. 14): день розпитувань, перевірка ВОЛ або 20 з, потім кидок «Кількості». */
function HireSheet({ open, onClose, campaign, settlement, payer }: { open: boolean; onClose: () => void; campaign: Campaign; settlement: Settlement; payer: Mouse }) {
  const [type, setType] = useState<string | null>(null);
  const [found, setFound] = useState<Mouse[] | null>(null);
  const [msg, setMsg] = useState('');
  const mutateCampaign = useCampaigns((st) => st.mutate);
  const free = !!campaign.freeHireSearch;
  const types = HIRELINGS.filter((h) => h.wage > 0 && h.minSettlement <= settlement.size);

  const search = (mode: 'wil' | 'pay' | 'free') => {
    if (!type) return;
    const rng = createRng(randomSeed());
    if (mode === 'pay') {
      if (payer.pips < 20) return setMsg('Не вистачає 20 зерняток.');
      useMice.getState().mutate(payer.id, (m) => ({ ...m, pips: m.pips - 20 }));
    }
    if (mode === 'wil') {
      const r = save(rng, payer.wil.current);
      if (!r.success) {
        setMsg(`Перевірка ВОЛ: к20 = ${r.roll} — ніхто не відгукнувся. Минув день.`);
        setFound([]);
        mutateCampaign(campaign.id, (c) => log(c, `${payer.name} шукає найманців (${hirelingName(type)}): невдача.`, 'town'));
        return;
      }
      setMsg(`Перевірка ВОЛ: к20 = ${r.roll} — успіх.`);
    } else setMsg(mode === 'free' ? 'Перший пошук безкоштовний.' : 'Сплачено 20 зерняток.');
    const n = hirelingsAvailable(rng, type);
    setFound(Array.from({ length: n }, (_, i) => generateHireling(rng.fork(`h${i}`), type, payer.id)));
    mutateCampaign(campaign.id, (c) => log({ ...c, freeHireSearch: false }, `${payer.name} шукає найманців (${hirelingName(type)}): знайшлося ${n}.`, 'town'));
  };

  const close = () => {
    setType(null);
    setFound(null);
    setMsg('');
    onClose();
  };

  return (
    <Sheet open={open} title="Найм" onClose={close}>
      {!type ? (
        <div className={s.grid}>
          {types.map((t) => (
            <button key={t.id} className={s.pick} onClick={() => setType(t.id)}>
              <strong>{hirelingName(t.id)}</strong>
              <span className={s.muted}>
                {t.wage} з/день · кількість {t.count}
              </span>
            </button>
          ))}
          {types.length === 0 && <p>У такому малому поселенні кваліфіковані миші роботу не шукають.</p>}
        </div>
      ) : !found ? (
        <>
          <p>Цілий день розпитувань про «{hirelingName(type)}».</p>
          <div className={s.row}>
            {free && <Button onClick={() => search('free')}>Шукати безкоштовно</Button>}
            <Button onClick={() => search('wil')}>Перевірка ВОЛ ({payer.wil.current})</Button>
            <Button variant="ghost" disabled={payer.pips < 20} onClick={() => search('pay')}>
              Заплатити 20 з
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className={s.muted}>{msg}</p>
          {found.map((h) => (
            <div key={h.id} className={s.candidate}>
              <span>
                <strong>{h.name}</strong> — ПЗ {h.hp.max}, СИЛ {h.str.max}, МОТ {h.dex.max}, ВОЛ {h.wil.max}, {h.wagePerDay} з/день
              </span>
              <Button
                onClick={() => {
                  useMice.getState().addMouse(h);
                  setFound(found.filter((x) => x.id !== h.id));
                  mutateCampaign(campaign.id, (c) => log(c, `${payer.name} найняв(ла) ${h.name} (${hirelingName(h.hirelingType)}).`, 'town'));
                  haptic('success');
                }}
              >
                Найняти
              </Button>
            </div>
          ))}
          {found.length === 0 && <p>Більше нікого.</p>}
          <Button variant="ghost" onClick={() => setFound(null)}>
            Шукати ще
          </Button>
        </>
      )}
    </Sheet>
  );
}

function ShopSheet({ open, onClose, settlement, payer, campaignId }: { open: boolean; onClose: () => void; settlement: Settlement; payer: Mouse; campaignId: string }) {
  const valuables = payer.items.filter((i) => (i.value ?? 0) > 0);
  const [msg, setMsg] = useState('');
  const list = forSale(settlement.size);
  return (
    <Sheet open={open} title={`Крамниця · у ${payer.name} ${payer.pips} з`} onClose={onClose}>
      {valuables.length > 0 && (
        <div className={s.sell}>
          <strong>Продати скарби</strong>
          {valuables.map((it) => (
            <Button key={it.uid} variant="ghost" onClick={() => setMsg(sellTreasure(campaignId, payer.id, it.uid))}>
              {itemName(it)} — {it.value} з
            </Button>
          ))}
        </div>
      )}
      {msg && <p className={s.muted}>{msg}</p>}
      <div className={s.grid}>
        {list.map((d) => (
          <button
            key={d.id}
            className={s.pick}
            disabled={payer.pips < (d.cost ?? 0)}
            onClick={() => {
              useMice.getState().mutate(payer.id, (m) => ({ ...addItem(m, d.id, crypto.randomUUID()), pips: m.pips - (d.cost ?? 0) }));
              setMsg(`${itemText(d.id).name} — куплено за ${d.cost} з.`);
              haptic('drop');
            }}
          >
            <strong>{itemText(d.id).name}</strong>
            <span className={s.muted}>{d.cost} з</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
