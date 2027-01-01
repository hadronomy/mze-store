import { createHash, timingSafeEqual } from "node:crypto";
import { json } from "node:stream/consumers";
import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "@medusajs/framework/zod";
import { ENV } from "~/environment";
import type { StoredGroup, StoredOperator } from "~/modules/access/service";

/** SCIM 2.0, RFC 7643 and 7644: only the part that Pocket ID speaks. */
const CONTENT_TYPE = "application/scim+json";
const USER = "urn:ietf:params:scim:schemas:core:2.0:User";
const GROUP = "urn:ietf:params:scim:schemas:core:2.0:Group";
const LIST = "urn:ietf:params:scim:api:messages:2.0:ListResponse";

const Email = z.looseObject({ value: z.email(), primary: z.boolean().optional() });

/** One person. The other fields stay, because Pocket ID compares the whole answer and sends again what is missing. */
export const Person = z
  .looseObject({
    externalId: z.string().min(1),
    userName: z.string().min(1),
    displayName: z.string().optional(),
    name: z
      .looseObject({ givenName: z.string().optional(), familyName: z.string().optional() })
      .optional(),
    active: z.boolean().default(true),
    // At least one.
    emails: z.tuple([Email], Email),
  })
  .readonly();
export type Person = z.infer<typeof Person>;

export const Group = z
  .object({
    externalId: z.string().min(1),
    displayName: z.string().min(1),
    members: z
      .array(z.object({ value: z.string() }))
      .nullish()
      .transform((members) => (members ?? []).map(({ value }) => value)),
  })
  .readonly();
export type Group = z.infer<typeof Group>;

const Page = z.object({
  startIndex: z.coerce.number().int().min(1).catch(1),
  count: z.coerce.number().int().min(0).max(1000).catch(100),
});

/** Which part of a list to read. SCIM counts from 1. */
export const pageOf = ({ query }: MedusaRequest) => {
  const { startIndex, count } = Page.parse(query);
  return { skip: startIndex - 1, take: count };
};

export const emailOf = ({ emails }: Person): string =>
  (emails.find(({ primary }) => primary) ?? emails[0]).value.toLowerCase();

export const nameOf = (person: Person): string =>
  [person.name?.givenName, person.name?.familyName].filter(Boolean).join(" ") ||
  person.displayName ||
  person.userName;

export const userResource = ({ id, profile }: StoredOperator) => ({
  ...profile,
  schemas: [USER],
  id,
});

export const groupResource = ({ id, name, pocket_id, members }: StoredGroup) => ({
  schemas: [GROUP],
  id,
  externalId: pocket_id,
  displayName: name,
  members: members.map((value) => ({ value })),
});

export const answer = (
  res: MedusaResponse,
  status: 200 | 201,
  resource: ReturnType<typeof userResource | typeof groupResource>,
): void => {
  res.status(status).type(CONTENT_TYPE).send(JSON.stringify(resource));
};

export const answerList = (
  res: MedusaResponse,
  { skip }: { readonly skip: number },
  resources: ReadonlyArray<ReturnType<typeof userResource | typeof groupResource>>,
  total: number,
): void => {
  res.type(CONTENT_TYPE).send(
    JSON.stringify({
      schemas: [LIST],
      totalResults: total,
      startIndex: skip + 1,
      itemsPerPage: resources.length,
      Resources: resources,
    }),
  );
};

const digest = (text: string) => createHash("sha256").update(text).digest();

/**
 * Lets only Pocket ID pass. The gateway writes `X-Forwarded-For` on each request
 * from the internet, and Pocket ID speaks with us inside the cluster. So a stolen
 * token alone opens nothing from outside.
 */
export async function onlyPocketId(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
): Promise<void> {
  const token = ENV.POCKET_ID_SCIM_TOKEN;
  const isPocketId =
    token !== undefined &&
    req.headers["x-forwarded-for"] === undefined &&
    timingSafeEqual(digest(req.headers.authorization ?? ""), digest(`Bearer ${token}`));
  if (!isPocketId) {
    res.sendStatus(401);
    return;
  }

  // Medusa reads only `application/json`, and leaves this body in the stream.
  if (req.is(CONTENT_TYPE)) {
    try {
      req.body = await json(req);
    } catch {
      res.sendStatus(400);
      return;
    }
  }
  next();
}
