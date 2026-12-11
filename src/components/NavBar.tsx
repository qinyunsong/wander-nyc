import type { RouteName } from '../App';
import { Icon, type IconName } from './Icon';

export function NavBar({ route, onGo, hasSession }: { route: RouteName; onGo: (r: RouteName) => void; hasSession: boolean }) {
  const items: Array<[RouteName, string, IconName]> = [
    ['home', '出发', 'home'],
    ['mine', '我的发现', 'heart'],
    ['catalog', '地点目录', 'list'],
    ['about', '说明', 'info'],
  ];
  const active = (r: RouteName) => route === r || (r === 'home' && route === 'setup') || (r === 'mine' && route === 'reveal');
  return (
    <nav className="navbar" aria-label="主导航">
      {hasSession && <button className="nav-resume" onClick={() => onGo('explore')}><Icon name="walk" size={18} /> 继续当前探索</button>}
      <div className="nav-inner">
        <button className="nav-brand" onClick={() => onGo('home')}><span className="brand-mark small" aria-hidden="true">?</span>Wander NYC</button>
        <div className="nav-items">
          {items.map(([r, label, ic]) => (
            <button key={r} className={active(r) ? 'active' : ''} onClick={() => onGo(r)} aria-current={active(r) ? 'page' : undefined}>
              <Icon name={ic} size={22} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
    </nav>
  );
}
