import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import "./parcel-number.css";

/** Long enough to see, and short enough to press again for the next Parcel. */
const SHOWN_MS = 1600;

/** In fours, as the sticker prints it. A short one stays whole. */
export const spaced = (number: string) =>
  number.length < 12 ? number : (number.match(/.{1,4}/gu) ?? []).join(" ");

/** The number of a Parcel. A press copies it without the spaces. */
export function ParcelNumber({ number }: { number: string }): ReactNode {
  const text = useRef<HTMLSpanElement>(null);
  const [answer, setAnswer] = useState<"copied" | "selected">();
  const shown = spaced(number);

  useEffect(() => {
    if (answer) {
      const timer = setTimeout(() => setAnswer(undefined), SHOWN_MS);

      return () => clearTimeout(timer);
    }

    return undefined;
  }, [answer]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(number);
      setAnswer("copied");
    } catch {
      // A browser can refuse. The number is then selected, and the keyboard copies it.
      if (text.current) {
        getSelection()?.selectAllChildren(text.current);
      }
      setAnswer("selected");
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label={`Copy the number ${shown}`}
        data-copied={answer === "copied" ? "" : undefined}
        className="parcel-number txt-compact-small"
        onClick={() => void copy()}
      >
        <span ref={text} data-number={shown}>
          {shown}
        </span>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <g className="parcel-number-sheets">
            <rect x="5.75" y="5.75" width="7.5" height="7.5" rx="1.75" />
            <path d="M10.25 5.5V4.5A1.75 1.75 0 0 0 8.5 2.75h-4A1.75 1.75 0 0 0 2.75 4.5v4a1.75 1.75 0 0 0 1.75 1.75h1" />
          </g>
          <path className="parcel-number-check" d="M3.5 8.5l3 3 6-7" />
        </svg>
      </button>
      <span role="status" className="sr-only">
        {answer === "copied" && "Number copied"}
        {answer === "selected" && "Could not copy. The number is selected."}
      </span>
    </>
  );
}
