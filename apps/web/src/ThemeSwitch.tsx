import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemePref } from './theme';
import { Segmented } from './ui';

const ORDER: ThemePref[] = ['system', 'light', 'dark'];
const ICON = { system: Monitor, light: Sun, dark: Moon };
const LABEL = { system: 'Match system', light: 'Light', dark: 'Dark' };

/** Compact: one icon button that cycles system → light → dark. Full: a three-way segmented control. */
export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const { pref, set } = useTheme();
  if (!compact) return <Segmented value={pref} onChange={set} options={ORDER.map((p) => {
    const I = ICON[p]; return [p, <span className="inline-flex items-center gap-1.5"><I size={14} />{LABEL[p]}</span>] as const;
  })} />;
  const I = ICON[pref], next = ORDER[(ORDER.indexOf(pref) + 1) % 3];
  return (
    <button onClick={() => set(next)} title={`Theme: ${LABEL[pref]}`} aria-label={`Theme: ${LABEL[pref]}. Switch to ${LABEL[next]}`}
      className="press grid place-items-center h-9 w-9 rounded-full text-ink-2 hover:bg-sunken hover:text-ink">
      <I size={17} />
    </button>
  );
}
