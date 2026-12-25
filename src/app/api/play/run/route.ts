import { stageOf } from "@/lib/play/score";
import { PlayError } from "@/lib/server/play/ranking";
import { play } from "@/lib/server/play/route";
import { ticketFor } from "@/lib/server/play/run";

/** Starts a run: a signed ticket that names the song, its level and the time. */
export async function POST(request: Request) {
  return play(request, async (store, { song, level }) => {
    const played = stageOf(song, level);
    if (!played) throw new PlayError("There is no such song.");
    return { run: ticketFor(played.stage, store.secret) };
  });
}
