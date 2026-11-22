import type { World } from '../../core/worldgen';
import {
  creatureName,
  encounterText,
  questText,
  rumourText,
  settlementLines,
  settlementName,
  siteLines,
  tavernName,
  treasureText,
  wt,
} from '../../data/worldText';
import { FACTION_TEXT, ZONE_TEXT } from '../../data/uk/world';
import { kinText } from '../../data/text';
import s from './WorldDetails.module.css';

const ROLE_LABEL: Record<string, string> = {
  home: 'дім',
  mainSite: 'головна локація',
  sideSite: 'локація',
  settlement: 'поселення',
  safe: 'укриття',
  filler: '',
};

/**
 * Увесь світ текстом — для Майстра (SPEC 6.4): чутки з позначками правди, кімнати, таємниці.
 * Соло-гравцям не показуємо: це спойлер.
 */
export function WorldDetails({ world }: { world: World }) {
  return (
    <div className={s.page}>
      <section className={s.card}>
        <h2>Квест</h2>
        <p>{questText(world)}</p>
      </section>

      <section className={s.card}>
        <h2>Чутки (к6)</h2>
        <ol>
          {world.rumours.map((r) => (
            <li key={r.n}>
              {rumourText(world, r)} <span className={s.muted}>[{r.truth === 'true' ? 'правда' : r.truth === 'partial' ? 'частково' : 'брехня'}, гекс {r.hexN}]</span>
            </li>
          ))}
        </ol>
      </section>

      <section className={s.card}>
        <h2>Поселення</h2>
        {world.settlements.map((st, i) => (
          <div key={i} className={s.block}>
            <h3>
              {settlementName(st)} <span className={s.muted}>· {kinText(st.kinId).settlement.toLowerCase()} · гекс {st.hexN} · {wt(`settle.size.${st.size}`)}</span>
            </h3>
            {settlementLines(st).map((l, j) => (
              <p key={j}>{l}</p>
            ))}
            {tavernName(st) && (
              <p>
                Корчма {tavernName(st)}, фірмова страва: {wt(st.tavern!.dishId).toLowerCase()}.
              </p>
            )}
            {st.services.length > 0 && <p className={s.muted}>Послуги: {st.services.map(wt).join(' · ')}</p>}
            {st.questGiver && <p className={s.muted}>Тут живе замовник квесту.</p>}
          </div>
        ))}
      </section>

      <section className={s.card}>
        <h2>Локації пригод</h2>
        {world.sites.map((site) => (
          <details key={site.id} className={s.block} open={site.main}>
            <summary>
              <strong>{site.main ? 'Головна: ' : ''}{wt(site.structureId)}</strong> · гекс {site.hexN} · {site.rooms.length} кімнат
            </summary>
            <p>
              {siteLines(site).told} {siteLines(site).secret}
            </p>
            <p>Фракції: {site.factions.map((f) => FACTION_TEXT[f]?.name).join(' проти ')}.</p>
            <p className={s.muted}>
              Входи: {site.entrances.map((e) => e + 1).join(', ')} · Проходи:{' '}
              {site.links.map((l) => `${l.a + 1}–${l.b + 1}${l.secret ? ' (таємний)' : ''}`).join(', ')}
            </p>
            <ol className={s.rooms}>
              {site.rooms.map((r) => (
                <li key={r.i}>
                  <strong>{wt(`room.${r.kind}`)}</strong>: {wt(r.contentId).replace(/\.$/, '')}
                  {r.creature && <>. Істота: {creatureName(r.creature.creatureId, r.creature.variant)}.</>}
                  {r.treasure.length > 0 && <>{r.creature ? '' : '.'} Скарб: {r.treasure.map(treasureText).join('; ')}.</>}
                </li>
              ))}
            </ol>
            <p className={s.muted}>Зустрічі к6:</p>
            <ol>
              {site.encounters.map((e) => (
                <li key={e.n}>{encounterText(e)}</li>
              ))}
            </ol>
          </details>
        ))}
      </section>

      <section className={s.card}>
        <h2>Фракції</h2>
        {world.factions.map((f) => {
          const t = FACTION_TEXT[f.id];
          return (
            <p key={f.id}>
              <strong>{t.name}</strong>. Ресурси: {f.resources.map((i) => t.resources[i]).filter(Boolean).join(', ')}. Мета: {t.goals[f.goal]}.
            </p>
          );
        })}
      </section>

      <section className={s.card}>
        <h2>Зустрічі в дикій місцевості</h2>
        {Object.entries(world.encounters).map(([zone, list]) => (
          <div key={zone} className={s.block}>
            <h3>{ZONE_TEXT[zone]}</h3>
            <ol>
              {list!.map((e) => (
                <li key={e.n}>{encounterText(e)}</li>
              ))}
            </ol>
          </div>
        ))}
      </section>

      <section className={s.card}>
        <h2>Гекси</h2>
        <table className={s.table}>
          <thead>
            <tr>
              <th>№</th>
              <th>Зона</th>
              <th>Тип</th>
              <th>Орієнтир</th>
              <th>Деталь</th>
            </tr>
          </thead>
          <tbody>
            {world.hexes.map((h) => (
              <tr key={h.n} className={h.role !== 'filler' ? s.keyHex : ''}>
                <td>{h.n}</td>
                <td>{ZONE_TEXT[h.zone]}</td>
                <td>
                  {wt(h.type)}
                  {h.difficult ? ' ⛰' : ''}
                </td>
                <td>{wt(h.landmarkId)}</td>
                <td>
                  {wt(h.detailId)}
                  {ROLE_LABEL[h.role] && <span className={s.muted}> — {ROLE_LABEL[h.role]}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
