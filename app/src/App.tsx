import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { useMice } from './state/mice';
import { useCampaigns } from './state/campaigns';
import { Library } from './ui/library/Library';
import { CharacterSheet } from './ui/sheet/CharacterSheet';
import { takeMouseFromHash } from './ui/library/share';
import { useToast } from './ui/Toast';
import { reducedMotion, useSettings } from './state/settings';
import { SettingsScreen } from './ui/settings/SettingsScreen';
import { GuideScreen } from './ui/guide/GuideScreen';
import { MainMenu, type MenuTarget } from './ui/menu/MainMenu';
import { lastCampaign } from './ui/menu/lastCampaign';
import { NavContext } from './ui/navContext';
import { onBack } from './platform';
import s from './App.module.css';

// PixiJS важить ~350 КБ — вантажимо лише при відкритті мапи.
const CampaignScreen = lazy(() => import('./ui/campaign/CampaignScreen').then((m) => ({ default: m.CampaignScreen })));
const Adventures = lazy(() => import('./ui/campaign/Adventures').then((m) => ({ default: m.Adventures })));

type Screen = 'menu' | 'game' | 'library' | 'sheet' | 'adventures' | 'new' | 'settings' | 'guide';

/** Заголовки підекранів; гра й меню мають власну верхню смугу. */
const TITLES: Partial<Record<Screen, string>> = {
  library: 'Мишенята',
  sheet: 'Лист мишеняти',
  adventures: 'Мої пригоди',
  new: 'Нова пригода',
  settings: 'Налаштування',
  guide: 'Як грати соло',
};

/** Куди веде «Назад»: лист — до бібліотеки, решта — у меню. */
const parentOf = (sc: Screen): Screen => (sc === 'sheet' ? 'library' : 'menu');

export default function App() {
  const hydrated = useMice((st) => st.hydrated);
  const activeId = useMice((st) => st.activeId);
  const active = useMice((st) => (st.activeId ? st.mice[st.activeId] : undefined));
  const [screen, setScreen] = useState<Screen>('menu');
  const toast = useToast();
  const motion = useSettings((st) => st.motion);

  useEffect(() => {
    void useSettings.getState().load();
    void useCampaigns.getState().hydrate();
    void useMice
      .getState()
      .hydrate()
      .then(() => {
        if (importFromHash()) setScreen('sheet');
      });
    // Посилання відкрили, коли застосунок уже запущений (PWA, та сама вкладка).
    const onHash = () => {
      if (importFromHash()) setScreen('sheet');
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Системне «Назад» (Telegram, Android, браузер) веде на рівень вище, а з меню — нікуди.
  useEffect(() => {
    if (screen === 'menu') return;
    return onBack(() => setScreen(parentOf(screen)));
  }, [screen]);

  /** Мишеня з посилання (#m=…): імпортуємо і робимо активним. */
  function importFromHash(): boolean {
    try {
      const shared = takeMouseFromHash();
      if (!shared) return false;
      useMice.getState().addGenerated(shared);
      toast.show(`${shared.mouse.name} приєднується до вас`);
      return true;
    } catch (e) {
      toast.show((e as Error).message);
      return false;
    }
  }

  const openMouse = (id: string) => {
    useMice.getState().select(id);
    setScreen('sheet');
  };

  const go = (t: MenuTarget) => {
    if (t === 'continue') {
      const cs = useCampaigns.getState();
      const last = lastCampaign(cs.campaigns, cs.activeId);
      if (last) cs.select(last.id);
      setScreen('game');
    } else setScreen(t);
  };

  const nav = useMemo(() => ({ menu: () => setScreen('menu') }), []);
  const title = TITLES[screen];

  return (
    <MotionConfig reducedMotion={reducedMotion({ motion }) ? 'always' : 'never'}>
      <NavContext.Provider value={nav}>
        <div className={`${s.app} ${title ? s.withHeader : ''}`}>
          {title && (
            <header className={s.header}>
              <button className={s.back} onClick={() => setScreen(parentOf(screen))} aria-label="Назад">
                ←
              </button>
              <h1 className={s.title}>{title}</h1>
            </header>
          )}

          <main className={s.main}>
            {!hydrated ? null : screen === 'menu' ? (
              <MainMenu onGo={go} />
            ) : screen === 'settings' ? (
              <SettingsScreen />
            ) : screen === 'guide' ? (
              <GuideScreen />
            ) : screen === 'library' || (screen === 'sheet' && !active) ? (
              <Library onOpen={openMouse} />
            ) : screen === 'sheet' && active ? (
              <CharacterSheet key={activeId} mouse={active} onDeleted={() => setScreen('library')} />
            ) : screen === 'adventures' || screen === 'new' ? (
              <Suspense fallback={<div className={s.loading}>Кидаємо кістки на світ…</div>}>
                <Adventures
                  key={screen}
                  startCreating={screen === 'new'}
                  onExit={() => setScreen('menu')}
                  onOpen={() => setScreen('game')}
                />
              </Suspense>
            ) : (
              <Suspense fallback={<div className={s.loading}>Розгортаємо мапу…</div>}>
                <CampaignScreen onNoCampaign={() => setScreen('new')} />
              </Suspense>
            )}
          </main>

          {toast.node}
        </div>
      </NavContext.Provider>
    </MotionConfig>
  );
}
