import { Modules } from "@medusajs/framework/utils";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import type { SaveAccount } from "~/api/admin/carriers/accounts/[id]/schema";
import type { CarrierAccountsResponse, SaveAccountResponse } from "~/carriers/types";
import { checkCarriers } from "~/carriers/check";
import { close, open } from "~/carriers/vault";
import { CARRIERS_MODULE } from "~/modules/carriers";
import type { CarriersModuleService } from "~/modules/carriers";
import { signInAsOperator } from "../utils/operator";
import { columnsWith } from "../utils/search";

jest.setTimeout(120 * 1000);

const ACCOUNTS = "/admin/carriers/accounts";
const SECRET = "contraseña-zorrocotroca";
const FIELDS = { user: "w0012345", password: SECRET, customer: "12345", sender: "123456789" };
const MARITIME = "69";

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let operator: { headers: Record<string, string> };

    beforeEach(async () => {
      operator = await signInAsOperator(getContainer(), api, {
        email: "owner@example.com",
        password: "supersecret",
      });
    });

    const carriers = () => getContainer().resolve<CarriersModuleService>(CARRIERS_MODULE);
    const read = async (): Promise<CarrierAccountsResponse> =>
      (await api.get(ACCOUNTS, operator)).data;
    const save = async (
      fields: Record<string, string>,
      services: ReadonlyArray<string> = [MARITIME],
      id = "correos-express",
    ): Promise<SaveAccountResponse> =>
      (await api.post(`${ACCOUNTS}/${id}`, { fields, services }, operator)).data;
    /** Makes the saved account one that the pretend Carrier refuses, or no longer. */
    const spoil = async (password: string) => {
      await carriers().updateCarrierAccounts({
        id: "correos-express",
        sealed: await close({ ...FIELDS, password }),
      });
    };

    describe("an account with a Carrier", () => {
      it("is saved when the Carrier accepts it, and never shows its secret again", async () => {
        const { answer, accounts } = await save(FIELDS, ["63", MARITIME, "not-a-service"]);

        expect(answer).toEqual({ _tag: "Accepted" });
        expect(accounts).toEqual([
          {
            id: "correos-express",
            fields: { user: "w0012345", customer: "12345", sender: "123456789" },
            services: [MARITIME, "63"],
            typed_at: expect.any(String),
            accepted_at: expect.any(String),
            refused: null,
          },
        ]);
        expect((await read()).accounts).toEqual(accounts);
      });

      it("has no secret in any table, not even in the log of the workflows", async () => {
        await save(FIELDS);

        expect(await columnsWith(getContainer(), [SECRET])).toEqual([]);
        const [stored] = await carriers().listCarrierAccounts({});
        expect(await open(stored?.sealed ?? "")).toEqual(FIELDS);
      });

      it("is not saved when the Carrier refuses it, and says which fields", async () => {
        const { answer, accounts } = await save({ ...FIELDS, password: "wrong" });

        expect(answer).toMatchObject({ _tag: "Refused", about: ["user", "password"] });
        expect(accounts).toEqual([]);
      });

      it("is not saved when the Carrier is away", async () => {
        const { answer, accounts } = await save({ ...FIELDS, password: "away" });

        expect(answer._tag).toBe("NoAnswer");
        expect(accounts).toEqual([]);
      });

      it("keeps the secret that nobody typed again", async () => {
        const [first] = (await save(FIELDS)).accounts;
        const { password: _, ...others } = FIELDS;
        const [second] = (await save({ ...others, user: "w999" }, ["63"])).accounts;

        expect(second).toMatchObject({
          fields: { user: "w999" },
          services: ["63"],
          typed_at: first?.typed_at,
        });
        const [stored] = await carriers().listCarrierAccounts({});
        expect(await open(stored?.sealed ?? "")).toMatchObject({ password: SECRET });
      });

      it("keeps the old one when a change does not work", async () => {
        await save(FIELDS);
        const before = await read();
        await save({ ...FIELDS, password: "wrong" });

        expect(await read()).toEqual(before);
      });

      it("refuses an account with a hole in it, and a Carrier that nobody knows", async () => {
        const body = { fields: { user: "w001" }, services: [MARITIME] };
        const status = (path: string, sent: SaveAccount) =>
          api.post(path, sent, operator).then(
            (answer: { status: number }) => answer.status,
            (error: { response: { status: number } }) => error.response.status,
          );

        expect(await status(`${ACCOUNTS}/correos-express`, body)).toBe(400);
        expect(await status(`${ACCOUNTS}/correos-express`, { fields: FIELDS, services: [] })).toBe(
          400,
        );
        expect(await status(`${ACCOUNTS}/somebody`, body)).toBe(404);
      });

      it("leaves nothing behind when the shop stops using it", async () => {
        await save(FIELDS);
        await api.delete(`${ACCOUNTS}/correos-express`, operator);

        expect((await read()).accounts).toEqual([]);
        expect(await carriers().listCarrierAccounts({}, { withDeleted: true })).toEqual([]);
      });
    });

    describe("the daily check", () => {
      const bells = async () =>
        (
          await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ channel: "feed" })
        ).map(({ data }) => data?.["title"]);

      it("says since when a Carrier refuses the account, and rings once", async () => {
        await save(FIELDS);
        await spoil("wrong");
        await checkCarriers(getContainer());
        const [refused] = (await read()).accounts;
        await checkCarriers(getContainer());
        const [later] = (await read()).accounts;

        expect(refused?.refused).toEqual({
          since: expect.any(String),
          said: "It does not know this user with this password.",
        });
        expect(later?.refused).toEqual(refused?.refused);
        expect(await bells()).toEqual(["Correos Express ya no acepta la cuenta de la tienda"]);
      });

      it("forgets the refusal when the account works again", async () => {
        await save(FIELDS);
        await spoil("wrong");
        await checkCarriers(getContainer());
        await spoil(SECRET);
        await checkCarriers(getContainer());

        expect((await read()).accounts[0]?.refused).toBeNull();
      });

      it("says nothing about a Carrier that is away", async () => {
        await save(FIELDS);
        await spoil("away");
        await checkCarriers(getContainer());

        expect((await read()).accounts[0]?.refused).toBeNull();
        expect(await bells()).toEqual([]);
      });
    });
  },
});
