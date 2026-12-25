/**
 * Whether this copy of Agate answers lookups itself instead of passing them on sealed to a partner.
 *
 * It has to be switched on when the site is built, with NEXT_PUBLIC_OPEN_LOOKUPS=1, and a partner's key
 * always wins over it. So a private copy that lost its partner says that it cannot answer and never
 * falls back to asking in the open. Where this is true, no page may say that a lookup is private.
 */
export const OPEN_LOOKUPS = process.env.NEXT_PUBLIC_OPEN_LOOKUPS === "1" && !process.env.NEXT_PUBLIC_PARTNER_KEY;

/** What an open question is called on the wire. */
export const OPEN_TYPE = "text/plain";

/** The page that says what Agate sees of a lookup, as every menu names it. */
export const LOOKUPS_LABEL = OPEN_LOOKUPS ? "Your searches" : "Private lookups";
