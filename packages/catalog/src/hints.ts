import { Order } from "effect";
import { readIn } from "./content";
import type { Content, Kind } from "./content";
import type { SupplierBrand } from "./information";
import { wordsOf } from "./words";

/** What the name of a Product says about it, for an Operator to accept. */
export interface Hints {
  readonly supplierBrand?: SupplierBrand;
  readonly kind?: Kind;
  readonly content?: Content;
}

/**
 * The words of each kind, in Spanish and in the English of the labels. An entry
 * with a star is the start of a word.
 *
 * The first line that has a word of the name decides. So the order matters:
 * “Crema vitrocerámica” is for the kitchen, and “Champú árbol del té” is no tea.
 */
const WORDS: ReadonlyArray<readonly [kind: Kind, words: string]> = [
  ["supplement", "suplemento complemento capsula comprimido tableta"],
  [
    "other",
    `incienso incense sahum* dhoop cono varilla vela bougie mikado ambientador difusor refill
     detergente lavavajilla friegasuelo fregona fregar estropajo bayeta quitamancha grasa limpieza
     desinfectante descalcificador vitroceramica superficie cristale sodio bicarbonato percarbonato vinagre
     botella vaso taza bowl box cepillo filtro ecoducha porta lampara oraculo card libro esterilla
     lota neti lengua juego mascota saquito perfumado`,
  ],
  [
    "cosmetic",
    `champu shampoo acondicionador mascarilla jabon soap gel crema cream serum locion leche milk
     balsamo manteca peeling exfoliante scrub protector tinte henna color peine laca mousse spray wash
     desodorante colutorio dental bucal dentifrico labio una esmalte maquillaje rimel corrector colorete
     fragancia colonia perfume corporal facial capilar hair body skin piel bano bath ducha masaje
     esencial essenziale aroma* solar aceite oil pulling tonico epsom`,
  ],
  [
    "supplement",
    `vitamin* multivitamin* magnesi* omega* omegor colageno collagen collaging melaton*
     fitomelato probiotic* *biotic complex curcum* ginkgo rhodiola yodo extracto citrato glutathione
     glutamine lysine ashwagandha maca enzyma enzima folate dha epa lipoic malico sleep slim mg cbd`,
  ],
  [
    "food",
    `infusion tisana te tea rooibo matcha cafe cacao chocolate miel chip galleta avena sal
     creamer garbanzo semilla harina sirope tulsi`,
  ],
];

const RULES = WORDS.map(([kind, words]) => {
  const patterns = words
    .split(/\s+/u)
    .map((word) => word.replaceAll("*", ".*"))
    .join("|");
  return { kind, isWord: new RegExp(`^(?:\\d*(?:${patterns}))$`, "u") };
});

const readKind = (name: ReadonlyArray<string>): Kind | undefined =>
  RULES.find(({ isWord }) => name.some((word) => isWord.test(word)))?.kind;

const isIn = (name: ReadonlyArray<string>, brand: ReadonlyArray<string>): boolean =>
  brand.length > 0 &&
  name.some((_, start) => brand.every((word, index) => name[start + index] === word));

const byLength = Order.mapInput(Order.flip(Order.Number), ({ name }: SupplierBrand) => name.length);

/** The longest one wins: “Natura Bio” is not “Natura”. */
const readBrand = (name: ReadonlyArray<string>, brands: ReadonlyArray<SupplierBrand>) =>
  brands.toSorted(byLength).find((brand) => isIn(name, wordsOf(brand.name)));

/** Reads what a name says. Nobody checked it, so the shop never shows it by itself. */
export const read = (name: string, brands: ReadonlyArray<SupplierBrand>): Hints => {
  const words = wordsOf(name);
  const supplierBrand = readBrand(words, brands);
  const rest = supplierBrand ? without(words, wordsOf(supplierBrand.name)) : words;
  const kind = readKind(rest);
  const content = readIn(name);

  return {
    ...(supplierBrand && { supplierBrand }),
    ...(kind && { kind }),
    ...(content && { content }),
  };
};

/** A Supplier Brand can have a word such as “tea” in its name. */
const without = (name: ReadonlyArray<string>, brand: ReadonlyArray<string>) => {
  const said = new Set(brand);
  return name.filter((word) => !said.has(word));
};
