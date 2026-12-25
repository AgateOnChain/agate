import type { Metadata } from "next";
import { Opened } from "@/components/tx/Opened";

export const metadata: Metadata = {
  title: "Transaction",
  description: "What one Solana transaction moved: every transfer, burn and mint in order, the balance changes and the programs that ran.",
};

/** The same page for every transaction. Which one it shows stands behind the # and is read in the browser. */
export default function Page() {
  return <Opened />;
}
