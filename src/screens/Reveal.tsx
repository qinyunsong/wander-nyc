import { useEffect, useState } from 'react';
import type { HistoryEntry, Place } from '../lib/types';
import type { RouteName } from '../App';
import { displayName } from '../lib/data';
import { fmtMinutes, reducedMotion } from '../lib/format';
import { Icon, placeIcon } from '../components/Icon';

export function Reveal({ place, entry, favorite, onToggleFav, onRate, onAgain, onGo }: {
  place: Place; entry: HistoryEntry; favorite: boolean;
  onToggleFav: () => void; onRate: (r: 'like' | 'meh') => void; onAgain: () => void; onGo: (r: RouteName) => void;
}) {
  const [shown, setShown] = useState(reducedMotion());
  useEffect(() => { if (!shown) { const t = setTimeout(() => setShown(true), 600); return () => clearTimeout(t); } }, [shown]);
  const n = displayName(place);

  return (
    <main className={`screen reveal ${shown ? 'open' : ''}`}>
      <section className="reveal-hero">
        <div className="reveal-cover" aria-hidden="true"><span>?</span></div>
        <div className="confetti" aria-hidden="true">{Array.from({ length: 10 }).map((_, i) => <i key={i} />)}</div>
        <div className="reveal-title" aria-live="polite">
          <p className="eyebrow">{entry.status === 'arrived' ? '你抵达了' : '提前揭晓'}{entry.mode === 'demo' && <span className="badge">演示</span>}</p>
          <h1>{n.zh}</h1>
          {n.en && <p className="en-name" lang="en">{n.en}</p>}
          <p className="where"><Icon name={placeIcon(place.interests)} size={16} /> {place.region.name} · {place.category}</p>
        </div>
      </section>

      <section className="reveal-body">
        <p className="highlight">{place.highlight}</p>
        <dl className="facts">
          <div><dt><Icon name="pin" size={16} /></dt><dd lang="en">{place.address}</dd></div>
          <div><dt><Icon name="eye" size={16} /></dt><dd>{place.notes}</dd></div>
          <div><dt><Icon name="ticket" size={16} /></dt><dd>{place.cost}</dd></div>
          {entry.routeMinutes != null && <div><dt><Icon name="walk" size={16} /></dt><dd>Google 路线单程约 {fmtMinutes(entry.routeMinutes)}</dd></div>}
        </dl>
        {place.nav.point && !place.nav.entrance && place.nav.placeIdStatus !== 'verified' && <details className="fold"><summary>到达位置说明</summary><p className="fine">{place.nav.point.note}</p></details>}
        <p className="fine">
          开放时间与票价以官方为准
          {place.sourceUrl && <> · <a href={place.sourceUrl} target="_blank" rel="noopener noreferrer">资料来源</a></>}
          {place.mapSearchUrl && <> · <a href={place.mapSearchUrl} target="_blank" rel="noopener noreferrer">Google 地图</a></>}
        </p>

        <div className="reveal-actions">
          <button className={`btn fav ${favorite ? 'on' : ''}`} onClick={onToggleFav} aria-pressed={favorite}>
            <Icon name="heart" /> {favorite ? '已收藏' : '收藏'}
          </button>
          <div className="rate" role="group" aria-label="这次感觉">
            <button className={entry.rating === 'like' ? 'on' : ''} aria-pressed={entry.rating === 'like'} onClick={() => onRate('like')}>喜欢</button>
            <button className={entry.rating === 'meh' ? 'on' : ''} aria-pressed={entry.rating === 'meh'} onClick={() => onRate('meh')}>一般</button>
          </div>
        </div>
        <button className="btn primary big" onClick={onAgain}>再抽一个</button>
        <button className="btn text" onClick={() => onGo('mine')}>查看我的发现</button>
      </section>
    </main>
  );
}
