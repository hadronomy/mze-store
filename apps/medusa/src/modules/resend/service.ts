import type {
  MedusaContainer,
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types";
import { AbstractNotificationProviderService, MedusaError } from "@medusajs/framework/utils";
import { Resend } from "resend";

export interface ResendOptions {
  readonly apiKey: string;
  /** “Name <address>”. Answers go to this address too. */
  readonly from: string;
}

/** Medusa passes the key that the notification has, but its type does not say so. */
type Notification = ProviderSendNotificationDTO & { readonly idempotency_key?: string | null };

/** Sends an email that is already written. The templates are in `src/email`. */
export default class ResendService extends AbstractNotificationProviderService {
  static override identifier = "resend";

  readonly #resend: Resend;
  readonly #from: string;

  constructor(_container: MedusaContainer, { apiKey, from }: ResendOptions) {
    super();
    this.#resend = new Resend(apiKey);
    this.#from = from;
  }

  override async send({
    to,
    content,
    attachments,
    idempotency_key: idempotencyKey,
  }: Notification): Promise<ProviderSendNotificationResultsDTO> {
    const { data, error } = await this.#resend.emails.send(
      {
        from: this.#from,
        to,
        subject: content?.subject ?? "",
        html: content?.html ?? "",
        text: content?.text ?? "",
        attachments: (attachments ?? []).map(({ content: bytes, filename, content_type, id }) => ({
          content: bytes,
          filename,
          ...(content_type && { contentType: content_type }),
          ...(id && { contentId: id }),
        })),
      },
      idempotencyKey ? { idempotencyKey } : {},
    );
    if (error) {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `Resend: ${error.message}`);
    }

    return { id: data.id };
  }
}
