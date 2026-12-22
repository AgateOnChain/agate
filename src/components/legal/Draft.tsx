import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";
import { LEGAL_UPDATED } from "@/lib/site";

/** Every legal text carries this until the founder and a lawyer have reviewed it. */
export function DraftNotice() {
  return (
    <p className={`${sheet.notice} ${reading.draft}`} role="note">
      <strong>Draft.</strong> This text has not been reviewed by the founder or a lawyer yet. It describes how this preview works today and is not a final legal document. The operator&apos;s name and contact details are not
      published yet.
    </p>
  );
}

export function Updated() {
  return <p className={reading.updated}>Last changed on {LEGAL_UPDATED}</p>;
}

/** What is still missing, at the end of a legal text. */
export function OpenPoints({ points }: { points: string[] }) {
  return (
    <>
      <h2 id="open">Still open</h2>
      <p>These points have to be settled before this text can apply. They are listed so that nobody mistakes the draft for a final text.</p>
      <ul>
        {points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </>
  );
}
