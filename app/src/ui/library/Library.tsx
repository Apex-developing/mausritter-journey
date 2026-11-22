import { useRef, useState } from 'react';
import { generateMouse } from '../../core/character';
import { createRng, randomSeed } from '../../core/rng';
import { PREGENS, instantiatePregen } from '../../data/pregens';
import { backgroundName, kinText } from '../../data/text';
import { haptic } from '../../platform';
import { playersOf, useMice } from '../../state/mice';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { useToast } from '../Toast';
import { readMouseFile } from './fileIO';
import s from './Library.module.css';

/** Бібліотека мишенят і галерея нових героїв (SPEC 6.1). */
export function Library({ onOpen }: { onOpen: (id: string) => void }) {
  const mice = useMice((st) => st.mice);
  const addGenerated = useMice((st) => st.addGenerated);
  const players = playersOf(mice).sort((a, b) => a.name.localeCompare(b.name, 'uk'));
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const add = (g: Parameters<typeof addGenerated>[0]) => {
    haptic('success');
    onOpen(addGenerated(g));
  };

  return (
    <div className={s.page}>
      {players.length > 0 && (
        <section>
          <h2 className={s.h}>Ваші мишенята</h2>
          <div className={s.list}>
            {players.map((m) => (
              <button key={m.id} className={s.mouse} onClick={() => onOpen(m.id)}>
                <Avatar mouse={m} size={48} />
                <span className={s.mouseText}>
                  <span className={s.mouseName}>{m.name}</span>
                  <span className={s.mouseSub}>
                    {kinText(m.kinId).name} · {backgroundName(m.backgroundId)} ·{' '}
                    {m.fallen ? `загинуло: день ${m.fallen.day}, гекс ${m.fallen.hexN}` : `ПЗ ${m.hp.current}/${m.hp.max}`}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className={s.h}>Новий герой</h2>
        <div className={s.gallery}>
          {PREGENS.map((p) => {
            const preview = instantiatePregen(p.id).mouse;
            return (
              <button key={p.id} className={s.pregen} onClick={() => add(instantiatePregen(p.id))}>
                <Avatar mouse={preview} size={64} />
                <span className={s.role}>{p.role}</span>
                <span className={s.pregenName}>{preview.name}</span>
                <span className={s.pregenSub}>{backgroundName(preview.backgroundId)}</span>
                <span className={s.attrs}>
                  СИЛ {preview.str.max} · МОТ {preview.dex.max} · ВОЛ {preview.wil.max} · ПЗ {preview.hp.max}
                </span>
              </button>
            );
          })}
        </div>
        <div className={s.actions}>
          <Button variant="magic" onClick={() => add(generateMouse(createRng(randomSeed())))}>
            Випадкове мишеня за правилами
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => fileRef.current?.click()}>
            Відкрити з файлу
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setBusy(true);
              try {
                add(await readMouseFile(file));
              } catch (err) {
                haptic('error');
                toast.show((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          />
        </div>
      </section>
      {toast.node}
    </div>
  );
}
