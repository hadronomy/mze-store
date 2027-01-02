import bloomSvg from "#brand/bloom.svg";
import bloomPng from "#brand/bloom.svg?png=480";
import markSvg from "#brand/icon.svg";
import { color } from "./color";
import type { ColorName } from "./color";
import { fontStack, textSize } from "./type";

/**
 * The lower half of the mandala as an SVG, for the top of an email.
 *
 * The green of its four leaves has the id `leaves`, so an email can hide it until
 * the Order leaves the shop.
 */
export const bloom: string = bloomSvg;

/**
 * The same drawing as a picture, for a letter that always shows all of it.
 *
 * The size is in CSS pixels. The PNG has twice as many, so a line stays sharp on a phone.
 */
export const bloomPicture = { png: bloomPng, width: 240, height: 145 } as const;

/** The mark as an SVG. */
export const mark: string = markSvg;

/**
 * The token surface for email templates.
 *
 * Email is the one consumer that can read neither a custom property nor an
 * `oklch()` value, so it gets colours already resolved to sRGB. ADR-0011 keeps
 * the two template sets separate; this module is the part they do share.
 */

/** Every brand colour as an sRGB hex string. */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Object.fromEntries` forgets the keys.
export const emailColor = Object.fromEntries(
  Object.entries(color).map(([name, value]) => [name, value.hex]),
) as Readonly<Record<ColorName, string>>;

/** The family stacks a mail client can actually resolve. */
export const emailFont = fontStack.email;

/** The same seven type steps. Sizes are surface-independent. */
export const emailTextSize = textSize;
