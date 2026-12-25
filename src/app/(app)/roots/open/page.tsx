import type { Metadata } from "next";
import { Opened } from "@/components/roots/Opened";

export const metadata: Metadata = {
  title: "Roots explorer",
  description: "Observed transfers to and from a Solana address, drawn as a network with the evidence for every line.",
};

/** The same page for every address. Which one it draws stands behind the # and is read in the browser. */
export default function Page() {
  return <Opened />;
}
