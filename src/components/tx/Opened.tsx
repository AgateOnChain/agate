"use client";

import { useLookedUp } from "@/lib/client/look";
import { TX_PATH } from "@/lib/look";
import { NothingOpen } from "../NothingOpen";
import { SealedNote } from "../Sealed";
import { TxView } from "./TxView";

export function Opened() {
  const sig = useLookedUp(TX_PATH);
  if (sig === null) return <div className="page" style={{ minHeight: "70vh" }} />;
  if (sig === "") return <NothingOpen title="No transaction is open." text="Paste a transaction signature, and Agate lists what it moved." />;
  return (
    <>
      <TxView key={sig} sig={sig} />
      <SealedNote />
    </>
  );
}
