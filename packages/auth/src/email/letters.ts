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

const clock = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Atlantic/Canary",
});

const when = (at: Date) => `${clock.format(at)} (hora de Canarias)`;

/** Tells a person that somebody entered from a browser that their Account did not know. */
export const writeNewDevice = (device: string, at: Date) =>
  write({
    subject: `Nuevo acceso a tu cuenta de ${BRAND}`,
    title: "Nuevo acceso",
    lead: `Tu cuenta se abrió en ${device} el ${when(at)}.`,
    warning: "¿No fuiste tú? Responde a este correo y cerramos esa sesión.",
    note: "Si fuiste tú, no tienes que hacer nada.",
  });

/** To the mailbox of before. It hides the new one, which a stranger here has no right to know. */
export const writeMoveWarning = (due: Date, href: string) =>
  write({
    subject: `Cambio de correo en tu cuenta de ${BRAND}`,
    title: "Cambio de correo",
    lead: `Nos pidieron en la tienda usar otro correo en tu cuenta. El cambio se hará el ${when(due)}.`,
    warning: "¿No fuiste tú? Pulsa el botón y tu cuenta se queda como está.",
    button: { label: "Parar el cambio", href },
    note: "Si fuiste tú, no tienes que hacer nada.",
  });

/** To the new mailbox, which shows with one press that the person reads it. */
export const writeMoveQuestion = (due: Date, href: string) =>
  write({
    subject: `Confirma tu correo en ${BRAND}`,
    title: "Confirma tu correo",
    lead: `Pediste en la tienda usar este correo en tu cuenta. Confírmalo, y desde el ${when(due)} entras con él.`,
    button: { label: "Confirmar este correo", href },
    note: "Mientras tanto puedes comprar sin entrar en tu cuenta. Si no lo pediste tú, no tienes que hacer nada: sin tu confirmación, el cambio no se hace.",
  });

export const writeMoveDone = () =>
  write({
    subject: `Tu cuenta de ${BRAND} ya tiene este correo`,
    title: "Tu correo ya cambió",
    lead: "Desde ahora entras en tu cuenta con este correo.",
    note: "Cerramos la sesión en todos tus dispositivos. Entra otra vez con un código.",
  });
