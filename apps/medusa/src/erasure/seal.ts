/**
 * Closes a text so that only the holder of the other key can read it.
 *
 * The result is an armored age file, which the `age` command opens on any computer. The law asks
 * the shop to keep it for years, and that must not depend on this program.
 */
export async function seal(content: string, recipient: string): Promise<string> {
  // The package is ESM, and Medusa loads this file with require().
  const { armor, Encrypter } = await import("age-encryption");
  const encrypter = new Encrypter();
  encrypter.addRecipient(recipient);

  return armor.encode(await encrypter.encrypt(content));
}
