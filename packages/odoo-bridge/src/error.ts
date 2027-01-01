import { Schema } from "effect";

import { CatalogRecordReferenceSchema, OdooIntegrationKeySchema } from "./contract";

export class InvalidApiKey extends Schema.TaggedError<InvalidApiKey>()("InvalidApiKey", {}) {
  override get message(): string {
    return "The Odoo API key must not be empty.";
  }
}

export class InvalidDatabase extends Schema.TaggedError<InvalidDatabase>()("InvalidDatabase", {}) {
  override get message(): string {
    return "The Odoo database must not be empty.";
  }
}

export class InvalidRequestTimeout extends Schema.TaggedError<InvalidRequestTimeout>()(
  "InvalidRequestTimeout",
  {},
) {
  override get message(): string {
    return "The Odoo request timeout must be finite and greater than zero.";
  }
}

export class PrivateOdooRouteRequired extends Schema.TaggedError<PrivateOdooRouteRequired>()(
  "PrivateOdooRouteRequired",
  {},
) {
  override get message(): string {
    return "The Odoo base URL must use the Private Odoo Route.";
  }
}

/** Odoo is overloaded, restarts, or stands behind a proxy that cannot reach it. */
const canPass = (status: number) => status === 408 || status === 429 || status >= 500;

export class InvalidCatalogBatchInput extends Schema.TaggedError<InvalidCatalogBatchInput>()(
  "InvalidCatalogBatchInput",
  {},
) {
  override get message(): string {
    return "The Catalog Batch input is invalid.";
  }

  get isRetryable(): boolean {
    return false;
  }
}

export class AuthenticationFailed extends Schema.TaggedError<AuthenticationFailed>()(
  "AuthenticationFailed",
  { status: Schema.Literal(401) },
) {
  override get message(): string {
    return "Odoo rejected the Service User API key.";
  }

  get isRetryable(): boolean {
    return false;
  }
}

export class PermissionDenied extends Schema.TaggedError<PermissionDenied>()("PermissionDenied", {
  status: Schema.Literal(403),
}) {
  override get message(): string {
    return "The Service User cannot access the Odoo Bridge Contract.";
  }

  get isRetryable(): boolean {
    return false;
  }
}

export class UnexpectedStatus extends Schema.TaggedError<UnexpectedStatus>()("UnexpectedStatus", {
  status: Schema.Int,
}) {
  override get message(): string {
    return `Odoo returned unexpected HTTP status ${this.status}.`;
  }

  get isRetryable(): boolean {
    return canPass(this.status);
  }
}

export class OdooRequestRejected extends Schema.TaggedError<OdooRequestRejected>()(
  "OdooRequestRejected",
  {
    exception: Schema.NonEmptyString,
    reason: Schema.NonEmptyString,
    status: Schema.Int,
  },
) {
  override get message(): string {
    return `Odoo rejected the request with ${this.exception}: ${this.reason}`;
  }

  get isRetryable(): boolean {
    return canPass(this.status);
  }
}

export class RequestTimedOut extends Schema.TaggedError<RequestTimedOut>()("RequestTimedOut", {}) {
  override get message(): string {
    return "The Odoo request exceeded its timeout.";
  }

  get isRetryable(): boolean {
    return true;
  }
}

export class TransportFailed extends Schema.TaggedError<TransportFailed>()("TransportFailed", {}) {
  override get message(): string {
    return "The Odoo request failed before it received a response.";
  }

  get isRetryable(): boolean {
    return true;
  }
}

export class InvalidCatalogBatchResponse extends Schema.TaggedError<InvalidCatalogBatchResponse>()(
  "InvalidCatalogBatchResponse",
  {},
) {
  override get message(): string {
    return "The Odoo Catalog Batch response does not match its schema.";
  }

  get isRetryable(): boolean {
    return false;
  }
}

export class InvalidStockResponse extends Schema.TaggedError<InvalidStockResponse>()(
  "InvalidStockResponse",
  {},
) {
  override get message(): string {
    return "The Odoo stock response does not match its schema.";
  }

  get isRetryable(): boolean {
    return false;
  }
}

export class InvalidImageResponse extends Schema.TaggedError<InvalidImageResponse>()(
  "InvalidImageResponse",
  {},
) {
  override get message(): string {
    return "The Odoo image response does not match its schema.";
  }

  get isRetryable(): boolean {
    return false;
  }
}

