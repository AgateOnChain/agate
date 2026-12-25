import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 16, children, ...rest }: P) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconSearch = (p: P) => (
  <Svg {...p}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="m10.5 10.5 3 3" />
  </Svg>
);
export const IconMenu = (p: P) => (
  <Svg {...p}>
    <path d="M2.5 5.5h11M2.5 10.5h11" />
  </Svg>
);
export const IconClose = (p: P) => (
  <Svg {...p}>
    <path d="m3.5 3.5 9 9M12.5 3.5l-9 9" />
  </Svg>
);
export const IconCopy = (p: P) => (
  <Svg {...p}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.8" />
    <path d="M10.5 5.5V4.3a1.8 1.8 0 0 0-1.8-1.8H4.3a1.8 1.8 0 0 0-1.8 1.8v4.4a1.8 1.8 0 0 0 1.8 1.8h1.2" />
  </Svg>
);
export const IconCheck = (p: P) => (
  <Svg {...p}>
    <path d="m3 8.5 3.2 3.2L13 4.8" />
  </Svg>
);
export const IconExternal = (p: P) => (
  <Svg {...p}>
    <path d="M6.5 3.5h-2a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-2M9.5 2.5h4v4M13.2 2.8 7.5 8.5" />
  </Svg>
);
export const IconStar = ({ filled, ...p }: P & { filled?: boolean }) => (
  <Svg {...p} fill={filled ? "currentColor" : "none"}>
    <path d="m8 2 1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3l-3.7 2 .8-4.1L2 6.3l4.2-.5Z" />
  </Svg>
);
export const IconPlus = (p: P) => (
  <Svg {...p}>
    <path d="M8 3v10M3 8h10" />
  </Svg>
);
export const IconMinus = (p: P) => (
  <Svg {...p}>
    <path d="M3 8h10" />
  </Svg>
);
export const IconFit = (p: P) => (
  <Svg {...p}>
    <path d="M2.5 6V3.5a1 1 0 0 1 1-1H6M10 2.5h2.5a1 1 0 0 1 1 1V6M13.5 10v2.5a1 1 0 0 1-1 1H10M6 13.5H3.5a1 1 0 0 1-1-1V10" />
  </Svg>
);
export const IconBack = (p: P) => (
  <Svg {...p}>
    <path d="M6.5 3.5 2.5 7.5l4 4M2.5 7.5h7a4 4 0 0 1 4 4v1" />
  </Svg>
);
export const IconArrowIn = (p: P) => (
  <Svg {...p}>
    <path d="M13 3 5 11M5 5v6h6" />
  </Svg>
);
export const IconArrowOut = (p: P) => (
  <Svg {...p}>
    <path d="m3 13 8-8M5 5h6v6" />
  </Svg>
);
export const IconChevron = (p: P) => (
  <Svg {...p}>
    <path d="m6 3.5 4.5 4.5L6 12.5" />
  </Svg>
);
export const IconList = (p: P) => (
  <Svg {...p}>
    <path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01" />
  </Svg>
);
export const IconGraph = (p: P) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="2.2" />
    <path d="M2 4.5c2 0 2.6 2 4 2.6M2 11.5c2 0 2.6-2 4-2.6M14 3.5c-2 0-2.6 3-4 3.6M14 8h-3.8M14 12.5c-2 0-2.6-3-4-3.6" />
  </Svg>
);
export const IconPlay = (p: P) => (
  <Svg {...p}>
    <path d="M5 3.25v9.5L12.5 8z" />
  </Svg>
);
export const IconPause = (p: P) => (
  <Svg {...p}>
    <path d="M5.5 3.5v9M10.5 3.5v9" />
  </Svg>
);
export const IconStepBack = (p: P) => (
  <Svg {...p}>
    <path d="M11.5 3.5v9L5 8zM4 3.5v9" />
  </Svg>
);
export const IconStepForward = (p: P) => (
  <Svg {...p}>
    <path d="M4.5 3.5v9L11 8zM12 3.5v9" />
  </Svg>
);
export const IconFlame = (p: P) => (
  <Svg {...p}>
    <path d="M8.2 2c.4 2.3 3.8 3.6 3.8 7.2A4 4 0 0 1 8 13.4a4 4 0 0 1-4-4.1c0-1.6.8-2.6 1.6-3.4.2 1 .7 1.6 1.4 1.9C6.8 5.8 7 3.6 8.2 2Z" />
  </Svg>
);
export const IconHammer = (p: P) => (
  <Svg {...p}>
    <path d="M9 2.6 13.4 7l-2.1 2.1-4.4-4.4c-.8-.8-1.8-1-3-.8C5.3 2.2 7.4 1.7 9 2.6Z" />
    <path d="m8.6 6.4-6 6 1 1 6-6" />
  </Svg>
);
export const IconVault = (p: P) => (
  <Svg {...p}>
    <rect x="2.5" y="3" width="11" height="9.5" rx="2" />
    <circle cx="8" cy="7.75" r="2.1" />
    <path d="M8 5.65v-.9M8 10.75v-.9M10.1 7.75h.9M5 7.75h.9" />
  </Svg>
);
export const IconBook = (p: P) => (
  <Svg {...p}>
    <path d="M3.5 11.8V4a1.5 1.5 0 0 1 1.5-1.5h7.5v8H5a1.5 1.5 0 0 0 0 3h7.5v-3" />
  </Svg>
);
export const IconBranch = (p: P) => (
  <Svg {...p}>
    <circle cx="4.5" cy="3.7" r="1.5" />
    <circle cx="4.5" cy="12.3" r="1.5" />
    <circle cx="11.5" cy="5.7" r="1.5" />
    <path d="M4.5 5.2v5.6M11.5 7.2c0 2-1.6 2.5-3.5 2.7-1.6.2-3.5.5-3.5 1.2" />
  </Svg>
);

/* The marks of the two services, only used on links to them. */

export const IconGitHub = ({ size = 16, ...rest }: P) => (
  <svg viewBox="0 0 16 16" width={size} height={size} fill="currentColor" aria-hidden="true" focusable="false" {...rest}>
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
  </svg>
);
export const IconX = ({ size = 16, ...rest }: P) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" focusable="false" {...rest}>
    <path d="M17.75 3h3.07l-6.71 7.67L22 21h-6.18l-4.84-6.33L5.44 21H2.37l7.18-8.2L2 3h6.34l4.37 5.78L17.75 3Zm-1.08 16.17h1.7L7.4 4.74H5.58l11.09 14.43Z" />
  </svg>
);
