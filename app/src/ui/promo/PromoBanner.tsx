import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { ExternalLink } from '../ExternalLink';
import { initials, PROJECTS, startIndex, visibleProjects, wrapIndex, type PromoProject } from './promo';
import s from './PromoBanner.module.css';

const NEXT_KEY = 'mr.promo.next';
/** Праворуч від меню є місце лише на широкому й не надто низькому екрані. */
const WIDE_QUERY = '(min-width: 1024px) and (min-height: 600px)';

function readNext(): string | null {
  try {
    return localStorage.getItem(NEXT_KEY);
  } catch {
    return null;
  }
}

function writeNext(i: number) {
  try {
    localStorage.setItem(NEXT_KEY, String(i));
  } catch {
    /* приватний режим — наступного разу почнемо випадково */
  }
}

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
  );
}

/** Сталий відтінок заглушки з ідентифікатора, щоб кожен проєкт мав свій колір. */
function hue(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function Cover({ project, className }: { project: PromoProject; className: string }) {
  if (project.cover) {
    return <img className={className} src={`${import.meta.env.BASE_URL}promo/${project.cover}`} alt="" loading="lazy" draggable={false} />;
  }
  const h = hue(project.id);
  return (
    <span className={`${className} ${s.placeholder}`} style={{ background: `linear-gradient(135deg, hsl(${h} 35% 38%), hsl(${(h + 40) % 360} 40% 22%))` }} aria-hidden>
      {initials(project.title)}
    </span>
  );
}

/**
 * «Інші мої ігри»: по одному проєкту автора на кожен візит до меню, по черзі.
 * На широкому екрані — картка праворуч від меню, на вужчому — смужка в низу меню.
 */
export function PromoBanner() {
  const projects = useMemo(() => visibleProjects(PROJECTS, import.meta.env.DEV), []);
  const n = projects.length;
  const [start] = useState(() => startIndex(readNext(), n));
  const [i, setI] = useState(start);
  const wide = useMediaQuery(WIDE_QUERY);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  // Наступний візит покаже наступний проєкт. Запис однаковий при повторному запуску ефекту.
  useEffect(() => {
    if (n > 1) writeNext(wrapIndex(start + 1, n));
  }, [start, n]);

  if (!n) return null;
  const project = projects[wrapIndex(i, n)]!;
  const go = (d: number) => setI((k) => wrapIndex(k + d, n));

  const onPointerDown = (e: PointerEvent) => {
    swipe.current = { x: e.clientX, y: e.clientY };
    swiped.current = false;
  };
  const onPointerUp = (e: PointerEvent) => {
    const from = swipe.current;
    swipe.current = null;
    if (!from || n < 2) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped.current = true;
      go(dx < 0 ? 1 : -1);
    }
  };

  return (
    <section className={wide ? s.wide : s.strip} aria-label="Інші мої ігри">
      <span className={s.kicker}>Інші мої ігри</span>
      <div
        className={s.swipe}
        aria-live="polite"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (swipe.current = null)}
        onClickCapture={(e) => {
          // Після свайпу не відкриваємо посилання, на якому палець почав рух.
          if (swiped.current) {
            swiped.current = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        <ExternalLink key={project.id} href={project.url} className={s.card} draggable={false}>
          <Cover project={project} className={s.cover} />
          <span className={s.text} lang={project.lang ?? 'uk'}>
            <span className={s.title}>{project.title}</span>
            <span className={s.tagline}>{project.tagline}</span>
          </span>
          <span className={s.cta}>{wide ? 'На itch ↗' : '↗'}</span>
        </ExternalLink>
      </div>
      {n > 1 && (
        <div className={s.nav}>
          <button className={s.arrow} onClick={() => go(-1)} aria-label="Попередній проєкт">
            ‹
          </button>
          {projects.map((p, k) => (
            <button
              key={p.id}
              className={s.dot}
              onClick={() => setI(k)}
              aria-label={`Проєкт ${k + 1} з ${n}: ${p.title}`}
              aria-current={k === wrapIndex(i, n) ? 'true' : undefined}
            />
          ))}
          <button className={s.arrow} onClick={() => go(1)} aria-label="Наступний проєкт">
            ›
          </button>
        </div>
      )}
    </section>
  );
}
