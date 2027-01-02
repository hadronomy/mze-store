import { seal } from "~/erasure/seal";

it("closes a text that only the holder of the other key can open", async () => {
  const { armor, Decrypter, generateIdentity, identityToRecipient } =
    await import("age-encryption");
  const identity = await generateIdentity();
  const stranger = await generateIdentity();

  const closed = await seal("Ana Ñandú", await identityToRecipient(identity));
  expect(closed).toMatch(/^-----BEGIN AGE ENCRYPTED FILE-----/);
  expect(closed).not.toContain("Ana");

  const openWith = async (key: string) => {
    const decrypter = new Decrypter();
    decrypter.addIdentity(key);
    return decrypter.decrypt(armor.decode(closed), "text");
  };
  await expect(openWith(identity)).resolves.toBe("Ana Ñandú");
  await expect(openWith(stranger)).rejects.toThrow();
});
