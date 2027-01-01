import { Effect } from "effect";
import type { HttpClient } from "effect/http";
import { HttpClientRequest } from "effect/http";

import {
  ODOO_BRIDGE_MODEL,
  ODOO_BRIDGE_MODULE,
  ODOO_CATALOG_METHOD,
  ODOO_IMAGE_METHOD,
  ODOO_STOCK_METHOD,
} from "~/contract";
import type { BridgeContractCheck } from "~/contract";
import {
  BridgeContractMissing,
  BridgeContractNotModel,
  BridgeContractNotReadonly,
  CatalogFixtureEmpty,
  InvalidDocumentationIndexResponse,
  InvalidModelDocumentationResponse,
} from "~/error";
import type { CheckContractError } from "~/error";
import { ODOO_INVOICES_METHOD, ODOO_OPERATIONS } from "~/order-contract";
import { readCatalogFixture } from "./catalog";
import { DocumentationIndexSchema, ModelDocumentationSchema } from "./documentation";
import { executeJson } from "./http-client";
import type { Settings } from "./options";
import { readStock } from "./stock";

/** Odoo sends these to a database that cannot be written. */
const READS: ReadonlyArray<string> = [
  ODOO_CATALOG_METHOD,
  ODOO_IMAGE_METHOD,
  ODOO_STOCK_METHOD,
  ODOO_INVOICES_METHOD,
];
/** The check never calls these: each one leaves a record in the books. */
const WRITES = Object.values(ODOO_OPERATIONS).map(({ method }) => method);

export function checkContract(
  client: HttpClient.HttpClient,
  settings: Settings,
): Effect.Effect<BridgeContractCheck, CheckContractError> {
  return Effect.gen(function* () {
    const index = yield* executeJson(
      client,
      HttpClientRequest.get("/doc-bearer/index.json"),
      DocumentationIndexSchema,
      () => new InvalidDocumentationIndexResponse({}),
      settings.requestTimeout,
    );

    if (!index.modules.includes(ODOO_BRIDGE_MODULE)) {
      return yield* new BridgeContractMissing({ part: "module", name: ODOO_BRIDGE_MODULE });
    }

    const documentedModel = index.models.find(({ model }) => model === ODOO_BRIDGE_MODEL);
    if (documentedModel === undefined) {
      return yield* new BridgeContractMissing({ part: "model", name: ODOO_BRIDGE_MODEL });
    }

    const model = yield* executeJson(
      client,
      HttpClientRequest.get(`/doc-bearer/${encodeURIComponent(ODOO_BRIDGE_MODEL)}.json`),
      ModelDocumentationSchema,
      () => new InvalidModelDocumentationResponse({}),
      settings.requestTimeout,
    );

    if (model.model !== ODOO_BRIDGE_MODEL) {
      return yield* new BridgeContractMissing({ part: "model", name: ODOO_BRIDGE_MODEL });
    }

    for (const method of [...READS, ...WRITES]) {
      const documented = model.methods[method];
      if (documented === undefined) {
        return yield* new BridgeContractMissing({ part: "method", name: method });
      }
      if (!documented.api?.includes("model")) {
        return yield* new BridgeContractNotModel({ method });
      }
      if (READS.includes(method) && !documented.api.includes("readonly")) {
        return yield* new BridgeContractNotReadonly({ method });
      }
    }

    const catalog = yield* readCatalogFixture(client, settings);
    if (catalog.items.length === 0) {
      return yield* new CatalogFixtureEmpty({});
    }

    return { catalog, stock: yield* readStock(client, settings, []) };
  });
}
