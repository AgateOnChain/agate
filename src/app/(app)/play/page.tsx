import type { Metadata } from "next";
import { Play } from "@/components/play/Play";
import styles from "@/components/play/Page.module.css";

export const metadata: Metadata = {
  title: "Play",
  description: "Play six famous melodies on a stone. Hit the marks in time, open it layer by layer and enter the public ranking with nothing but a name.",
};

export default function Page() {
  return (
    <div className={`page ${styles.play}`}>
      <Play />
    </div>
  );
}
