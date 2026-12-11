import type { DrawSettings, Minutes } from '../lib/types';
import type { RouteName } from '../App';
import { DurationPicker } from '../components/DurationPicker';
import { WalkHero } from '../components/WalkHero';
import { Icon } from '../components/Icon';

export function Home({ onStartReal, onStartDemo, settings, setSettings }: {
  onStartReal: (m?: Minutes) => void;
  onStartDemo: (m?: Minutes) => void;
  settings: DrawSettings;
  setSettings: (s: DrawSettings) => void;
  onGo: (r: RouteName) => void;
}) {
  return (
    <main className="screen home">
      <header className="brand">
        <span className="brand-mark" aria-hidden="true">?</span>
        <div>
          <h1>Wander NYC</h1>
          <p>走一段，遇见一点意外。</p>
        </div>
      </header>

      <WalkHero minutes={settings.minutes} />

      <section className="home-controls">
        <DurationPicker value={settings.minutes} onChange={(m) => setSettings({ ...settings, minutes: m })} label="走多久？" />
        <button className="btn primary big" onClick={() => onStartReal()}>
          <Icon name="pin" /> 从我的位置出发
        </button>
        <button className="btn text demo-entry" onClick={() => onStartDemo()}>
          从哥大体验 <span className="badge">演示</span>
        </button>
      </section>
    </main>
  );
}
