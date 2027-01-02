import type { ReactNode } from "react";
import { useHref } from "react-router-dom";
import type { MyAccessResponse } from "../../../access/types";
import { closedPages } from "../../lib/menu";

/**
 * Takes the pages that a person cannot use out of the menu. Medusa draws the menu
 * and has no place to change it, so this is a style: the links are there, and
 * nobody sees them. The server is what keeps a page closed.
 */
export function MenuFilter({ me }: { me: MyAccessResponse }): ReactNode {
  const base = useHref("/").replace(/\/$/u, "");
  const closed = closedPages(me.abilities, me.is_owner);
  if (closed.length === 0) {
    return null;
  }
  const links = `a:is(${closed
    .map((to) => `[href="${base}${to}"], [href^="${base}${to}?"]`)
    .join(", ")})`;
  // A part of the menu that has no link left. One that a person folded has none either, and stays.
  const empty = `aside div[data-state="open"]:not(:has(a:not(${links})))`;
  const hidden = [
    `aside :is(li, div):has(> div > ${links})`,
    `[role="menuitem"]${links.slice(1)}`,
    empty,
    `${empty} + div`,
  ];

  return <style>{`${hidden.join(", ")} { display: none }`}</style>;
}
