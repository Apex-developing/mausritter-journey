import { useState } from 'react';
import { log, type Campaign, type ExternalMouse } from '../../core/campaign';
import { ENEMIES, nextInQueue, nextTurn } from '../../core/initiative';
import { getItem } from '../../data/items';
import { haptic } from '../../platform';
import { useCampaigns } from '../../state/campaigns';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { CharacterSheet } from '../sheet/CharacterSheet';
import { useMembers } from './members';
import { CombatSetup } from './CombatPanel';
import { endFight } from './combatActions';
import s from './PartyStrip.module.css';

export function PartyStrip({ campaign }: { campaign: Campaign }) {
  const mutate = useCampaigns((st) => st.mutate);
  const members = useMembers(campaign);
  const [open, setOpen] = useState<string | null>(null);
  const [setup, setSetup] = useState(false);
  const id = campaign.id;
  const combat = campaign.combat;

  const activeId = combat ? combat.order[combat.active] : members[campaign.activeTurn % Math.max(1, members.length)]?.id;
  const order = combat ? combat.order : members.map((m) => m.id);
  const byId = new Map(members.map((m) => [m.id, m]));

  const next = () => {
    haptic('tap');
    mutate(id, (c) => (c.combat ? { ...c, combat: nextTurn(c.combat) } : { ...c, activeTurn: nextInQueue(members.map((m) => m.id), c.activeTurn) }));
  };

  const openMember = open ? byId.get(open) : undefined;
  const move = (dir: -1 | 1) => {
    if (!open) return;
    mutate(id, (c) => {
      const i = c.turnOrder.indexOf(open);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= c.turnOrder.length) return null;
      const t = [...c.turnOrder];
      [t[i], t[j]] = [t[j], t[i]];
      return { ...c, turnOrder: t };
    });
  };

  return (
    <aside className={s.strip} aria-label="Смуга мишенят">
      {combat && <div className={s.round}>Раунд {combat.round}</div>}
      <div className={s.list}>
        {order.map((oid) => {
          if (oid === ENEMIES)
            return (
              <div key={oid} className={`${s.member} ${s.enemies} ${activeId === oid ? s.active : ''}`}>
                <span className={s.enemyIcon}>⚔</span>
                <span className={s.name}>Вороги</span>
              </div>
            );
          const m = byId.get(oid);
          if (!m) return null;
          const conds = m.local?.items.filter((i) => getItem(i.defId).category === 'condition').length ?? 0;
          const pct = m.hp.max ? m.hp.current / m.hp.max : 0;
          return (
            <button key={oid} className={`${s.member} ${m.hireling ? s.hireling : ''} ${activeId === oid ? s.active : ''}`} onClick={() => setOpen(oid)}>
              <span className={s.ring} style={{ ['--pct' as string]: pct }}>
                <Avatar mouse={m.local ?? { name: m.name }} size={m.hireling ? 36 : 46} />
              </span>
              <span className={s.name}>{m.name.split(' ')[0]}</span>
              <span className={s.hp}>
                ПЗ {m.hp.current}/{m.hp.max}
                {conds > 0 && ` · ${conds}⚠`}
                {m.external && ' · ⇄'}
              </span>
            </button>
          );
        })}
        {members.length === 0 && <p className={s.empty}>Додайте мишенят у налаштуваннях пригоди.</p>}
      </div>
      <div className={s.buttons}>
        <Button onClick={next} disabled={!members.length}>
          Далі
        </Button>
        {combat ? (
          <Button
            variant="danger"
            onClick={() => {
              if (combat.enemies) endFight(id);
              else mutate(id, (c) => log({ ...c, combat: null }, `Бій завершено після ${c.combat?.round ?? 1} раунд(ів).`, 'fight'));
            }}
          >
            Кінець бою
          </Button>
        ) : (
          <Button variant="danger" disabled={!members.length} onClick={() => setSetup(true)}>
            Бій
          </Button>
        )}
      </div>
      {combat && <p className={s.tip}>Після бою — «Бій завершено» на листі кожного: кидки на витрату.</p>}

      <CombatSetup campaign={campaign} open={setup} onClose={() => setSetup(false)} />

      {/* Лист збоку (SPEC 2.3): для локальних — повний лист, для зовнішніх — ПЗ. */}
      {openMember && (
        <div className={s.drawerBackdrop} onClick={() => setOpen(null)}>
          <div className={s.drawer} onClick={(e) => e.stopPropagation()}>
            <div className={s.drawerTop}>
              {!openMember.hireling && (
                <>
                  <Button variant="ghost" onClick={() => move(-1)} aria-label="Раніше в черзі">
                    ↑ Раніше
                  </Button>
                  <Button variant="ghost" onClick={() => move(1)} aria-label="Пізніше в черзі">
                    ↓ Пізніше
                  </Button>
                </>
              )}
              <Button variant="ghost" onClick={() => setOpen(null)}>
                Закрити
              </Button>
            </div>
            {openMember.local ? (
              openMember.hireling ? (
                <p className={s.drawerNote}>Найманець {openMember.name}: аркуш — на вкладці «Найманці» листа наймача.</p>
              ) : (
                <CharacterSheet mouse={openMember.local} onDeleted={() => setOpen(null)} />
              )
            ) : (
              <ExternalCard campaign={campaign} m={openMember.external!} />
            )}
          </div>
        </div>
      )}
    </aside>
  );
}

function ExternalCard({ campaign, m }: { campaign: Campaign; m: ExternalMouse }) {
  const mutate = useCampaigns((st) => st.mutate);
  const set = (hp: number) =>
    mutate(campaign.id, (c) => ({
      ...c,
      external: c.external.map((x) => (x.id === m.id ? { ...x, hp: { ...x.hp, current: Math.max(0, Math.min(x.hp.max, hp)) } } : x)),
    }));
  return (
    <div className={s.external}>
      <h2>{m.name}</h2>
      <p>Лист цього мишеняти — на пристрої гравця. Тут лише ПЗ і МОТ для смуги.</p>
      <div className={s.row}>
        <Button variant="ghost" onClick={() => set(m.hp.current - 1)}>
          −
        </Button>
        <strong>
          ПЗ {m.hp.current}/{m.hp.max}
        </strong>
        <Button variant="ghost" onClick={() => set(m.hp.current + 1)}>
          +
        </Button>
      </div>
      <p>МОТ {m.dex}</p>
    </div>
  );
}
