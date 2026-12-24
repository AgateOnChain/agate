import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import styles from "@/components/brand/Brand.module.css";
import { EmblemPlates } from "@/components/brand/EmblemPlates";
import { Emblem, Wordmark } from "@/components/Emblem";
import sheet from "@/components/Sheet.module.css";
import { BRAND_COLOURS } from "@/lib/agate/palette";
import { emblemPaths } from "@/lib/agate/shape";
import { WORDMARK } from "@/lib/agate/wordmark";
import { AGATE_TOKEN } from "@/lib/registry/agate";

export const metadata: Metadata = {
  title: "Brand",
  description: "Agate's emblem and logo as files, with the rules for using them: clear space, colours, type and the pictures for profiles and link previews.",
};

const symbol = `$${AGATE_TOKEN.symbol}`;
const launched = AGATE_TOKEN.launch !== null;

// The logo's own measures, in the units of the emblem's square. The clear-space drawing is made from them.
const UNIT = 100;
const NAME_SIZE = UNIT * 0.8;
const NAME_X = UNIT + NAME_SIZE * 0.36;
const NAME_BASELINE = UNIT / 2 + ((WORDMARK.capHeight / 1000) * NAME_SIZE) / 2;
const LOGO_WIDTH = NAME_X + (WORDMARK.width / 1000) * NAME_SIZE;
const CLEAR = UNIT / 2;
const EMBLEM = emblemPaths(UNIT);

const RULES: { term: string; text: string }[] = [
  { term: "One colour", text: "Dark brown on light grounds, cream on dark ones. Plain black and white where colour is not available. No gradients, shadows or outlines." },
  { term: "Its own shape", text: "Do not redraw, stretch, rotate or crop the emblem, and do not rebuild the name in another typeface." },
  { term: "Room to stand", text: "Keep the clear space. On a picture, place the logo on a calm area that is clearly light or clearly dark." },
  { term: "The emblem alone", text: "Where space is tight, as in an icon or a profile picture, use the emblem without the name." },
  { term: "No borrowed standing", text: "Do not use the logo in a way that suggests Agate is a partner of a project, endorses it or has rated it." },
  { term: "Writing the name", text: `Agate, with a capital A. All capitals are kept for the banner and for the symbol ${symbol}.` },
];

