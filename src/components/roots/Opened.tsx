"use client";

import { useLookedUp } from "@/lib/client/look";
import { ROOTS_PATH } from "@/lib/look";
import { NothingOpen } from "../NothingOpen";
import { SealedNote } from "../Sealed";
import { RootsExplorer } from "./RootsExplorer";

export function Opened() {
  const id = useLookedUp(ROOTS_PATH);
  if (id === null) return <div className="page" style={{ minHeight: "70vh" }} />;
  if (id === "") return <NothingOpen title="No address is open." text="Paste a wallet or a token mint, and Agate draws where its value came from and where it went." />;
  return (
    <>
      <RootsExplorer key={id} id={id} />
      <SealedNote />
    </>
  );
}
