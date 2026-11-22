import { SoloGuide } from './SoloGuide';

/** Шпаргалка як окремий екран із головного меню. */
export function GuideScreen() {
  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '8px 16px calc(32px + var(--safe-bottom))', maxWidth: 640, margin: '0 auto' }}>
      <SoloGuide />
    </div>
  );
}
