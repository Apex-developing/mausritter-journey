import { useCallback, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import s from './Toast.module.css';

/** Коротке повідомлення внизу екрана: «Смолоскипи згоріли», «Немає місця». */
export function useToast() {
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const timer = useRef(0);
  const show = useCallback((text: string) => {
    window.clearTimeout(timer.current);
    setToast({ text, key: Date.now() });
    timer.current = window.setTimeout(() => setToast(null), 2000);
  }, []);
  const node = (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.key}
          className={s.toast}
          role="status"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
        >
          {toast.text}
        </motion.div>
      )}
    </AnimatePresence>
  );
  return { show, node };
}
