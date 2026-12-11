import { useEffect, useRef, useState } from 'react';

/** 无 Google 连接时的“示意演示”：抽象图形，不是地图，也不代表真实街道或方向。 */
export function DemoMap({ progress }: { progress: number }) {
  const pathRef = useRef<SVGPathElement>(null);
  const [dot, setDot] = useState({ x: 30, y: 170 });
  useEffect(() => {
    const p = pathRef.current;
    if (!p) return;
    const pt = p.getPointAtLength(p.getTotalLength() * Math.min(1, Math.max(0, progress)));
    setDot({ x: pt.x, y: pt.y });
  }, [progress]);
  return (
    <div className="map-wrap demo-map" role="img" aria-label="示意图：演示进度，不是真实地图或路线">
      <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid meet">
        <defs>
          <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="currentColor" strokeOpacity=".08" /></pattern>
        </defs>
        <rect width="320" height="200" fill="url(#grid)" />
        <path ref={pathRef} d="M30 170 C 90 170, 80 110, 140 110 S 200 60, 250 70 S 290 40, 290 30" fill="none" stroke="#2E4263" strokeWidth="4" strokeDasharray="2 9" strokeLinecap="round" />
        <circle cx="30" cy="170" r="6" fill="#2E4263" />
        <text x="40" y="190" fontSize="10" fill="#5A6B86">哥大</text>
        <g transform="translate(290 30)"><circle r="13" fill="#E8947D" stroke="#2E4263" strokeWidth="2" /><text y="5" textAnchor="middle" fontSize="15" fontWeight="700" fill="#2E4263">?</text></g>
        <circle cx={dot.x} cy={dot.y} r="7" fill="#6B89B6" stroke="#FFFDF7" strokeWidth="3" />
      </svg>
    </div>
  );
}
