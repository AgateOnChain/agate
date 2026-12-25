/**
 * Where an address and a transaction open.
 *
 * What someone looks up stands behind the #. A browser keeps that part of an address to itself: it is in
 * no request, so Agate's server is asked for the same page whoever or whatever is looked up.
 */
export const ROOTS_PATH = "/roots/open";
export const TX_PATH = "/tx";

export const rootsHref = (address: string) => `${ROOTS_PATH}#${address}`;
export const txHref = (signature: string) => `${TX_PATH}#${signature}`;
export const lookHref = (id: string, kind: "address" | "signature") => (kind === "signature" ? txHref(id) : rootsHref(id));
