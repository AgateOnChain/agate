import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/demo/Demo.module.css";
import sheet from "@/components/Sheet.module.css";
import { siteOrigin } from "@/lib/site";
import poster from "../../../../public/demo/agate-demo.jpg";

/** The recording, at an address that stays: launch pages and posts link to the file itself. */
const VIDEO = { src: "/demo/agate-demo.mp4", width: 1920, height: 1080, seconds: 20 };

const title = "Demo";
const description = "A short recording of Agate: paste a token, replay its transfers and see who holds it.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    type: "website",
    siteName: "Agate",
    locale: "en",
    title: "Agate in 20 seconds",
    description,
    images: [{ url: poster.src, width: poster.width, height: poster.height, alt: "A token drawn as a cut stone, with its largest owners beside it" }],
    videos: [{ url: new URL(VIDEO.src, siteOrigin()), width: VIDEO.width, height: VIDEO.height, type: "video/mp4" }],
  },
  twitter: { card: "summary_large_image", title: "Agate in 20 seconds", description, images: [poster.src] },
};

export default function Page() {
  return (
    <div className={`page ${sheet.sheet}`}>
      <header className={sheet.head}>
        <h1 className="t-section">Agate in {VIDEO.seconds} seconds</h1>
        <p className="t-lead">Paste a token, replay its transfers and see who holds it.</p>
      </header>

      <figure className={styles.figure}>
        <video
          className={styles.video}
          src={VIDEO.src}
          poster={poster.src}
          width={VIDEO.width}
          height={VIDEO.height}
          controls
          playsInline
          preload="metadata"
          aria-describedby="demo-shows"
        />
        <figcaption id="demo-shows" className={styles.caption}>
          A screen recording of this site from 26 December 2026. It opens the token JTO from the search field, replays some of its latest transfers and ends on the
          list of its largest owners. Nobody speaks, the only sound is the clicks.
        </figcaption>
      </figure>

      <div className={styles.actions}>
        <Link className="btn btn-primary" href="/roots">
          Try it yourself
        </Link>
        <a className="btn btn-line" href={VIDEO.src} download>
          Download the video
        </a>
      </div>
    </div>
  );
}
