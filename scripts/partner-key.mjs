/* Makes the partner's key. The secret goes into .env.partner, the public half into .env.local. Neither file is committed. */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { CipherSuite, AEAD_AES_128_GCM, KDF_HKDF_SHA256, KEM_DHKEM_P256_HKDF_SHA256 } from "hpke";
import { KeyConfig } from "ohttp-ts";

const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const put = (text, name, value) => {
  const line = `${name}=${value}`;
  return new RegExp(`^${name}=.*$`, "m").test(text) ? text.replace(new RegExp(`^${name}=.*$`, "m"), line) : `${text}${text && !text.endsWith("\n") ? "\n" : ""}${line}\n`;
};

const partner = read(".env.partner");
const keyId = (Number(/^PARTNER_KEY_ID=(\d+)$/m.exec(partner)?.[1] ?? 0) % 255) + 1;
const seed = randomBytes(32);
const token = /^PARTNER_TOKEN=(.+)$/m.exec(partner)?.[1] ?? randomBytes(24).toString("base64url");
const config = await KeyConfig.derive(new CipherSuite(KEM_DHKEM_P256_HKDF_SHA256, KDF_HKDF_SHA256, AEAD_AES_128_GCM), seed, keyId);
const publicKey = Buffer.from(KeyConfig.serialize(config)).toString("base64");

writeFileSync(".env.partner", put(put(put(partner, "PARTNER_SEED", seed.toString("base64")), "PARTNER_KEY_ID", keyId), "PARTNER_TOKEN", token), { mode: 0o600 });
let site = read(".env.local");
site = put(put(site, "NEXT_PUBLIC_PARTNER_KEY", publicKey), "PARTNER_TOKEN", token);
if (!/^PARTNER_URL=/m.test(site)) site = put(site, "PARTNER_URL", "http://localhost:8787");
writeFileSync(".env.local", site, { mode: 0o600 });
console.log(`Key ${keyId} is ready. The secret is in .env.partner, the public half in .env.local.`);
