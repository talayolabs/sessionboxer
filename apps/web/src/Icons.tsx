import type { ReactNode } from "react";

export type IconName =
  | "desktop"
  | "code"
  | "prs"
  | "verification"
  | "scheduled"
  | "terminal"
  | "app"
  | "context"
  | "snapshot"
  | "fork"
  | "pull"
  | "settings"
  | "stop"
  | "resume"
  | "delete"
  | "image"
  | "usb"
  | "windows"
  | "apple"
  | "pin"
  | "folder"
  | "folder-plus"
  | "copy"
  | "width-narrow"
  | "width-wide"
  | "width-full"
  | "plus"
  | "minus"
  | "external"
  | "download"
  | "chevron-down"
  | "chevron-right"
  | "density-compact"
  | "density-medium"
  | "density-expanded";

/** Feather-style outline glyphs (24-unit grid, `currentColor` strokes). */
const GLYPHS: Record<IconName, ReactNode> = {
  desktop: (
    <>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  code: <path d="M16 18l6-6-6-6M8 6l-6 6 6 6" />,
  // Lucide: rectangle-vertical, square, rectangle-horizontal, plus, minus, external-link, download, chevron-down, chevron-right.
  "width-narrow": <rect x="6" y="2" width="12" height="20" rx="2" />,
  "width-wide": <rect x="3" y="3" width="18" height="18" rx="2" />,
  "width-full": <rect x="2" y="6" width="20" height="12" rx="2" />,
  plus: <path d="M5 12h14M12 5v14" />,
  minus: <path d="M5 12h14" />,
  external: <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />,
  download: <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />,
  "chevron-down": <path d="m6 9 6 6 6-6" />,
  "chevron-right": <path d="m9 18 6-6-6-6" />,
  // Tabler: baseline-density-small / -medium / -large.
  "density-compact": <path d="M4 3h16M4 9h16M4 15h16M4 21h16" />,
  "density-medium": <path d="M4 4h16M4 12h16M4 20h16" />,
  "density-expanded": <path d="M4 4h16M4 20h16" />,
  copy: (
    <>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </>
  ),
  prs: (
    <>
      <circle cx="18" cy="18" r="3" />
      <circle cx="6" cy="6" r="3" />
      <path d="M13 6h3a2 2 0 0 1 2 2v7M6 9v12" />
    </>
  ),
  verification: (
    <>
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </>
  ),
  scheduled: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  terminal: (
    <>
      <path d="M4 17l6-6-6-6" />
      <path d="M12 19h8" />
    </>
  ),
  app: (
    <>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="M2 9h20M6 6.5h.01M9 6.5h.01" />
    </>
  ),
  context: (
    <>
      <path d="M12 2l10 5-10 5L2 7l10-5z" />
      <path d="M2 17l10 5 10-5M2 12l10 5 10-5" />
    </>
  ),
  snapshot: (
    <>
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </>
  ),
  fork: (
    <>
      <circle cx="12" cy="18" r="3" />
      <circle cx="6" cy="6" r="3" />
      <circle cx="18" cy="6" r="3" />
      <path d="M18 9a9 9 0 0 1-9 9M6 9a9 9 0 0 0 9 9" />
    </>
  ),
  pull: <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>
  ),
  stop: <rect x="5" y="5" width="14" height="14" rx="2" />,
  resume: <path d="M6 4l14 8-14 8V4z" />,
  delete: <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />,
  image: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="M21 15l-5-5L5 21" />
    </>
  ),
  usb: (
    <>
      <path d="M12 18V3M12 3l-2.5 3M12 3l2.5 3" />
      <path d="M12 14l5-2.5V9M12 17l-5-2.5v-2" />
      <circle cx="17" cy="7.5" r="1.5" />
      <rect x="5.5" y="10" width="3" height="3" />
      <circle cx="12" cy="20" r="2" />
    </>
  ),
  pin: (
    <>
      <path d="M9 3h6l-1 7 3 3H7l3-3-1-7z" />
      <path d="M12 13v8" />
    </>
  ),
  windows: (
    <>
      <path d="M3 5.5l7.5-1v7H3zM12 4.3L21 3v8.5h-9zM3 12.5h7.5v7L3 18.5zM12 12.5h9V21l-9-1.3z" />
    </>
  ),
  folder: <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />,
  "folder-plus": (
    <>
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
      <path d="M12 11v6M9 14h6" />
    </>
  ),
  // An apple with a leaf: the mark of a macOS Session.
  apple: (
    <>
      <path d="M12 7.5c-1.2-1-3.3-1.2-4.8.1C5 9.5 5.2 14 7.2 17.3c1 1.7 2.1 3 3.5 2.9 1-.1 1.3-.6 2.3-.6s1.3.6 2.3.6c1.4 0 2.4-1.4 3.4-3 .5-.9.8-1.6 1-2.1-2.8-1.2-3.2-5.1-.4-6.5-1.3-1.6-3.6-1.9-5.1-.9-.6.4-1.2.4-1.2.4" />
      <path d="M12 7.5c0-2 1.4-3.6 3.3-4" />
    </>
  ),
};

export function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {GLYPHS[name]}
    </svg>
  );
}
