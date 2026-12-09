// Railway-scoped secret wraps independent per-connection data keys.
// This is application-level envelope encryption, not managed KMS.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
const validId = id => typeof id === "string" && /^c[a-z0-9]{18,35}$/.test(id);
export function createRailwayKeyProvider(secret) {
  if (typeof secret !== "string" || !/^[a-fA-F0-9]{64}$/.test(secret))
    throw Error("BYON_VAULT_MASTER_KEY must be 32 random bytes encoded as 64 hex characters");
  const key = Buffer.from(secret, "hex");
  const keyId = "railway-v1:" + createHash("sha256").update("wbot-vault-key-id-v1:").update(key).digest("hex");
  let destroyed = false;
  function aad(id) {
    if (destroyed || !validId(id)) throw Error("Vault key context unavailable");
    return Buffer.from("wbot:customer-whatsapp-auth:railway-wrap-v1:" + id);
  }
  return {
    keyId,
    async generate(id) {
      const context = aad(id);
      const plaintext = randomBytes(32);
      try {
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key, iv);
        cipher.setAAD(context);
        const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
        return {plaintext, wrapped:Buffer.concat([Buffer.from([1]),iv,cipher.getAuthTag(),ciphertext])};
      } catch (error) { plaintext.fill(0); throw error; }
    },
    async unwrap(id, wrapped) {
      const context = aad(id);
      if (!Buffer.isBuffer(wrapped) || wrapped.length !== 61 || wrapped[0] !== 1)
        throw Error("Invalid wrapped vault key");
      const decipher = createDecipheriv("aes-256-gcm",key,wrapped.subarray(1,13));
      decipher.setAAD(context);
      decipher.setAuthTag(wrapped.subarray(13,29));
      return Buffer.concat([decipher.update(wrapped.subarray(29)),decipher.final()]);
    },
    destroy() { destroyed = true; key.fill(0); }
  };
}
