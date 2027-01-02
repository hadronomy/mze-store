import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { DEFAULT_ADMIN_SEARCH_ENTITY_NAMES } from "@medusajs/medusa/api/admin/search/search-entities";
import { LISTS } from "~/access/narrow";
import { closedPages } from "~/admin/lib/menu";
import { PRIVATE_LINKS } from "~/access/private-data";
import type { PrivateData } from "~/access/private-data";
import { Shop } from "~/access/shop";
import { START } from "~/access/start";

jest.setTimeout(60 * 1000);

const idsOf = (request: string, fields?: ReadonlyArray<string>) =>
  Shop.asks(request, fields)?.map(({ id }) => id);

describe("the menu of the admin", () => {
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

// The compiler proves that each address has one owner. It cannot know if it is the right one.
describe("who writes about a Product", () => {
  it.each(["batch", "import", "imports"])("cannot use %s, which makes them", (word) => {
    expect(idsOf(`POST /admin/products/${word}`)).toEqual(["products.make"]);
  });

  it("can export the list, as everybody who sees it", () => {
    expect(idsOf("POST /admin/products/export")).toEqual(["products.see"]);
  });

  it("needs more to publish it, or to change its Variants and options", () => {
    const address = "POST /admin/products/prod_1";
    expect(idsOf(address, ["title"])).toEqual(["products.write"]);
    expect(idsOf(address, ["status"])).toEqual(["products.write", "products.publish"]);
    expect(idsOf(address, ["variants"])).toEqual(["products.write", "products.make"]);
    expect(idsOf(address, ["option_ids"])).toEqual(["products.write", "products.make"]);
  });
});

it("knows the list of everything that the search can find", () => {
  expect(new Set(LISTS.keys())).toEqual(new Set(DEFAULT_ADMIN_SEARCH_ENTITY_NAMES));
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
