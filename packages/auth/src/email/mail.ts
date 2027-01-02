import { Resend } from "resend";

/** A picture that travels inside an email. Its name is the `cid` that an `<img>` asks for. */
export interface Picture {
  readonly name: string;
  /** In base64. */
  readonly png: string;
}

export interface Mail {
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly pictures: ReadonlyArray<Picture>;
}

export type Send = (mail: Mail) => Promise<void>;

export const throughResend = (apiKey: string, from: string): Send => {
  const resend = new Resend(apiKey);

  return async ({ pictures, ...mail }) => {
    const { error } = await resend.emails.send({
      from,
      ...mail,
      attachments: pictures.map(({ name, png }) => ({
        contentId: name,
        filename: `${name}.png`,
        content: png,
        contentType: "image/png",
      })),
    });
    if (error) {
      throw new Error(`Resend: ${error.message}`);
    }
  };
};

/** For a development server without a key. The code is in the text, so a person can still sign in. */
export const toTheLog: Send = async ({ to, text }) => {
  console.info(`An email for ${to}\n\n${text}`);
};
