import type { Minutes } from '../lib/types';

/**
 * 原创主视觉：纽约街角 + 公园 + 长椅 + 一条弯曲的步行线 + 带问号的目的地。
 * 纯装饰：路线随所选时长变长，只是视觉反馈，不代表真实地图、方向或距离。
 * state = 'drawing' 时（真实请求进行中）路线流动、问号翻转；请求结束即停止，不额外等待。
 */
const ENDS: Record<Minutes, { x: number; y: number }> = {
  15: { x: 150, y: 132 },
  30: { x: 206, y: 110 },
  45: { x: 254, y: 92 },
  60: { x: 298, y: 76 },
};

function routePath(m: Minutes) {
  const e = ENDS[m];
  const sx = 60, sy = 196;
  // 两段柔和的 S 形曲线；终点越远，弯得越多
  const mx = (sx + e.x) / 2, my = (sy + e.y) / 2 + 10;
  return `M${sx} ${sy} C ${sx + 40} ${sy - 4}, ${mx - 30} ${my + 34}, ${mx} ${my} S ${e.x - 30} ${e.y + 34}, ${e.x} ${e.y + 6}`;
}

export function WalkHero({ minutes, state = 'idle', compact = false }: { minutes: Minutes; state?: 'idle' | 'drawing'; compact?: boolean }) {
  const end = ENDS[minutes];
  const d = routePath(minutes);
  return (
    <div className={`hero-art ${compact ? 'compact' : ''} ${state}`} role="img" aria-label="装饰插画：街角、公园和一条通往问号目的地的步行线（不是真实地图）">
      <svg viewBox="0 0 360 320" preserveAspectRatio="xMidYMax slice">
        <defs>
          <mask id="route-reveal">
            <path key={`m${minutes}`} className="route-mask" d={d} pathLength={1} fill="none" stroke="#fff" strokeWidth="12" strokeLinecap="round" />
          </mask>
        </defs>
        <rect width="360" height="320" fill="#6B89B6" />
        {/* 画面上方多留一段天空：屏幕较高时从上方裁切，横向不裁掉起点和终点 */}
        <g fill="#F0D58D">
          <circle cx="292" cy="40" r="2.5" /><circle cx="70" cy="28" r="2" /><circle cx="210" cy="18" r="2" /><circle cx="150" cy="58" r="1.6" />
        </g>
        <path d="M262 46a16 16 0 1020 22 13 13 0 01-20-22z" fill="#F0D58D" stroke="#2E4263" strokeWidth="2" strokeLinejoin="round" />
        <g transform="translate(0 90)">
        {/* 思考气泡般的云 */}
        <path d="M34 54c-10-22 14-36 30-26 6-18 34-20 44-4 14-10 36-2 34 16 16 2 18 26 2 30-4 14-24 16-34 8-10 12-34 12-42 0-18 6-36-6-34-24z" fill="#C9D6EA" opacity=".9" />
        <circle cx="168" cy="84" r="6" fill="#C9D6EA" opacity=".9" />
        <circle cx="180" cy="96" r="3.5" fill="#C9D6EA" opacity=".9" />
        {/* 远处楼群 */}
        <g fill="#5A77A6" stroke="#2E4263" strokeWidth="2.2" strokeLinejoin="round">
          <path d="M226 150V58h26v92" />
          <path d="M252 150V36l14-12 14 12v114" />
          <path d="M280 150V70h30v80" />
          <path d="M310 150V92h40v58" />
        </g>
        <g fill="#F0D58D">
          <rect x="232" y="68" width="5" height="7" rx="1" /><rect x="242" y="68" width="5" height="7" rx="1" /><rect x="232" y="88" width="5" height="7" rx="1" />
          <rect x="260" y="48" width="5" height="7" rx="1" /><rect x="268" y="66" width="5" height="7" rx="1" /><rect x="260" y="86" width="5" height="7" rx="1" />
          <rect x="288" y="82" width="5" height="7" rx="1" /><rect x="298" y="100" width="5" height="7" rx="1" /><rect x="320" y="104" width="5" height="7" rx="1" /><rect x="334" y="104" width="5" height="7" rx="1" />
        </g>
        {/* 地面与草地 */}
        <path d="M0 160c60-14 120-10 180 0s120 12 180-2v72H0z" fill="#86A2CB" />
        <path d="M0 196c50-10 90-6 140 2s110 6 220-6v38H0z" fill="#9DB4D6" />
        {/* 树 */}
        <g stroke="#2E4263" strokeWidth="2.2" strokeLinejoin="round">
          <path d="M100 168v-16" fill="none" />
          <circle cx="100" cy="140" r="16" fill="#9CC9B9" />
          <path d="M70 174v-12" fill="none" />
          <circle cx="70" cy="152" r="11" fill="#B6D8C9" />
        </g>
        {/* 长椅 */}
        <g stroke="#2E4263" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="150" y="176" width="46" height="8" rx="3" fill="#E8947D" />
          <rect x="152" y="166" width="42" height="6" rx="3" fill="#E8947D" />
          <path d="M156 184v10M190 184v10" fill="none" />
        </g>
        {/* 路灯 */}
        <g stroke="#2E4263" strokeWidth="2.2" strokeLinecap="round" fill="none">
          <path d="M214 196v-46M214 150h10" />
          <circle cx="226" cy="153" r="4" fill="#F0D58D" />
        </g>
        {/* 小烟花 / 惊喜点缀 */}
        <g className="sparks" stroke="#F0D58D" strokeWidth="2" strokeLinecap="round">
          <path d="M318 22v8M318 38v8M306 34h8M322 34h8M310 26l4 4M326 42l-4-4M326 26l-4 4M310 42l4-4" />
          <path d="M190 36v6M190 48v6M182 45h6M194 45h6" />
        </g>
        {/* 步行线：底层虚线 + 遮罩逐渐展开 */}
        <g mask="url(#route-reveal)">
          <path key={`r${minutes}`} className="route" d={d} fill="none" stroke="#FFFDF7" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 10" />
        </g>
        {/* 起点 */}
        <circle cx="60" cy="196" r="7" fill="#2E4263" stroke="#FFFDF7" strokeWidth="3" />
        {/* 目的地问号 */}
        <g key={`p${minutes}`} className="dest" transform={`translate(${end.x} ${end.y})`}>
          <g className="dest-inner">
            <path d="M0 6c-9-10-16-16-16-25a16 16 0 0132 0c0 9-7 15-16 25z" fill="#E8947D" stroke="#2E4263" strokeWidth="2.2" strokeLinejoin="round" />
            <text x="0" y="-12" textAnchor="middle" fontSize="18" fontWeight="800" fill="#2E4263" fontFamily="system-ui, sans-serif">?</text>
          </g>
        </g>
        </g>
      </svg>
    </div>
  );
}
