import type { AccessDetail } from "../../access/detail";
import { Shop } from "../../access/shop";
import type { Event } from "../../access/types";
import { titles } from "./access";
import { formatDateInside } from "./format";

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** An old event can name an Ability that the shop does not have any more. */
const named = (ids: ReadonlyArray<string>) => titles(Shop.ids.filter((id) => ids.includes(id)));

const changesIn = (changes: Extract<AccessDetail, { what: "policy" | "undone" }>["changes"]) =>
  changes
    .map(({ group, gives, takes }) => {
      const parts = [
        ...(gives.length > 0 ? [`can also ${named(gives)}`] : []),
        ...(takes.length > 0 ? [`can no longer ${named(takes)}`] : []),
      ];
      return `${group} ${list.format(parts)}`;
    })
    .join(". ");

function sentenceOf(detail: AccessDetail): string {
  switch (detail.what) {
    case "joined":
      return `added ${detail.person} to the shop`;
    case "returned":
      return `opened the access of ${detail.person} again`;
    case "paused":
      return `closed the access of ${detail.person}`;
    case "left":
      return `removed ${detail.person} from the shop`;
    case "renamed":
      return `changed the name of ${detail.before} to ${detail.person}`;
    case "group":
      return list.format([
        ...(detail.added.length > 0
          ? [`added ${list.format(detail.added)} to ${detail.group}`]
          : []),
        ...(detail.removed.length > 0
          ? [`took ${list.format(detail.removed)} out of ${detail.group}`]
          : []),
      ]);
    case "group-ended":
      return `removed the group ${detail.group}`;
    case "policy":
      return `changed who can do what. ${changesIn(detail.changes)}`;
    case "undone":
      return `put the version before back. ${changesIn(detail.changes)}`;
    case "lent":
      return `gave ${detail.person} ${named([detail.ability])} until ${formatDateInside(detail.until)}`;
    case "loan-ended":
      return `ended ${named([detail.ability])} for ${detail.person}`;
    case "program-made":
      return `made a key for “${detail.program}”. It can ${named(detail.abilities)}`;
    case "program-changed":
      return `changed the key of “${detail.program}”. It can ${named(detail.abilities)}`;
    case "program-ended":
      return `ended the key of “${detail.program}”`;
    case "account-move":
      return detail.known_by === "face"
        ? "asked for a new email for an Account, and saw the person"
        : "asked for a new email for an Account, for a person who named an Order";
  }
}

/** What happened, as the end of a sentence that starts with a name. */
export const wordsOf = ({ detail, ability }: Event): string =>
  detail ? sentenceOf(detail) : ability ? Shop.get(ability).did : "changed something in the shop";
