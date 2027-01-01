import lockup from "@mze-store/design-tokens/brand/lockup.svg";
import type { CSSProperties, ReactNode } from "react";

interface Ray extends CSSProperties {
  readonly "--x": number;
  readonly "--y": number;
  readonly "--turn": number;
}

/**
 * The rays of the mandala above its middle, from the top one to the sides, in the units of the logo.
 *
 * The logo draws them too, in one path with everything else. These lie exactly on top of it, because
 * only a line of its own can move. Each has its outer end, its inner end, its direction and its turn.
 */
const RAYS = [
  [96.14, 22.9, 96.14, 30.85, 0.0, -1.0, 0],
  [104.09, 23.66, 101.63, 35.39, 0.205, -0.979, 1],
  [88.19, 23.66, 90.65, 35.39, -0.205, -0.979, 1],
  [111.66, 26.12, 105.79, 39.74, 0.395, -0.918, 2],
  [80.62, 26.12, 86.49, 39.74, -0.395, -0.918, 2],
  [118.28, 29.71, 113.17, 36.71, 0.589, -0.808, 3],
  [74.0, 29.71, 79.11, 36.71, -0.589, -0.808, 3],
  [161.43, 72.86, 154.62, 77.59, 0.821, -0.57, 4],
  [30.85, 72.86, 37.66, 77.59, -0.821, -0.57, 4],
  [165.22, 79.49, 151.21, 85.54, 0.918, -0.397, 5],
  [27.06, 79.49, 41.07, 85.54, -0.918, -0.397, 5],
  [167.49, 87.06, 155.56, 89.52, 0.979, -0.202, 6],
  [24.79, 87.06, 36.71, 89.52, -0.979, -0.202, 6],
] as const;

/** The two leaves above the button, inside the lines of the logo. */
const LEAVES = [
  "M58.7 57.8C75 56.6 89.5 62 96.1 74.8C94.4 78.6 93.5 82.6 93.2 87L87.2 94.5H74.8C61.5 85.5 57.4 73 58.7 57.8Z",
  "M133.3 57.8C117 56.6 102.7 62 96.1 74.8C94.4 78.6 93.5 82.6 93.2 87L99.8 94.5H117.4C130.6 85.5 134.6 73 133.3 57.8Z",
] as const;

/** The upper half of the mandala, which grows from whatever is below it. */
export const Flower = (): ReactNode => (
  <svg className="login-flower" viewBox="16 15 160.2 78.4" aria-hidden>
    {LEAVES.map((leaf) => (
      <path key={leaf} className="login-leaf" d={leaf} />
    ))}
    {RAYS.map(([x1, y1, x2, y2, x, y, turn]) => {
      const style: Ray = { "--x": x, "--y": y, "--turn": turn };

      return (
        <line key={`${x1} ${y1}`} className="login-ray" {...{ x1, y1, x2, y2 }} style={style} />
      );
    })}
    <use href={`${lockup}#mandala`} />
  </svg>
);
