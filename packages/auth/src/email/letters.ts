import { write } from "./letter";

const BRAND = "MIZONA ECOLÓGICA";
const FIVE_MINUTES = "Vale durante 5 minutos.";

/** What a person does with a code. Better Auth gives each one its own name. */
const CODES = {
  "sign-in": {
    title: "Tu código para entrar",
    lead: `Escríbelo en la página donde lo pediste. ${FIVE_MINUTES}`,
    note: "¿No lo has pedido tú? No tienes que hacer nada. Sin este código nadie puede entrar. No se lo des a nadie: en la tienda nunca te lo vamos a pedir.",
  },
  "email-verification": {
    title: "Tu código para cambiar de correo",
    lead: `Con él confirmas que quieres usar otro correo en tu cuenta. ${FIVE_MINUTES}`,
    note: "¿No lo has pedido tú? Entonces otra persona está en tu cuenta. No le des el código a nadie, y responde a este correo para que te ayudemos.",
  },
  "change-email": {
    title: "Tu código para usar este correo",
    lead: `Con él tu cuenta pasa a este correo. ${FIVE_MINUTES}`,
    note: "¿No lo has pedido tú? No tienes que hacer nada. Alguien ha escrito tu correo por error.",
  },
} as const;
export type CodeUse = keyof typeof CODES;

export const isCodeUse = (use: string): use is CodeUse => Object.hasOwn(CODES, use);

/** The code is the first thing in the subject, so a notification on a phone shows it. */
export const writeCode = (use: CodeUse, code: string) =>
  write({ ...CODES[use], code, subject: `${code} es tu código de ${BRAND}` });

const when = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Atlantic/Canary",
});

/** Tells a person that somebody entered from a browser that their Account did not know. */
export const writeNewDevice = (device: string, at: Date) =>
  write({
    subject: `Nueva entrada en tu cuenta de ${BRAND}`,
    title: "Nueva entrada en tu cuenta",
    lead: `Ha sido desde ${device}, el ${when.format(at)} (hora de Canarias).`,
    note: "¿Has sido tú? No tienes que hacer nada. Si no has sido tú, responde a este correo y te ayudamos a cerrar esa sesión.",
  });
