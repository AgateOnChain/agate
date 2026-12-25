import { openPartner } from "./handle";

/**
 * The partner with the key its Supabase project made for it, so that nobody has ever seen or copied the secret.
 * `supabase/migrations` makes the key in the project's vault, together with the one function that hands it out.
 * Supabase puts the address and the project's own key into the environment of every function.
 */
export async function partnerFromVault() {
  const key: unknown = JSON.parse(process.env.SUPABASE_SECRET_KEYS || "{}").default;
  if (typeof key !== "string") throw new Error("There is neither a PARTNER_SEED nor a Supabase project to take the key from.");
  const response = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/partner_settings`, {
    method: "POST",
    headers: { apikey: key, "content-type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error(`The project's vault answered with ${response.status}.`);
  const settings: Record<string, string | undefined> = (await response.json()) ?? {};
  return openPartner({ seed: settings.partner_seed ?? "", keyId: Number(settings.partner_key_id || 1), tokenHash: settings.partner_token_sha256 });
}
