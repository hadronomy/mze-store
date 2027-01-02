import { whoOf } from "../src/admin/lib/who";
import { Known } from "~/parcels/known";
import type { CarrierId } from "~/parcels/known";

const who = (text: string, proposed?: CarrierId, choice?: CarrierId) => {
  const { found, because } = whoOf(Known.recognise(text, { gls: 40 }), choice, proposed);

  return [found?.carrier, because];
};

const CORREOS_EXPRESS = "3230000082990800";
/** Nothing in it says who wrote it. */
const PLAIN = "86387468743";

describe("who brings a Parcel", () => {
  it("is the one that wrote the number, whatever the shop proposes", () => {
    expect(who(CORREOS_EXPRESS, "seur")).toEqual(["correos-express", "number"]);
  });

  it("is the one of the rule when the number says nothing", () => {
    expect(who(PLAIN, "mrw")).toEqual(["mrw", "proposal"]);
  });

  it("is the one that the shop uses most when there is no rule", () => {
    expect(who(PLAIN)).toEqual(["gls", "habit"]);
  });

  it("is the one that an Operator chose, before everything else", () => {
    expect(who(PLAIN, "mrw", "gls")).toEqual(["gls", "choice"]);
  });

  it("is nobody while a sign is wrong", () => {
    expect(who("3230000082990801", "mrw")).toEqual([undefined, undefined]);
  });
});
