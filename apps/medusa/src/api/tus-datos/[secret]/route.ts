import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { dayOf } from "~/email/erasure";
import { requestBehind } from "~/erasure/requests";
import type { StoredRequest } from "~/modules/erasure/service";
import { stopErasureWorkflow } from "~/workflows/stop-erasure";
import { drawPage } from "./page";

const wordsFor = (request: StoredRequest | undefined) => {
  if (request?.state === "waiting") {
    return {
      title: "¿Conservamos tus datos?",
      lead: `Los borraremos el ${dayOf(request.due_at)}. Si pulsas el botón, todo se queda como está.`,
      action: "Conservar mis datos",
    };
  }
  if (request?.state === "stopped") {
    return {
      title: "Tus datos se quedan",
      lead: "El borrado ya no se hará. Puedes cerrar esta página.",
    };
  }
  if (request) {
    return {
      title: "Ya borramos tus datos",
      lead: "Ya no se puede parar. Puedes comprar otra vez cuando quieras.",
    };
  }

  return {
    title: "Este enlace no funciona",
    lead: "Abre el enlace completo desde tu correo, o responde a ese correo y te ayudamos.",
  };
};

const secretIn = (req: MedusaRequest) => req.params["secret"] ?? "";

/** The page behind the letter about an Erasure. To open it changes nothing. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const request = await requestBehind(req.scope, secretIn(req));
  res
    .status(request ? 200 : 404)
    .set({
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      "Cache-Control": "no-store",
      // The address is the secret, so no other page may hear it.
      "Referrer-Policy": "no-referrer",
    })
    .type("html")
    .send(drawPage(wordsFor(request)));
}

/** The one button of the page. It shows the same page after, which then says how it ended. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const secret = secretIn(req);
  const request = await requestBehind(req.scope, secret);
  if (request?.state === "waiting") {
    await stopErasureWorkflow(req.scope).run({ input: request.id });
  }
  res.redirect(303, `/tus-datos/${encodeURIComponent(secret)}`);
}
