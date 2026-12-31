import type { ReactNode } from "react";

/** The name of the Product is always beside it, so the picture says nothing to a screen reader. */
export const Thumbnail = ({ src }: { src: string | null }): ReactNode => (
  <span className="bg-ui-bg-component relative size-8 shrink-0 overflow-hidden rounded-md after:absolute after:inset-0 after:rounded-md after:shadow-[inset_0_0_0_1px_rgb(128_128_128/0.2)]">
    {src && <img src={src} alt="" loading="lazy" className="size-full object-cover" />}
  </span>
);