export class InvalidOrderResponse extends Schema.TaggedError<InvalidOrderResponse>()(
  "InvalidOrderResponse",
  {},
) {
  override get message(): string {
    return "The Odoo Order response does not match its schema.";
  }

  get isRetryable(): boolean {
    return false;
  }
}

/** Odoo understood the operation, saved nothing, and waits until a person corrects something. */
export class OperationRefused extends Schema.TaggedError<OperationRefused>()("OperationRefused", {
  code: Schema.NonEmptyString,
  reason: Schema.NonEmptyString,
}) {
  override get message(): string {
    return this.reason;
  }

  get isRetryable(): boolean {
    return false;
  }
}

export class AmbiguousCatalogIdentity extends Schema.TaggedError<AmbiguousCatalogIdentity>()(
  "AmbiguousCatalogIdentity",
  {
    integrationKey: OdooIntegrationKeySchema,
    records: Schema.NonEmptyArray(CatalogRecordReferenceSchema),
  },
) {
  override get message(): string {
    const records = this.records.map(({ id, model }) => `${model}:${id}`).join(", ");
    return `Odoo Integration Key ${this.integrationKey} belongs to multiple records: ${records}.`;
  }

  get isRetryable(): boolean {
    return false;
  }
}

export class InvalidDocumentationIndexResponse extends Schema.TaggedError<InvalidDocumentationIndexResponse>()(
  "InvalidDocumentationIndexResponse",
  {},
) {
  override get message(): string {
    return "The Odoo documentation index does not match its schema.";
  }
}

export class InvalidModelDocumentationResponse extends Schema.TaggedError<InvalidModelDocumentationResponse>()(
  "InvalidModelDocumentationResponse",
  {},
) {
  override get message(): string {
    return "The Odoo model documentation does not match its schema.";
  }
}

export class BridgeContractMissing extends Schema.TaggedError<BridgeContractMissing>()(
  "BridgeContractMissing",
  { part: Schema.Literals(["method", "model", "module"]), name: Schema.NonEmptyString },
) {
  override get message(): string {
    return `The Odoo Bridge Contract ${this.part} ${this.name} is missing.`;
  }
}

export class BridgeContractNotModel extends Schema.TaggedError<BridgeContractNotModel>()(
  "BridgeContractNotModel",
  { method: Schema.NonEmptyString },
) {
  override get message(): string {
    return `The Odoo Bridge Contract method ${this.method} is not a model method.`;
  }
}

export class BridgeContractNotReadonly extends Schema.TaggedError<BridgeContractNotReadonly>()(
  "BridgeContractNotReadonly",
  { method: Schema.NonEmptyString },
) {
  override get message(): string {
    return `The Odoo Bridge Contract method ${this.method} is not read-only.`;
  }
}

export class CatalogFixtureEmpty extends Schema.TaggedError<CatalogFixtureEmpty>()(
  "CatalogFixtureEmpty",
  {},
) {
  override get message(): string {
    return "The Odoo Bridge Contract returned an empty catalog fixture.";
  }
}

export type ConfigurationError =
  | InvalidApiKey
  | InvalidDatabase
  | InvalidRequestTimeout
  | PrivateOdooRouteRequired;

export type RequestError =
  | AuthenticationFailed
  | OdooRequestRejected
  | PermissionDenied
  | RequestTimedOut
  | TransportFailed
  | UnexpectedStatus;

export type InvalidResponseError =
  | InvalidCatalogBatchResponse
  | InvalidDocumentationIndexResponse
  | InvalidImageResponse
  | InvalidModelDocumentationResponse
  | InvalidOrderResponse
  | InvalidStockResponse;

/** `isRetryable` is true when the same request can succeed later, with no help from a person. */
export type ReadCatalogBatchError =
  | AmbiguousCatalogIdentity
  | InvalidCatalogBatchInput
  | InvalidCatalogBatchResponse
  | RequestError;

export type ReadStockError = InvalidStockResponse | RequestError;

export type ReadImageError = InvalidImageResponse | RequestError;

export type ReadInvoicesError = InvalidOrderResponse | RequestError;

export type SendError = InvalidOrderResponse | OperationRefused | RequestError;

export type CheckContractError =
  | AmbiguousCatalogIdentity
  | BridgeContractMissing
  | BridgeContractNotModel
  | BridgeContractNotReadonly
  | CatalogFixtureEmpty
  | InvalidCatalogBatchResponse
  | InvalidDocumentationIndexResponse
  | InvalidModelDocumentationResponse
  | InvalidStockResponse
  | RequestError;
