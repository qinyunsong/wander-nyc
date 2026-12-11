import type { Minutes } from '../lib/types';

const MINUTES: Minutes[] = [15, 30, 45, 60];

/** 一行紧凑的四档时长选择（单程） */
export function DurationPicker({ value, onChange, label }: { value: Minutes; onChange: (m: Minutes) => void; label: string }) {
  return (
    <div className="duration">
      <div className="field-label">
        <span>{label}</span>
        <span className="muted">单程 · 分钟</span>
      </div>
      <div className="seg" role="radiogroup" aria-label="单程步行时长（分钟）">
        {MINUTES.map((m) => (
          <button key={m} role="radio" aria-checked={value === m} className={value === m ? 'on' : ''} onClick={() => onChange(m)}>
            {m}
          </button>
        ))}
      </div>
    </div>
  );
}
