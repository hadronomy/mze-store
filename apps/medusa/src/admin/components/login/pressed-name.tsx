import lockup from "@mze-store/design-tokens/brand/lockup.svg";
import type { ReactNode } from "react";

/**
 * The name from the logo, pressed into the page.
 *
 * The letters have no colour of their own: a shadow inside the upper edge and light on the lower one
 * draw them. Each line has its own press, because the thin one is almost all edge and would be darker.
 */
export const PressedName = (): ReactNode => (
  <svg className="login-name" viewBox="-3 207 198.44 64" role="img" aria-label="MIZONA ECOLÓGICA">
    {(["mizona", "ecologica"] as const).map((line) => (
      <g key={line} className={`login-${line}`}>
        <filter
          id={`press-${line}`}
          x="-5%"
          y="-15%"
          width="110%"
          height="140%"
          colorInterpolationFilters="sRGB"
        >
          <feOffset in="SourceAlpha" dy="1.15" result="lower" />
          <feGaussianBlur in="lower" stdDeviation="0.8" />
          <feComposite in="SourceAlpha" operator="out" result="edge" />
          <feFlood className="login-shadow" />
          <feComposite in2="edge" operator="in" result="shadow" />
          <feFlood className="login-light" />
          <feComposite in2="lower" operator="in" result="light" />
          <feMerge>
            <feMergeNode in="light" />
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="shadow" />
          </feMerge>
        </filter>
        <use href={`${lockup}#${line}`} filter={`url(#press-${line})`} />
      </g>
    ))}
  </svg>
);
