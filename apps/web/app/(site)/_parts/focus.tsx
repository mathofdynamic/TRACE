import type { ReactNode } from 'react';
import { LangSwitch } from '../../../ui/preferences';
import { Logo } from './chrome';

/** One thing to do on the left, the mark doing its work on the right. */
export function Focus({ children }: { children: ReactNode }) {
  return (
    <main className="focus">
      <div className="focus-main">
        <div className="focus-top">
          <Logo href="/" />
          <LangSwitch className="btn plain sm" />
        </div>
        <div className="focus-card">{children}</div>
      </div>
      <div className="focus-side" aria-hidden="true">
        <div className="panel">
          <svg
            className="bigtrace"
            viewBox="0 0 48 48"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              strokeWidth="3.4"
              strokeOpacity=".95"
              d="M14 14 5.5 24 14 34M34 14 42.5 24 34 34"
            />
            <path strokeWidth="2.4" strokeOpacity=".5" d="M24 13.6v6.800M24 27.600V34.400" />
            {[10, 24, 38].map((y, i) => (
              <circle key={y} cx="24" cy={y} r="3.600" strokeWidth="2.800">
                <animate
                  attributeName="fill"
                  values="rgba(255,255,255,0);rgba(255,255,255,0);#fff;rgba(255,255,255,0);rgba(255,255,255,0)"
                  keyTimes={`0;${0.12 + i * 0.24};${0.2 + i * 0.24};${0.34 + i * 0.24};1`}
                  dur="4s"
                  repeatCount="indefinite"
                />
              </circle>
            ))}
          </svg>
        </div>
      </div>
    </main>
  );
}
