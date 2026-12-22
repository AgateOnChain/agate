import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TreasuryDashboard } from "@/components/treasury/TreasuryDashboard";
import { AGATE_TOKEN } from "@/lib/registry/agate";
import { projectBySlug, treasuryProjects } from "@/lib/registry/projects";

// Agate's own reading is the Treasury page. Every other project with published wallets is read here.
const listed = () => treasuryProjects().filter((p) => p.slug !== AGATE_TOKEN.slug);

export function generateStaticParams() {
  return listed().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/projects/[slug]/treasury">): Promise<Metadata> {
  const { slug } = await params;
  const project = projectBySlug(slug);
  if (!project?.treasury) return { title: "Treasury reading" };
  return {
    title: `${project.name} treasury reading`,
    description: `Fee claims, their split and every burn of ${project.symbol}, read from the wallets ${project.name} has published. Stated policy next to observed transfers.`,
  };
}

async function Dashboard({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = projectBySlug(slug);
  if (!project?.treasury || project.slug === AGATE_TOKEN.slug) notFound();
  return <TreasuryDashboard project={project} />;
}

export default function Page({ params }: PageProps<"/projects/[slug]/treasury">) {
  return (
    <Suspense fallback={<div className="page" style={{ minHeight: "70vh" }} />}>
      <Dashboard params={params} />
    </Suspense>
  );
}
