import { useState } from 'react';
import type { HistoryEntry, Place } from '../lib/types';
import type { RouteName } from '../App';
import { displayName } from '../lib/data';
import { fmtDate } from '../lib/format';
import { Modal } from '../components/Modal';
import { Icon, placeIcon } from '../components/Icon';
import { storage } from '../lib/storage';

const STATUS: Record<HistoryEntry['status'], string> = { arrived: '已到达', revealed_early: '提前揭晓', ended: '未完成' };

export function Mine({ places, history, favorites, setFavorites, setHistory, onGo }: {
  places: Place[]; history: HistoryEntry[]; favorites: string[];
  setFavorites: (f: string[]) => void; setHistory: (h: HistoryEntry[]) => void; onGo: (r: RouteName) => void;
}) {
  const [tab, setTab] = useState<'history' | 'fav'>('history');
  const [confirmClear, setConfirmClear] = useState(false);
  const byId = new Map(places.map((p) => [p.id, p]));
  const favPlaces = favorites.map((id) => byId.get(id)).filter(Boolean) as Place[];

  return (
    <main className="screen mine">
      <header className="screen-head"><h1>我的发现</h1></header>
      <p className="fine">仅保存在本浏览器，暂不跨设备同步。</p>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'history'} className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>已探索 {history.length}</button>
        <button role="tab" aria-selected={tab === 'fav'} className={tab === 'fav' ? 'on' : ''} onClick={() => setTab('fav')}>收藏 {favPlaces.length}</button>
      </div>

      {tab === 'history' && (
        history.length === 0 ? <div className="empty">还没有探索记录。<button className="link" onClick={() => onGo('home')}>去抽一个</button></div> : (
          <ul className="plain-list">
            {history.map((h) => {
              const p = byId.get(h.placeId);
              const hidden = h.status === 'ended';
              const n = p ? displayName(p) : { zh: h.placeId, en: null };
              return (
                <li key={h.key} className="li">
                  <span className={`row-icon ${hidden ? '' : 'ok'}`}>{hidden ? <b>?</b> : <Icon name={p ? placeIcon(p.interests) : 'sparkle'} size={18} />}</span>
                  <div className="li-main">
                    <b>{hidden ? '未揭晓的神秘地点' : n.zh}</b>
                    {!hidden && n.en && <span className="en" lang="en"> {n.en}</span>}
                    <div className="meta">
                      {fmtDate(h.at)} · 单程 {h.minutes} 分钟 · {STATUS[h.status]}
                      {h.mode === 'demo' && <span className="badge">演示</span>}
                      {h.rating && <span className="badge plain">{h.rating === 'like' ? '喜欢' : '一般'}</span>}
                    </div>
                  </div>
                  {!hidden && p && (
                    <button className={`icon-btn ${favorites.includes(p.id) ? 'on' : ''}`} aria-label={favorites.includes(p.id) ? '取消收藏' : '收藏'} aria-pressed={favorites.includes(p.id)} onClick={() => setFavorites(favorites.includes(p.id) ? favorites.filter((f) => f !== p.id) : [p.id, ...favorites])}>
                      <Icon name="heart" size={22} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )
      )}

      {tab === 'fav' && (
        favPlaces.length === 0 ? <div className="empty">还没有收藏。揭晓后点“收藏”就会出现在这里。</div> : (
          <ul className="plain-list">
            {favPlaces.map((p) => (
              <li key={p.id} className="li">
                <span className="row-icon ok"><Icon name={placeIcon(p.interests)} size={18} /></span>
                <div className="li-main">
                  <b>{displayName(p).zh}</b>{displayName(p).en && <span className="en" lang="en"> {displayName(p).en}</span>}
                  <div className="meta">{p.highlight}</div>
                  <div className="meta" lang="en">{p.address}</div>
                </div>
                <button className="icon-btn on" aria-label="取消收藏" aria-pressed={true} onClick={() => setFavorites(favorites.filter((f) => f !== p.id))}><Icon name="heart" size={22} /></button>
              </li>
            ))}
          </ul>
        )
      )}

      {(history.length > 0 || favorites.length > 0) && (
        <p className="center"><button className="link danger" onClick={() => setConfirmClear(true)}>清除本浏览器的记录</button></p>
      )}
      {confirmClear && (
        <Modal title="清除所有记录和收藏？" onClose={() => setConfirmClear(false)} actions={<><button className="btn quiet" onClick={() => setConfirmClear(false)}>取消</button><button className="btn primary danger" onClick={() => { storage.clearUserData(); setHistory([]); setFavorites([]); setConfirmClear(false); }}>清除</button></>}>
          <p>此操作无法撤销。地点核对结果不会被清除。</p>
        </Modal>
      )}
    </main>
  );
}
