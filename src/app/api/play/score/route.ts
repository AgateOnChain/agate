import { handIn } from "@/lib/server/play/ranking";
import { play } from "@/lib/server/play/route";

/** Hands in a run. The answer has the points the server worked out and the player's places. */
export async function POST(request: Request) {
  return play(request, (store, input) => handIn(store, input));
}
