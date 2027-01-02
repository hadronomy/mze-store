import { drawings } from "./drawings";
import { Button, HELP, Notes, plainNote, writeLetter } from "./letter";
import type { Note } from "./letter";

const DAY = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "long",
  timeZone: "Atlantic/Canary",
});

/** A day that stays on one line: “5 de enero”. */
export const dayOf = (date: Date) => DAY.format(date).replaceAll(" ", "\u00a0");

const KEEP = "Conservar mis datos";

const GOES: Note = {
  title: "Qué borramos",
  lines: [
    "Tu cuenta, tu nombre, tu teléfono y tus direcciones.",
    "También los correos que te enviamos.",
  ],
};

/** The law asks for both, and the person has a right to hear it. */
const STAYS: Note = {
  title: "Qué guardamos",
  lines: [
    "Tus facturas, el tiempo que pide la ley.",
    "Una copia cerrada de tus pedidos, 5 años, por si la pide un juez.",
  ],
};

const NOT_YOU: Note = {
  title: "¿No lo pediste tú?",
  lines: ["Pulsa el botón y todo se queda como está."],
};

const COME_BACK: Note = {
  title: "Si vuelves",
  lines: ["Puedes comprar cuando quieras. Empezamos de cero."],
};

const list = new Intl.ListFormat("es-ES", { type: "conjunction" });

/** An Erasure does not leave a person without a Parcel or an Invoice. */
const waitFor = (numbers: ReadonlyArray<number>) =>
  numbers.length === 0
    ? ""
    : ` Antes terminaremos ${numbers.length === 1 ? "tu pedido" : "tus pedidos"} ${list.format(numbers.map(String))}.`;

interface Asked {
  readonly due: Date;
  /** The Orders on their way, by number. */
  readonly waitsFor: ReadonlyArray<number>;
  readonly hasOrders: boolean;
  /** The page where the person can stop it. */
  readonly page: string;
}

/** Says what will go, what stays, and how to stop it. */
export function writeErasureAsked({ due, waitsFor, hasOrders, page }: Asked) {
  const title = "Borraremos tus datos";
  const lead = `Lo haremos el ${dayOf(due)}.${waitFor(waitsFor)} Hasta entonces puedes pararlo.`;
  const what: readonly [Note, Note] = hasOrders ? [GOES, STAYS] : [GOES, NOT_YOU];
  const more: readonly [Note, Note] | undefined = hasOrders ? [NOT_YOU, HELP] : undefined;

  return writeLetter(
    {
      subject: `Borraremos tus datos el ${dayOf(due)}`,
      flower: drawings.bud,
      title,
      lead,
      children: (
        <>
          <div style={{ height: 24 }} />
          <Button href={page}>{KEEP}</Button>
          <div style={{ height: 12 }} />
          <Notes notes={what} />
          {more && <Notes notes={more} />}
        </>
      ),
    },
    [`${title}\n${lead}`, `${KEEP}: ${page}`, ...[...what, ...(more ?? [HELP])].map(plainNote)],
  );
}

/** The last email to a person. Medusa forgets it as soon as it left. */
export function writeErasureDone({ hasOrders }: Pick<Asked, "hasOrders">) {
  const title = "Ya borramos tus datos";
  const lead = "Este es el último correo que te enviamos.";
  const notes: readonly [Note, Note] = [hasOrders ? STAYS : HELP, COME_BACK];

  return writeLetter(
    {
      subject: title,
      flower: drawings.bud,
      title,
      lead,
      children: <Notes notes={notes} />,
    },
    [`${title}\n${lead}`, ...notes.map(plainNote)],
  );
}

/** Whoever stopped it, the person hears that everything stays. */
export function writeErasureStopped() {
  const title = "Tus datos se quedan";
  const lead = "El borrado ya no se hará. No tienes que hacer nada más.";
  const notes: readonly [Note, Note] = [
    { title: "¿Cambias de idea?", lines: ["Puedes pedirlo otra vez cuando quieras."] },
    HELP,
  ];

  return writeLetter(
    {
      subject: "Tus datos se quedan como están",
      flower: drawings.bloom,
      title,
      lead,
      children: <Notes notes={notes} />,
    },
    [`${title}\n${lead}`, ...notes.map(plainNote)],
  );
}
