import { Resend } from "resend";

export interface Mail {
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

export type Send = (mail: Mail) => Promise<void>;

export const throughResend = (apiKey: string, from: string): Send => {
  const resend = new Resend(apiKey);

  return async (mail) => {
    const { error } = await resend.emails.send({ from, ...mail });
    if (error) {
      throw new Error(`Resend: ${error.message}`);
    }
  };
};

/** For a development server without a key. The code is in the text, so a person can still sign in. */
export const toTheLog: Send = async ({ to, text }) => {
  console.info(`An email for ${to}\n\n${text}`);
};
