import { portraitUrl } from '../assets/manifest';
import type { Mouse } from '../core/model';

/** Колір хутра для заглушки портрета — поки немає фото ваших мініатюр. */
const COAT_FILL: Record<string, string> = {
  'coat.chocolate': '#6b4226',
  'coat.black': '#2b2522',
  'coat.white': '#efe8da',
  'coat.tan': '#a7774a',
  'coat.grey': '#8b8a86',
  'coat.blue': '#7f8fa3',
};

export function Avatar({ mouse, size = 56 }: { mouse: Pick<Mouse, 'name' | 'coatId' | 'portrait'>; size?: number }) {
  // Фото пофарбованої мініатюри, якщо вже є в маніфесті (SPEC 9).
  const url = portraitUrl(mouse.portrait, size <= 64);
  if (url) {
    return (
      <img
        src={url}
        alt={mouse.name}
        width={size}
        height={size}
        style={{ borderRadius: '50%', objectFit: 'cover', background: '#2a3758', border: '2.5px solid #3a2a1e' }}
      />
    );
  }
  const fill = COAT_FILL[mouse.coatId ?? ''] ?? '#a7774a';
  const light = mouse.coatId === 'coat.white';
  const initial = mouse.name.trim().charAt(0).toUpperCase() || '?';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={mouse.name}>
      <circle cx="18" cy="16" r="11" fill={fill} stroke="#3a2a1e" strokeWidth="2.5" />
      <circle cx="46" cy="16" r="11" fill={fill} stroke="#3a2a1e" strokeWidth="2.5" />
      <circle cx="18" cy="16" r="5.5" fill="#e7a9a0" />
      <circle cx="46" cy="16" r="5.5" fill="#e7a9a0" />
      <circle cx="32" cy="36" r="24" fill={fill} stroke="#3a2a1e" strokeWidth="2.5" />
      <text
        x="32"
        y="45"
        textAnchor="middle"
        fontFamily="Kurale, serif"
        fontSize="26"
        fill={light ? '#3a2a1e' : '#f2e6c9'}
      >
        {initial}
      </text>
    </svg>
  );
}
