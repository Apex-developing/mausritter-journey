import { useState } from 'react';
import { generateMouse } from '../../core/character';
import { joinParty, newParty, type Campaign } from '../../core/campaign';
import { createRng, randomSeed } from '../../core/rng';
import { kinText } from '../../data/text';
import { haptic } from '../../platform';
import { useCampaigns } from '../../state/campaigns';
import { playersOf, useMice } from '../../state/mice';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import s from './CampaignMap.module.css';

/**
 * Вибір мишенят до групи з бібліотеки (живих і ще не в групі) або нове випадкове за правилами.
 * `fresh` — нова група після загибелі попередньої: вирушає з дому.
 */
export function RecruitPicker({ campaign, fresh, onDone }: { campaign: Campaign; fresh?: boolean; onDone: () => void }) {
  const mice = useMice((st) => st.mice);
  const addGenerated = useMice((st) => st.addGenerated);
  const [picked, setPicked] = useState<string[]>([]);
  const candidates = playersOf(mice).filter((m) => !m.fallen && !campaign.playerIds.includes(m.id));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const confirm = () => {
    const names = picked.map((id) => mice[id]?.name ?? id);
    useCampaigns.getState().mutate(campaign.id, (c) => (fresh ? newParty(c, picked, names) : joinParty(c, picked, names)));
    haptic('success');
    onDone();
  };

  return (
    <div className={s.block}>
      {candidates.length === 0 && <p className={s.muted}>У бібліотеці немає вільних мишенят — створіть нове.</p>}
      {candidates.map((m) => (
        <label key={m.id} className={s.placeRow}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={picked.includes(m.id)} onChange={() => toggle(m.id)} />
            <Avatar mouse={m} size={32} />
            {m.name}
          </span>
          <span className={s.muted}>
            {kinText(m.kinId).name} · ПЗ {m.hp.current}/{m.hp.max}
          </span>
        </label>
      ))}
      <div className={s.row}>
        <Button
          variant="magic"
          onClick={() => {
            // Спершу створюємо мишеня в сховищі, потім лише позначаємо його id (не всередині setState).
            const id = addGenerated(generateMouse(createRng(randomSeed())));
            setPicked((p) => [...p, id]);
          }}
        >
          Нове мишеня за правилами
        </Button>
        <Button onClick={confirm} disabled={!picked.length}>
          {fresh ? 'Вирушити з дому' : 'Прийняти до групи'}
        </Button>
      </div>
    </div>
  );
}
