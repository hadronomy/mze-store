import type {
  AuthenticationInput,
  AuthenticationResponse,
  AuthIdentityProviderService,
} from "@medusajs/framework/types";
import { AbstractAuthModuleProvider } from "@medusajs/framework/utils";
import { atMedusa, Attempt, POCKET_ID, pocketId } from "~/pocket-id";
import { messageOf } from "~/workflows/error-message";

/** Ten minutes to find the phone with the passkey. */
const PATIENCE_SECONDS = 600;

const STRANGER =
  "You are not an Operator of this shop. Ask an administrator to add you in Pocket ID.";

/**
 * Signs an Operator in with Pocket ID. It makes nobody: SCIM brings the people
 * first, so a person whom Pocket ID did not give to the shop stays outside.
 */
export default class PocketIdService extends AbstractAuthModuleProvider {
  static override identifier = POCKET_ID;
  static override DISPLAY_NAME = "Pocket ID";

  override async authenticate(
    _input: AuthenticationInput,
    identities: AuthIdentityProviderService,
  ): Promise<AuthenticationResponse> {
    if (!pocketId) {
      return { success: false, error: "This shop has no Pocket ID." };
    }
    try {
      const { location, attempt } = await pocketId.ask({
        redirectUri: atMedusa("/pocket-id/sign-in"),
      });
      await identities.setState(attempt.state, attempt, PATIENCE_SECONDS);

      return { success: true, location };
    } catch (error) {
      return { success: false, error: `Pocket ID does not answer. ${messageOf(error)}` };
    }
  }

  override async validateCallback(
    { query = {} }: AuthenticationInput,
    identities: AuthIdentityProviderService,
  ): Promise<AuthenticationResponse> {
    const attempt = Attempt.safeParse(await identities.getState(query["state"] ?? "")).data;
    if (!pocketId || !attempt) {
      return { success: false, error: "This sign-in is too old. Start again." };
    }
    try {
      const { subject } = await pocketId.answer(query, attempt);
      const authIdentity = await identities.retrieve({ entity_id: subject }).catch(() => undefined);

      return authIdentity ? { success: true, authIdentity } : { success: false, error: STRANGER };
    } catch (error) {
      return { success: false, error: messageOf(error) };
    }
  }
}
