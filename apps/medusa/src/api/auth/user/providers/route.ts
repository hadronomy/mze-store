import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { POCKET_ID } from "~/pocket-id";
import type { SignInsResponse } from "./types";

/**
 * How an Operator can sign in. It is the list of Medusa with one difference: our
 * widget draws the button of Pocket ID, so the login page must not draw one too.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse<SignInsResponse>): Promise<void> {
  const { projectConfig } = req.scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE);
  const allowed = projectConfig.http.authMethodsPerActor?.["user"] ?? [];
  const providers = await req.scope.resolve(Modules.AUTH).listAuthProviders({ id: allowed });

  res.json({
    providers: providers.map(({ id, identifier, display_name, flow }) => ({
      id,
      identifier,
      display_name,
      flow: id === POCKET_ID ? "widget" : flow,
    })),
  });
}
