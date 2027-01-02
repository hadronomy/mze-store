import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { DEFAULT_ADMIN_SEARCH_ENTITY_NAMES } from "@medusajs/medusa/api/admin/search/search-entities";
import { LISTS } from "~/access/narrow";
import { closedPages, PAGES } from "~/admin/lib/menu";
import { PRIVATE_LINKS } from "~/access/private-data";
import type { PrivateData } from "~/access/private-data";
import { abilitiesFor, Shop } from "~/access/shop";
import { START } from "~/access/start";

jest.setTimeout(60 * 1000);

const METHODS = ["GET", "POST", "DELETE", "PUT", "PATCH"] as const;

/** Every address below a folder of route files, as Medusa finds them. */
const addressesIn = (folder: string, extension: "ts" | "js"): ReadonlyArray<string> =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(`route.${extension}`))
    .flatMap((file) => {
      const source = readFileSync(join(folder, file), "utf8");
      const path = `/admin/${relative(".", dirname(file)).replaceAll(/\[(\w+)\]/gu, ":$1")}`;
      return METHODS.flatMap((method) =>
        new RegExp(
          `export (?:async )?(?:function|const) ${method}\\b|exports\\.${method} =`,
          "u",
        ).test(source)
          ? [`${method} ${path}`]
          : [],
      );
    });

const MEDUSA = addressesIn(
  join(dirname(require.resolve("@medusajs/medusa/package.json")), "dist/api/admin"),
  "js",
);
const OURS = addressesIn(resolve(__dirname, "../src/api/admin"), "ts");

const split = (address: string) => {
  const [method = "", path = ""] = address.split(" ");
  return [method, path] as const;
};

/** What only the owners of the shop can use, by the first word of the address. */
const ONLY_OWNERS = [
  "api-keys",
  "audit-logs",
  "customers",
  "events",
  "fulfillments",
  "index",
  "invites",
  "layouts",
  "notifications",
  "property-labels",
  "search-indexes",
  "translations",
  "users",
  "views",
  "workflows-executions",
];

describe("the menu of the admin", () => {
  const known = [...MEDUSA, ...OURS].map(
    (address) => new RegExp(`^${address.replaceAll(/:\w+/gu, "[^/]+")}$`, "u"),
  );

  it.each(PAGES.map(({ to, request }) => [to, request.join(" ")]))(
    "opens %s by an address that is there: %s",
    (_to, request) => {
      expect(known.some((address) => address.test(request))).toBe(true);
    },
  );

  it("shows the shop group only what it can use", () => {
    const closed = closedPages(Shop.role(START.Tienda), false);
    expect(closed).toEqual(
      expect.arrayContaining(["/customers", "/price-lists", "/settings/access", "/settings/users"]),
    );
    expect(closed).not.toContain("/orders");
    expect(closed).not.toContain("/settings/checkout");
  });

  it("closes nothing for an owner", () => {
    expect(closedPages(Shop.ids, true)).toEqual([]);
  });
});

describe("the addresses of the admin API", () => {
  it("finds them", () => {
    expect(MEDUSA.length).toBeGreaterThan(400);
    expect(OURS.length).toBeGreaterThan(20);
  });

  it.each(OURS)("%s has an Ability", (address) => {
    expect(abilitiesFor(...split(address))).toBeDefined();
  });

  it("leaves only the known ones to the owners", () => {
    const closed = MEDUSA.filter((address) => abilitiesFor(...split(address)) === undefined);
    expect(new Set(closed.map((address) => address.split("/")[2]))).toEqual(new Set(ONLY_OWNERS));
  });

  it("has only these for everybody inside a larger one", () => {
    const both = [...MEDUSA, ...OURS].filter(
      (address) =>
        abilitiesFor(...split(address))?.length === 0 && Shop.asks(...split(address)).length > 0,
    );
    expect(both).toEqual([
      "GET /admin/users/me",
      "POST /admin/access/look",
      "GET /admin/access/me",
      "GET /admin/access/proof",
      "GET /admin/access/proof/callback",
    ]);
  });

  it("knows the list of everything that the search can find", () => {
    expect(new Set(LISTS.keys())).toEqual(new Set(DEFAULT_ADMIN_SEARCH_ENTITY_NAMES));
    const all = new Set(MEDUSA);
    expect([...LISTS.values()].filter((list) => !all.has(`GET /admin/${list}`))).toEqual([]);
  });

  it("names no address that does not exist", () => {
    const all = [...MEDUSA, ...OURS];
    const isUsed = (id: string, address: string) =>
      all.some((one) => {
        const [pattern = "", field] = address.split(" {");
        const words = pattern.replace(/\/\*$/u, "");
        return (
          (one === words || (pattern.endsWith("/*") && one.startsWith(`${words}/`))) &&
          (field !== undefined || Shop.asks(...split(one)).some((owner) => owner.id === id))
        );
      });
    const unused = Shop.areas.flatMap(({ abilities }) =>
      abilities.flatMap(({ id, opens }) =>
        opens.flatMap((address) => (isUsed(id, address) ? [] : [`${id}: ${address}`])),
      ),
    );
    expect(unused).toEqual([]);
  });
});

/** The kind of private data that an entity of Medusa holds, if any. */
const kindOf = (entity: string): PrivateData | undefined => {
  if (/^(?:Order|Return|Cart$|LineItem|Link(?:Order|Return))/u.test(entity)) {
    return "Order";
  }
  if (/^(?:Customer|LinkCustomer)/u.test(entity)) {
    return "Customer";
  }
  if (/^(?:Payment(?!Provider|Status)|Refund$|Capture$|AccountHolder)/u.test(entity)) {
    return "Payment";
  }
  if (/^(?:ApiKey|LinkPublishableApiKey)/u.test(entity)) {
    return "ApiKey";
  }
  return /^(?:User$|Invite|AuthIdentity|ProviderIdentity)/u.test(entity) ? "User" : undefined;
};

medusaIntegrationTestRunner({
  testSuite: () => {
    it("knows every link that leads to private data", () => {
      const configs = MedusaModule.getAllJoinerConfigs();
      const fields = configs.flatMap(({ schema }) =>
        [...(schema ?? "").matchAll(/type (\w+) \{(.*?)\n\s*\}/gsu)].flatMap(
          ([, entity = "", body = ""]) =>
            [...body.matchAll(/(\w+)(?:\([^)]*\))?\s*:\s*\[?(\w+)/gu)].map(
              ([, name = "", target = ""]) => ({ entity, name, target }),
            ),
        ),
      );
      const links = configs.flatMap(({ extends: added }) =>
        (added ?? []).flatMap(({ entity = "", relationship }) =>
          relationship ? [{ entity, name: relationship.alias, target: relationship.entity }] : [],
        ),
      );
      const open = [...fields, ...links].flatMap(({ entity, name, target }) => {
        const kind = kindOf(target ?? "");
        // A link record holds only two IDs. The next word of the path leads to the data.
        const isLink = target?.startsWith("Link") || name.endsWith("_link");
        return kind === undefined || isLink || kind === kindOf(entity) || PRIVATE_LINKS.has(name)
          ? []
          : [`${entity}.${name} leads to ${target}`];
      });

      expect(fields.length).toBeGreaterThan(500);
      expect([...new Set(open)]).toEqual([]);
    });
  },
});
