import { degrees, PDFDocument, rgb, StandardFonts } from "@cantoo/pdf-lib";
import { Base64 } from "effect/encoding";

/** Millimetres, in the points of a PDF. */
const mm = (length: number): number => (length * 72) / 25.4;

/** The paper, and the size of one label on it. */
const SHEETS = {
  label: { paper: [100, 150], height: 150 },
  half: { paper: [210, 297], height: 148.5 },
  third: { paper: [210, 297], height: 99 },
} as const;
export type SheetName = keyof typeof SHEETS;

/**
 * The labels of some boxes, from a place on the first sheet, as Base64. Each one says that it is not
 * real, because a label from a pretend company on a real box would lose the box.
 */
export const labels = async (
  company: string,
  boxes: ReadonlyArray<string>,
  sheet: SheetName,
  place: number,
): Promise<string> => {
  const { paper, height } = SHEETS[sheet];
  const [width, length] = paper;
  const perSheet = Math.floor(length / height);
  const file = await PDFDocument.create();
  file.setTitle(`${company}, pretend labels`);
  // A test compares two files, and the time would make them different.
  file.setCreationDate(new Date(0));
  file.setModificationDate(new Date(0));
  const plain = await file.embedFont(StandardFonts.Helvetica);
  const bold = await file.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0, 0, 0);
  const pages = Array.from({ length: Math.ceil((place + boxes.length) / perSheet) }, () =>
    file.addPage([mm(width), mm(length)]),
  );
  for (const [index, box] of boxes.entries()) {
    const at = place + index;
    const page = pages[Math.floor(at / perSheet)];
    const top = mm(length - (at % perSheet) * height);
    const line = (text: string, down: number, size: number, font = plain) =>
      page?.drawText(text, { x: mm(8), y: top - mm(down), size, font, color: ink });
    page?.drawRectangle({
      x: mm(4),
      y: top - mm(height - 4),
      width: mm(width - 8),
      height: mm(height - 8),
      borderColor: ink,
      borderWidth: 1,
    });
    line(company, 16, 16, bold);
    line(`Box ${index + 1} of ${boxes.length}`, 24, 11);
    line(box, 38, 15, bold);
    line("A pretend company made this label. Do not send it.", 48, 9);
    page?.drawText("PRETEND", {
      x: mm(30),
      y: top - mm(height - 14),
      size: 40,
      font: bold,
      color: rgb(0.8, 0.8, 0.8),
      rotate: degrees(sheet === "label" ? 50 : 12),
    });
  }

  return Base64.encode(await file.save());
};
