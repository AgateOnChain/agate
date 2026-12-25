import { changePlayer, deletePlayer } from "@/lib/server/play/ranking";
import { play } from "@/lib/server/play/route";

/** Shows a player their own entry and changes its name or payout address. */
export async function POST(request: Request) {
  return play(request, (store, input) => changePlayer(store, input));
}

/** Removes the entry with everything that belongs to it. */
export async function DELETE(request: Request) {
  return play(request, async (store, { key }) => {
    await deletePlayer(store, key);
    return { deleted: true };
  });
}
