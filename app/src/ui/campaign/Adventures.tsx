import { useRef, useState } from 'react';
import { parseCampaignFile, toCampaignFile } from '../../state/campaignFile';
import { useMice } from '../../state/mice';
import { saveJsonFile } from '../library/fileIO';
import { useToast } from '../Toast';
import { settlementName } from '../../data/worldText';
import { useCampaigns } from '../../state/campaigns';
import { Button } from '../Button';
import { NewAdventure } from './NewAdventure';
import s from './Adventures.module.css';

/** Список пригод і створення нової зі згенерованого світу. */
export function Adventures({ onOpen, startCreating, onExit }: { onOpen: () => void; startCreating?: boolean; onExit?: () => void }) {
  const campaigns = useCampaigns((st) => st.campaigns);
  const [creating, setCreating] = useState(!!startCreating);
  const [confirm, setConfirm] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();

  const importFile = async (file: File) => {
    try {
      const { campaign, mice } = parseCampaignFile(await file.text(), {
        campaigns: new Set(Object.keys(useCampaigns.getState().campaigns)),
        mice: new Set(Object.keys(useMice.getState().mice)),
      });
      for (const m of mice) useMice.getState().addMouse(m);
      useCampaigns.getState().add(campaign);
      setCreating(false);
      toast.show(`Пригоду «${campaign.name}» відкрито`);
    } catch (e) {
      toast.show((e as Error).message);
    }
  };
  const list = Object.values(campaigns).sort((a, b) => b.lastPlayedAt.localeCompare(a.lastPlayedAt));

  const fileInput = (
    <input
      ref={fileRef}
      type="file"
      accept=".json,application/json"
      hidden
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) void importFile(f);
      }}
    />
  );

  if (creating) {
    return (
      <div className={s.creating}>
        {/* На чистому пристрої пригод немає — але має бути змога відкрити збережену у файлі. */}
        {list.length === 0 && (
          <div className={s.back}>
            <Button variant="ghost" onClick={() => fileRef.current?.click()}>
              Відкрити пригоду з файлу
            </Button>
            {fileInput}
          </div>
        )}
        <NewAdventure
          // З меню «Нова пригода» скасування веде назад у меню, зі списку — до списку.
          onCancel={startCreating ? onExit : list.length ? () => setCreating(false) : undefined}
          onDone={() => {
            setCreating(false);
            onOpen();
          }}
        />
        {toast.node}
      </div>
    );
  }

  return (
    <div className={s.page}>
      {list.length === 0 && <p className={s.hint}>Ще немає жодної пригоди на цьому пристрої.</p>}
      <div className={s.list}>
        {list.map((c) => {
          const revealed = Object.values(c.hexes).filter((h) => h.state === 'revealed').length;
          return (
            <div key={c.id} className={s.item}>
              <button
                className={s.open}
                onClick={() => {
                  useCampaigns.getState().select(c.id);
                  onOpen();
                }}
              >
                <span className={s.name}>{c.name}</span>
                <span className={s.sub}>
                  {c.mode === 'oracle' ? 'Оракул' : 'З Майстром'} · дім: {settlementName(c.world.settlements[0])} · відкрито {revealed} з{' '}
                  {c.world.hexes.length} гексів
                </span>
              </button>
              <Button
                variant="ghost"
                aria-label={`Зберегти ${c.name} у файл`}
                onClick={() => void saveJsonFile(toCampaignFile(c, useMice.getState().mice), `${c.name}.mausritter-adventure.json`, c.name)}
              >
                Файл
              </Button>
              {confirm === c.id ? (
                <Button variant="danger" onClick={() => void useCampaigns.getState().remove(c.id)}>
                  Видалити назавжди
                </Button>
              ) : (
                <Button variant="ghost" onClick={() => setConfirm(c.id)} aria-label={`Видалити ${c.name}`}>
                  ✕
                </Button>
              )}
            </div>
          );
        })}
      </div>
      <div className={s.actions}>
        <Button onClick={() => setCreating(true)}>Нова пригода</Button>
        <Button variant="ghost" onClick={() => fileRef.current?.click()}>
          Відкрити пригоду з файлу
        </Button>
        {fileInput}
      </div>
      <p className={s.hint}>«Файл» — резервна копія пригоди разом із мишенятами: її можна відкрити в іншому браузері чи на іншому пристрої.</p>
      {toast.node}
    </div>
  );
}
