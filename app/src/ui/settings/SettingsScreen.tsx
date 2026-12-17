import { useEffect, useRef, useState } from 'react';
import { parseBackup, toBackup } from '../../state/backupFile';
import { useCampaigns } from '../../state/campaigns';
import { useMice } from '../../state/mice';
import { useSettings, type AppSettings } from '../../state/settings';
import { Button } from '../Button';
import { saveJsonFile } from '../library/fileIO';
import { useToast } from '../Toast';
import { SupportLink } from '../promo/SupportLink';
import { LegalSheet } from '../menu/LegalSheet';
import s from './SettingsScreen.module.css';

type Opt<K extends keyof AppSettings> = { v: AppSettings[K]; label: string }[];

const DICE: Opt<'dice'> = [
  { v: 'app', label: 'Кидає застосунок' },
  { v: 'physical', label: 'Справжні кубики' },
];
const HINTS: Opt<'hints'> = [
  { v: true, label: 'Показувати' },
  { v: false, label: 'Сховати' },
];
const TEXT: Opt<'textSize'> = [
  { v: 'normal', label: 'Звичайний' },
  { v: 'large', label: 'Великий' },
];
const MOTION: Opt<'motion'> = [
  { v: 'system', label: 'Як у системі' },
  { v: 'reduced', label: 'Менше руху' },
  { v: 'full', label: 'Усі анімації' },
];
const QUALITY: Opt<'quality'> = [
  { v: 'auto', label: 'Автоматично' },
  { v: 'high', label: 'Висока' },
  { v: 'low', label: 'Економна' },
];

/** Перемикач з кількох варіантів одного налаштування. */
function Choice<K extends keyof AppSettings>({ k, options }: { k: K; options: Opt<K> }) {
  const value = useSettings((st) => st[k]);
  const set = useSettings((st) => st.set);
  return (
    <div className={s.group} role="radiogroup">
      {options.map((o) => (
        <button
          key={String(o.v)}
          role="radio"
          aria-checked={value === o.v}
          className={value === o.v ? s.on : ''}
          onClick={() => set({ [k]: o.v } as Partial<AppSettings>)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} МБ`;

/** Скільки місця займають дані й чи браузер обіцяє їх не стирати. */
function useStorageInfo() {
  const [info, setInfo] = useState<{ usage?: number; quota?: number; persisted?: boolean }>({});
  useEffect(() => {
    void (async () => {
      try {
        const est = await navigator.storage?.estimate();
        const persisted = await navigator.storage?.persisted?.();
        setInfo({ usage: est?.usage, quota: est?.quota, persisted });
      } catch {
        /* браузер не каже — не показуємо */
      }
    })();
  }, []);
  return info;
}

/** Налаштування (SPEC 8.4): гра, вигляд, дані, про застосунок — усе в одному місці. */
export function SettingsScreen() {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const storage = useStorageInfo();
  const [legal, setLegal] = useState(false);
  const campaignCount = useCampaigns((st) => Object.keys(st.campaigns).length);
  const mouseCount = useMice((st) => Object.keys(st.mice).length);

  const backup = () => {
    const date = new Date().toISOString().slice(0, 10);
    void saveJsonFile(
      toBackup(useCampaigns.getState().campaigns, useMice.getState().mice),
      `mausritter-journey-${date}.backup.json`,
      'Резервна копія Mausritter Journey',
    );
  };

  const restore = async (file: File) => {
    try {
      const cs = useCampaigns.getState();
      const ms = useMice.getState();
      const r = parseBackup(await file.text(), { campaigns: new Set(Object.keys(cs.campaigns)), mice: new Set(Object.keys(ms.mice)) });
      const keepActive = cs.activeId;
      for (const m of r.mice) ms.addMouse(m);
      for (const c of r.campaigns) cs.add(c);
      // add() робить пригоду активною; після відновлення лишаємо ту, у яку грали.
      if (keepActive) cs.select(keepActive);
      const added = `Додано пригод: ${r.campaigns.length}, мишенят: ${r.mice.length}`;
      toast.show(r.skipped ? `${added}. Уже були на пристрої — пропущено ${r.skipped}.` : `${added}.`);
    } catch (e) {
      toast.show((e as Error).message);
    }
  };

  return (
    <div className={s.page}>
      <section className={s.section}>
        <h3 className={s.h}>Гра</h3>
        <p className={s.label}>Кубики в нових пригодах</p>
        <Choice k="dice" options={DICE} />
        <p className={s.note}>«Справжні кубики» — застосунок питає результат замість кидка. У кожній пригоді можна змінити окремо.</p>
        <p className={s.label}>Підказки «Що далі?»</p>
        <Choice k="hints" options={HINTS} />
        <p className={s.note}>У грі без Майстра над панеллю дій — одна порада, що робити зараз: поїсти, дослідити гекс чи йти за чуткою.</p>
      </section>

      <section className={s.section}>
        <h3 className={s.h}>Вигляд</h3>
        <p className={s.label}>Розмір тексту</p>
        <Choice k="textSize" options={TEXT} />
        <p className={s.label}>Рух</p>
        <Choice k="motion" options={MOTION} />
        <p className={s.note}>«Менше руху» вимикає погоду, туман, сезонні частинки й довгі переходи — зміни стають миттєвими.</p>
        <p className={s.label}>Якість мапи</p>
        <Choice k="quality" options={QUALITY} />
        <p className={s.note}>Автоматично: якщо мапа гальмує (менше 45 кадрів за секунду), застосунок сам прибирає частинки, а потім шейдер туману.</p>
      </section>

      <section className={s.section}>
        <h3 className={s.h}>Дані</h3>
        <p className={s.note}>
          Усе зберігається лише на цьому пристрої: пригод {campaignCount}, мишенят {mouseCount}
          {storage.usage !== undefined && ` · зайнято ${mb(storage.usage)}`}
          {storage.persisted === false && ' · браузер може стерти дані, якщо забракне місця — робіть резервні копії'}.
        </p>
        <div className={s.row}>
          <Button onClick={backup} disabled={!campaignCount && !mouseCount}>
            Зберегти резервну копію
          </Button>
          <Button variant="ghost" onClick={() => fileRef.current?.click()}>
            Відновити з файлу
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void restore(f);
            }}
          />
        </div>
        <p className={s.note}>Відновлення лише додає: пригоди й мишенята, що вже є на пристрої, не перезаписуються. Так само відкривається й файл однієї пригоди.</p>
      </section>

      <section className={s.section}>
        <h3 className={s.h}>Про застосунок</h3>
        <p className={s.note}>
          Mausritter Journey — безкоштовний помічник для настільної рольової гри Mausritter: листи мишенят, мапа гексів, оракул для соло й режим
          Майстра. Працює без мережі.
        </p>
        <div className={s.row}>
          <Button variant="ghost" onClick={() => setLegal(true)}>
            Ліцензія Mausritter і права
          </Button>
        </div>
        <SupportLink className={s.support} />
        <p className={s.note} lang="en">
          Made by Sergii Trynchuk / Apex-Developing 2026
        </p>
      </section>
      <LegalSheet open={legal} onClose={() => setLegal(false)} />
      {toast.node}
    </div>
  );
}
