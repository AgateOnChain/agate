import type { Recording } from "@/lib/home/recorded";

/**
 * The reading of Agate's own wallets that the home page shows.
 *
 * Null until the token exists: the home page then shows a plain "not launched" state
 * and an illustration, and no figures. After launch:
 *
 *   1. fill in `launch` in `src/lib/registry/agate.ts`
 *   2. run `AGATE_RECORD=agate npm run test:live -- record-treasury`
 *   3. import the file it writes here and export it instead of null:
 *
 *      import recording from "./agate-treasury.json";
 *      export const OWN_RECORDING = recording as unknown as Recording;
 */
export const OWN_RECORDING: Recording | null = null;
