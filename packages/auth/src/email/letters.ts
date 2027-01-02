import { write } from "./letter";

const BRAND = "MIZONA ECOLÓGICA";
const FIVE_MINUTES = "Vale durante 5 minutos.";

/** What a person does with a code. Better Auth gives each one its own name. */
const CODES = {
  "sign-in": {
    subject: "es tu código para entrar en",
    title: "Tu código para entrar",
    lead: `Escríbelo en la página donde lo pediste. ${FIVE_MINUTES}`,
    note: "Si no lo pediste tú, no tienes que hacer nada. No se lo des a nadie: en la tienda nunca te lo pediremos.",
  },
  "email-verification": {
    subject: "es tu código para cambiar de correo en",
    title: "Cambio de correo",
    lead: `Escribe este código en la página donde pediste el cambio. ${FIVE_MINUTES}`,
    warning:
      "¿No lo pediste tú? Otra persona ha entrado en tu cuenta. Responde a este correo, sin el código, y te ayudamos.",
  },
  "change-email": {
    subject: "es tu código para confirmar tu correo en",
    title: "Confirma tu correo",
    lead: `Escribe este código en la página donde pediste el cambio. ${FIVE_MINUTES}`,
    note: "Si no lo pediste tú, no tienes que hacer nada. Sin este código, el cambio no se hace.",
  },
} as const;
export type CodeUse = keyof typeof CODES;

export const isCodeUse = (use: string): use is CodeUse => Object.hasOwn(CODES, use);

/** The code is the first thing in the subject, so a notification on a phone shows it. */
export const writeCode = (use: CodeUse, code: string) =>
  write({ ...CODES[use], code, subject: `${code} ${CODES[use].subject} ${BRAND}` });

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
    subject: `Nuevo acceso a tu cuenta de ${BRAND}`,
    title: "Nuevo acceso",
    lead: `Tu cuenta se abrió en ${device} el ${when.format(at)} (hora de Canarias).`,
    warning: "¿No fuiste tú? Responde a este correo y cerramos esa sesión.",
    note: "Si fuiste tú, no tienes que hacer nada.",
  });
