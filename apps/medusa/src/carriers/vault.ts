import { z } from "@medusajs/framework/zod";
import { ENV } from "~/environment";

const Account = z.record(z.string(), z.string());

/**
 * How much work one guess costs, as a power of two. It protects a passphrase that a person made up.
 * Ours is random and long, so nobody can guess it and the work would only make each test slow.
 */
const GUESS = 10;

/** Closes the texts of an account. Medusa opens it again with the same key. */
export async function close(
  account: Readonly<Record<string, string>>,
  key: string = ENV.CARRIER_ACCOUNTS_KEY,
): Promise<string> {
  // The package is ESM, and Medusa loads this file with require().
  const { armor, Encrypter } = await import("age-encryption");
  const encrypter = new Encrypter();
  encrypter.setScryptWorkFactor(GUESS);
  encrypter.setPassphrase(key);

  return armor.encode(await encrypter.encrypt(JSON.stringify(account)));
}

export async function open(
  sealed: string,
  key: string = ENV.CARRIER_ACCOUNTS_KEY,
): Promise<Readonly<Record<string, string>>> {
  const { armor, Decrypter } = await import("age-encryption");
  const decrypter = new Decrypter();
  decrypter.addPassphrase(key);

  return Account.parse(JSON.parse(await decrypter.decrypt(armor.decode(sealed), "text")));
}
