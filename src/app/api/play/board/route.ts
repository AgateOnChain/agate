import type { BoardResponse } from "@/lib/play/api";
import { isBoard } from "@/lib/play/score";
import { readBoard } from "@/lib/server/play/ranking";
import { refuse } from "@/lib/server/play/route";
import { store } from "@/lib/server/play/store";
import { fail, guard, ok } from "@/lib/server/respond";

/** One ranking: names and points, the same for every visitor. */
export async function GET(request: Request) {
  const limited = guard(request, "board");
  if (limited) return limited;
  const board = new URL(request.url).searchParams.get("board") ?? "all";
  if (!isBoard(board)) return fail("INVALID_INPUT", "There is no such ranking.");
  const db = store();
  if (!db) return ok({ open: false, board, players: 0, rows: [] } satisfies BoardResponse, 60);
  try {
    return ok(await readBoard(db, board), 10, 20);
  } catch (err) {
    return refuse(err);
  }
}
