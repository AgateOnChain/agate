"use client";

import { useState } from "react";
import { Emblem } from "@/components/Emblem";
import styles from "./Brand.module.css";

/**
 * The emblem on its two grounds. It rests until the visitor asks to see how it appears:
 * the bands then settle outward from the core, once.
 */
export function EmblemPlates() {
  const [run, setRun] = useState(0);

  return (
    <>
      <div className={styles.plates}>
        <figure className={`paper ${styles.plate}`}>
          <div className={styles.stage}>
            <Emblem key={run} size={148} animated={run > 0} title="The Agate emblem in near-black" />
          </div>
          <figcaption className={styles.caption}>
            <span>On light grounds</span>
            <a className="link" href="/brand/agate-emblem-dark.svg" download>
              SVG, dark
            </a>
          </figcaption>
        </figure>
        <figure className={`night ${styles.plate}`}>
          <div className={styles.stage}>
            <Emblem key={run} size={148} animated={run > 0} title="The Agate emblem in cream" />
          </div>
          <figcaption className={styles.caption}>
            <span>On dark grounds</span>
            <a className="link" href="/brand/agate-emblem-light.svg" download>
              SVG, light
            </a>
          </figcaption>
        </figure>
      </div>
      <div className={styles.under}>
        <p>
          A cut agate: two bands around a core. It is one colour and has no gradients, so it holds at the size of a browser tab and on any ground. When it first appears, the bands settle
          outward from the core, once, in about a second. It never loops.
        </p>
        <button type="button" className={`btn btn-line btn-small ${styles.play}`} onClick={() => setRun((n) => n + 1)}>
          Play the motion
        </button>
        <p className={styles.still}>Motion is reduced on this device, so the emblem appears complete.</p>
      </div>
    </>
  );
}
