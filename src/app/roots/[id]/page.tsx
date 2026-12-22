import type { Metadata } from "next";
import { Suspense } from "react";
import { RootsExplorer } from "@/components/roots/RootsExplorer";

export const metadata: Metadata = {
  title: "Roots explorer",
  description: "Observed transfers to and from a Solana address, drawn as a network with the evidence for every line.",
};

async function Explorer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RootsExplorer id={decodeURIComponent(id)} />;
}

export default function Page({ params }: PageProps<"/roots/[id]">) {
  return (
    <Suspense fallback={<div className="page" style={{ minHeight: "70vh" }} />}>
      <Explorer params={params} />
    </Suspense>
  );
}
