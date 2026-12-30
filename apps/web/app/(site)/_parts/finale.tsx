'use client';

import { useSeen } from '../../../ui/motion';

/** Several requests set off, meet in one line and leave as results. */
export function Finale() {
  const { ref, visible } = useSeen<HTMLDivElement>();
  const lines = [
    'M0 24 C260 24 300 76 520 76 L680 76 C900 76 940 24 1200 24',
    'M0 76 L1200 76',
    'M0 128 C260 128 300 76 520 76 L680 76 C900 76 940 128 1200 128',
  ];
  return (
    <div className="finale" ref={ref} aria-hidden="true">
      <svg viewBox="0 0 1200 152" preserveAspectRatio="xMidYMid slice" fill="none" stroke="#fff">
        {lines.map((d, i) => (
          <g key={d}>
            <path d={d} strokeWidth="1.5" strokeOpacity=".38" strokeDasharray="6 8" />
            {visible && (
              <circle r="5" fill="#fff" stroke="none">
                <animateMotion
                  dur="4.8s"
                  begin={`${i * 1.35}s`}
                  repeatCount="indefinite"
                  path={d}
                  calcMode="spline"
                  keyTimes="0;1"
                  keySplines=".45 0 .55 1"
                />
              </circle>
            )}
          </g>
        ))}
        {[520, 600, 680].map((x) => (
          <circle key={x} cx={x} cy="76" r="13" fill="#1d55e6" strokeWidth="4" />
        ))}
      </svg>
    </div>
  );
}
