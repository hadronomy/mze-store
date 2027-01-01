import type { Effect } from "effect";
import type { HttpClient } from "effect/http";
import { HttpClientRequest } from "effect/http";

import { ImageSchema, ODOO_BRIDGE_MODEL, ODOO_IMAGE_METHOD } from "~/contract";
import type { Image, OdooIntegrationKey } from "~/contract";
import { InvalidImageResponse } from "~/error";
import type { ReadImageError } from "~/error";
import { executeJson } from "./http-client";
import type { Settings } from "./options";

export const readImage = (
  client: HttpClient.HttpClient,
  settings: Settings,
  integrationKey: OdooIntegrationKey,
): Effect.Effect<Image, ReadImageError> =>
  executeJson(
    client,
    HttpClientRequest.post(`/json/2/${ODOO_BRIDGE_MODEL}/${ODOO_IMAGE_METHOD}`).pipe(
      HttpClientRequest.bodyJsonUnsafe({ integration_key: integrationKey }),
    ),
    ImageSchema,
    () => new InvalidImageResponse({}),
    settings.requestTimeout,
  );
