import type { Metadata } from "next";
import { Suspense } from "react";
import { TxView } from "@/components/tx/TxView";

export const metadata: Metadata = {
  title: "Transaction",
  description: "What one Solana transaction moved: every transfer, burn and mint in order, the balance changes and the programs that ran.",
};

async function View({ params }: { params: Promise<{ sig: string }> }) {
  const { sig } = await params;
  return <TxView sig={decodeURIComponent(sig)} />;
}

export default function Page({ params }: PageProps<"/tx/[sig]">) {
  return (
    <Suspense fallback={<div className="page" style={{ minHeight: "70vh" }} />}>
      <View params={params} />
    </Suspense>
  );
}
