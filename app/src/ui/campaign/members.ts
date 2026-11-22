import type { Campaign, ExternalMouse } from '../../core/campaign';
import { withHirelings } from '../../core/initiative';
import type { Mouse } from '../../core/model';
import { hirelingsOf, useMice } from '../../state/mice';

type Member = { id: string; name: string; hp: { max: number; current: number }; dex: number; local?: Mouse; external?: ExternalMouse; hireling: boolean };

/** Повна черга: гравці й зовнішні мишенята, найманці — за своїм наймачем (SPEC 2.3). */
export function useMembers(c: Campaign): Member[] {
  const mice = useMice((st) => st.mice);
  const ids = withHirelings(c.turnOrder, (id) => (mice[id] ? hirelingsOf(mice, id).map((h) => h.id) : []));
  return ids.flatMap<Member>((id) => {
    const m = mice[id];
    if (m) return [{ id, name: m.name, hp: m.hp, dex: m.dex.current, local: m, hireling: m.kind === 'hireling' }];
    const e = c.external.find((x) => x.id === id);
    return e ? [{ id, name: e.name, hp: e.hp, dex: e.dex, external: e, hireling: false }] : [];
  });
}

