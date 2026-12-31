/** Starts fast and settles, so an answer to a click feels immediate. */
const EASE = "ease-[cubic-bezier(0.23,1,0.32,1)]";

export const PRESS = `transition-transform duration-150 ${EASE} motion-safe:active:not-disabled:scale-[0.97]`;

/** One label gives way to another in the same place. The blur hides the moment when both show. */
export const SWAP = "transition-[opacity,filter] duration-150 ease-out";
export const SWAPPED_OUT = "opacity-0 motion-safe:blur-[2px]";

/** Without motion it still waits for its delay, because that is the time to read. */
export const FOLD = `transition-[grid-template-rows,opacity] duration-200 ${EASE} motion-reduce:duration-0`;

export const TURN = `transition-transform duration-200 ${EASE} motion-reduce:transition-none`;

export const REVEAL = `transition-[clip-path,opacity] duration-200 ${EASE} motion-reduce:transition-none`;

/** Results of the last question, while the answer to the next one takes longer than a moment. */
export const STALE = "transition-opacity delay-200 duration-150 aria-busy:opacity-60";