export default function Page() {
  return (
    <div className={`page ${sheet.sheet}`}>
      <header className={sheet.head}>
        <h1 className="t-section">Brand</h1>
        <p className="t-lead">The emblem, the logo and the rules for using them. Every file here is built by a script from the same drawing the site uses.</p>
      </header>

      <section aria-labelledby="emblem-title">
        <h2 id="emblem-title" className={sheet.title}>
          The emblem
        </h2>
        <EmblemPlates />
      </section>

      <section aria-labelledby="logo-title" className={sheet.section}>
        <h2 id="logo-title" className={sheet.title}>
          The logo
        </h2>
        <div className={styles.plates}>
          <figure className={`paper ${styles.plate}`}>
            <div className={styles.stage}>
              <Wordmark size={64} />
            </div>
            <figcaption className={styles.caption}>
              <span>On light grounds</span>
              <span className={styles.files}>
                <a className="link" href="/brand/agate-logo-dark.svg" download>
                  SVG, dark
                </a>
                <a className="link" href="/brand/agate-logo-on-paper.png" download>
                  PNG on white
                </a>
              </span>
            </figcaption>
          </figure>
          <figure className={`night ${styles.plate}`}>
            <div className={styles.stage}>
              <Wordmark size={64} />
            </div>
            <figcaption className={styles.caption}>
              <span>On dark grounds</span>
              <span className={styles.files}>
                <a className="link" href="/brand/agate-logo-light.svg" download>
                  SVG, light
                </a>
                <a className="link" href="/brand/agate-logo-on-stone.png" download>
                  PNG on black
                </a>
              </span>
            </figcaption>
          </figure>
        </div>
        <div className={styles.under}>
          <p>
            The name is set in Inter Medium, drawn as an outline and spaced by hand, so it has the same shape on every machine. Its letters stand at 0.8 of the emblem&apos;s height, and the gap
            between emblem and name is a good third of that.
          </p>
        </div>
      </section>

      <section aria-labelledby="space-title" className={sheet.section}>
        <h2 id="space-title" className={sheet.title}>
          Space and size
        </h2>
        <div className={styles.space}>
          <svg
            className={styles.diagram}
            viewBox={`${-CLEAR} ${-CLEAR} ${LOGO_WIDTH + 2 * CLEAR} ${UNIT + 2 * CLEAR}`}
            role="img"
            aria-label="The logo with a band around it that stays clear. The band is half as wide as the emblem is tall."
          >
            <rect x={-CLEAR} y={-CLEAR} width={LOGO_WIDTH + 2 * CLEAR} height={UNIT + 2 * CLEAR} className={styles.clear} />
            <rect x={0} y={0} width={LOGO_WIDTH} height={UNIT} className={styles.box} />
            <rect x={-CLEAR} y={-CLEAR} width={CLEAR} height={CLEAR} className={styles.unit} />
            <g fill="currentColor">
              {EMBLEM.map((p) => (
                <path key={p.tone} d={p.d} fillRule="evenodd" />
              ))}
              <path transform={`translate(${NAME_X} ${NAME_BASELINE}) scale(${NAME_SIZE / 1000})`} d={WORDMARK.d} />
            </g>
          </svg>
          <dl className={styles.sizes}>
            <div>
              <dt>Clear space</dt>
              <dd>Keep the shaded band free of text, pictures and edges. It is half as wide as the emblem is tall. The dashed square shows that measure.</dd>
            </div>
            <div>
              <dt>Smallest logo</dt>
              <dd>20 pixels tall on a screen. Below that, use the emblem alone.</dd>
              <span className={styles.sample}>
                <Wordmark size={20} />
              </span>
            </div>
            <div>
              <dt>Smallest emblem</dt>
              <dd>16 pixels, the size of a browser tab icon.</dd>
              <span className={styles.sample}>
                <Emblem size={16} />
              </span>
            </div>
          </dl>
        </div>
      </section>

      <section aria-labelledby="colour-title" className={sheet.section}>
        <h2 id="colour-title" className={sheet.title}>
          Colour
        </h2>
        <p className={sheet.note}>Black on white, and the bright layers of a cut agate. Green, red and teal appear only where they tell the reader something. Each colour has a value for light pages and one for dark sections.</p>
        <ul className={styles.colours}>
          {BRAND_COLOURS.map((c) => {
            const ground = c.token === "--bg";
            return (
              <li key={c.token}>
                <span className={styles.swatches} aria-hidden="true">
                  <span style={{ background: ground ? c.paper : BRAND_COLOURS[0].paper }}>{!ground && <i style={{ background: c.paper }} />}</span>
                  <span style={{ background: ground ? c.night : BRAND_COLOURS[0].night }}>{!ground && <i style={{ background: c.night }} />}</span>
                </span>
                <strong>{c.name}</strong>
                <p>{c.use}</p>
                <span className={`exact ${styles.hex}`}>
                  <span>Light</span>
                  <span>{c.paper}</span>
                  <span>Dark</span>
                  <span>{c.night}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="type-title" className={sheet.section}>
        <h2 id="type-title" className={sheet.title}>
          Type
        </h2>
        <dl className={styles.type}>
          <div>
            <dt className="t-product">Follow the roots.</dt>
            <dd>
              <strong>San Francisco and Inter</strong>
              Apple devices show the site in their own typeface, San Francisco. Every other device shows it in Inter. Text at weight 400, headings and the name at 500, with tight spacing at large
              sizes. No bold headlines and no capitals for labels.
            </dd>
          </div>
          <div>
            <dt className={`exact ${styles.specimenExact}`}>TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA</dt>
            <dd>
              <strong>Addresses</strong>
              The same typeface at normal spacing, with digits of one width and without ligatures, so a reader can compare them character by character. The line shown is the address of the SPL Token program.
            </dd>
          </div>
          <div>
            <dt className={`num ${styles.specimenNum}`}>1,000,000,000.000000</dt>
            <dd>
              <strong>Numbers</strong>
              Every digit has the same width, so amounts line up in a column and do not jump while they load.
            </dd>
          </div>
        </dl>
        <p className={sheet.note}>San Francisco belongs to Apple. The site uses it only where a device already has it, and it is part of no file here. Inter is open, under the SIL Open Font License, and is served from this site.</p>
      </section>

      <section aria-labelledby="pictures-title" className={sheet.section}>
        <h2 id="pictures-title" className={sheet.title}>
          Pictures
        </h2>
        <figure className={styles.picture}>
          <Image
            src="/brand/agate-x-banner-1500x500.png"
            width={1500}
            height={500}
            sizes="(max-width: 1440px) 100vw, 1312px"
            alt="Banner: the Agate emblem in white above the name in capitals, on bands of black stone with glowing seams."
          />
          <figcaption className={styles.caption}>
            <span>Profile banner, 1500 by 500 pixels. The emblem and the name stay in the middle, clear of a profile picture at the lower left.</span>
            <a className="link" href="/brand/agate-x-banner-1500x500.png" download>
              PNG
            </a>
          </figcaption>
        </figure>
        <div className={styles.pair}>
          <figure className={styles.picture}>
            <Image
              src="/brand/agate-social-preview-1200x630.png"
              width={1200}
              height={630}
              sizes="(max-width: 640px) 100vw, 66vw"
              alt="Link preview: the Agate logo, the lines Follow the roots and See where value flows, and On-chain intelligence for Solana, next to a cut agate with bright orange bands."
            />
            <figcaption className={styles.caption}>
              <span>Link preview, 1200 by 630 pixels. A shared link to this site unfolds into it.</span>
              <a className="link" href="/brand/agate-social-preview-1200x630.png" download>
                PNG
              </a>
            </figcaption>
          </figure>
          <figure className={styles.picture}>
            <div className={styles.round}>
              <Image src="/brand/agate-avatar-1024.png" width={1024} height={1024} sizes="(max-width: 640px) 100vw, 34vw" alt="Profile picture: the Agate emblem in white on black." />
            </div>
            <figcaption className={styles.caption}>
              <span>Profile picture, with its round crop.</span>
              <span className={styles.files}>
                <a className="link" href="/brand/agate-avatar-1024.png" download>
                  PNG
                </a>
                <a className="link" href="/brand/agate-avatar.svg" download>
                  SVG
                </a>
              </span>
            </figcaption>
          </figure>
        </div>
        <p className={sheet.note}>The stone in these pictures is not a photograph. The script computes it from a fixed starting number, so it comes out the same every time.</p>
      </section>

      <section aria-labelledby="rules-title" className={sheet.section}>
        <h2 id="rules-title" className={sheet.title}>
          Rules
        </h2>
        <dl className={styles.rules}>
          {RULES.map((r) => (
            <div key={r.term}>
              <dt>{r.term}</dt>
              <dd>{r.text}</dd>
            </div>
          ))}
        </dl>
        <p className={sheet.note}>
          {launched ? (
            <>
              The only {symbol} token is the one whose mint address is on <Link className="link" href="/treasury">the Treasury page</Link>. A token with the same name and another address is not
              from this project, whatever logo it shows.
            </>
          ) : (
            <>
              {symbol} has not launched and has no mint address. A token that uses the name or this emblem today does not come from this project. At launch the address is published on{" "}
              <Link className="link" href="/treasury">the Treasury page</Link>.
            </>
          )}
        </p>
      </section>
    </div>
  );
}
