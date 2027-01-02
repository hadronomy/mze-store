import { PDFDocument, PrintScaling } from "@cantoo/pdf-lib";
import { Array, Effect } from "effect";
import { Base64 } from "effect/encoding";
import type { NoAnswer } from "~/connection";
import * as Ask from "./ask";

/** Each PDF starts with it, so a page with an error is never sent to a printer. */
const isPdf = (bytes: Uint8Array): boolean =>
  new TextDecoder("latin1").decode(bytes.subarray(0, 5)) === "%PDF-";

const open = (text: string): Effect.Effect<Uint8Array, NoAnswer> =>
  Effect.fromResult(Base64.decode(text)).pipe(
    Effect.mapError(Ask.strange),
    Effect.filterOrFail(isPdf, Ask.strange),
  );

/** All the pages in one file, which asks the print window to keep their real size. */
const bind = async (files: ReadonlyArray<Uint8Array>): Promise<Uint8Array> => {
  const all = await PDFDocument.create();
  for (const file of files) {
    const one = await PDFDocument.load(file);
    for (const page of await all.copyPages(one, one.getPageIndices())) {
      all.addPage(page);
    }
  }
  // A smaller barcode is one that a scanner in a warehouse cannot read.
  all.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);

  return all.save();
};

/** One PDF from the Base64 texts of a company. Some send one for each box, and a person prints once. */
export const join = Effect.fn("Pdf.join")(function* (texts: ReadonlyArray<string>) {
  const files = yield* Effect.forEach(texts, open);
  if (!Array.isReadonlyArrayNonEmpty(files)) {
    return yield* Ask.strange();
  }
  const [only, ...others] = files;
  const bound = Effect.tryPromise({ try: () => bind(files), catch: Ask.strange });

  // A file that this library cannot read is still a good label.
  return yield* others.length === 0 ? Effect.orElseSucceed(bound, () => only) : bound;
});
