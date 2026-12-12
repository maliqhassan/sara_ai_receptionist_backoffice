// Small line icons, drawn here (no icon font or CDN). 16px, stroke follows the text colour.
import type { ReactNode, SVGProps } from "react";

function Svg({ children, size = 16, ...rest }: SVGProps<SVGSVGElement> & { size?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6}
         strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      {children}
    </svg>
  );
}

type P = { size?: number; className?: string };

export const IconPhone = (p: P) => (
  <Svg {...p}><path d="M3.2 2.5h2.3l1.1 2.9-1.4 1a7.6 7.6 0 0 0 4.4 4.4l1-1.4 2.9 1.1v2.3c0 .6-.5 1.1-1.1 1.1A10.4 10.4 0 0 1 2.1 3.6c0-.6.5-1.1 1.1-1.1Z" /></Svg>
);
export const IconToday = (p: P) => (
  <Svg {...p}><path d="M1.5 8h13" /><path d="M4 5.5v5M7 4v8M10 6v4M12.5 5v6" /></Svg>
);
export const IconInbox = (p: P) => (
  <Svg {...p}><path d="M2 9.5 3.6 3h8.8L14 9.5V13H2Z" /><path d="M2 9.5h3.5l1 1.5h3l1-1.5H14" /></Svg>
);
export const IconList = (p: P) => (
  <Svg {...p}><path d="M5.5 4h8M5.5 8h8M5.5 12h8" /><circle cx="2.5" cy="4" r=".6" /><circle cx="2.5" cy="8" r=".6" /><circle cx="2.5" cy="12" r=".6" /></Svg>
);
export const IconCalendar = (p: P) => (
  <Svg {...p}><rect x="2" y="3" width="12" height="11" rx="1.5" /><path d="M2 6.5h12M5 1.8v2.4M11 1.8v2.4" /></Svg>
);
export const IconChart = (p: P) => (
  <Svg {...p}><path d="M2 14h12" /><path d="M3.5 11.5 6.5 8l2.5 2 4-5.5" /></Svg>
);
export const IconWrench = (p: P) => (
  <Svg {...p}><path d="M10.4 2.2a3.3 3.3 0 0 0-3.8 4.5L2.3 11a1.2 1.2 0 0 0 1.7 1.7l4.3-4.3a3.3 3.3 0 0 0 4.5-3.8l-2 2-1.7-.4-.4-1.7Z" /></Svg>
);
export const IconGrid = (p: P) => (
  <Svg {...p}><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="5" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /><rect x="9" y="9" width="5" height="5" rx="1" /></Svg>
);
export const IconSearch = (p: P) => (
  <Svg {...p}><circle cx="7" cy="7" r="4.5" /><path d="m10.4 10.4 3.4 3.4" /></Svg>
);
export const IconCheck = (p: P) => (
  <Svg {...p}><path d="m3 8.5 3.2 3L13 4.5" /></Svg>
);
export const IconNote = (p: P) => (
  <Svg {...p}><path d="M3 2.5h7l3 3v8H3Z" /><path d="M5.5 8h5M5.5 10.8h3.5" /></Svg>
);
export const IconUser = (p: P) => (
  <Svg {...p}><circle cx="8" cy="5.5" r="2.8" /><path d="M2.8 14c.6-2.7 2.7-4.2 5.2-4.2s4.6 1.5 5.2 4.2" /></Svg>
);
export const IconMoon = (p: P) => (
  <Svg {...p}><path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8Z" /></Svg>
);
export const IconClose = (p: P) => (
  <Svg {...p}><path d="m4 4 8 8M12 4l-8 8" /></Svg>
);
export const IconBack = (p: P) => (
  <Svg {...p}><path d="M10 3 5 8l5 5" /></Svg>
);
export const IconSidebar = (p: P) => (
  <Svg {...p}><rect x="1.8" y="2.5" width="12.4" height="11" rx="2" /><path d="M6 2.5v11" /></Svg>
);
export const IconChevronsLeft = (p: P) => (
  <Svg {...p}><path d="m8 4-4 4 4 4M12.5 4l-4 4 4 4" /></Svg>
);
export const IconLogout = (p: P) => (
  <Svg {...p}><path d="M6 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H6" /><path d="M10.5 11 13.5 8l-3-3M13.5 8H6" /></Svg>
);
export const IconMenu = (p: P) => (
  <Svg {...p}><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" /></Svg>
);

/** The Larkspur voice mark, the same as the website's logo: graphite tile, white centre bar, tangerine side bars.
 *  A faint outline keeps the graphite tile visible on the graphite sidebar. */
export const Mark = ({ size = 32 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <rect width="32" height="32" rx="8" fill="#1c1c22" />
    <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="none" stroke="#ffffff" strokeOpacity="0.2" />
    <rect x="7" y="10" width="3.2" height="12" rx="1.6" fill="#ff6a1a" />
    <rect x="14.4" y="6" width="3.2" height="20" rx="1.6" fill="#ffffff" />
    <rect x="21.8" y="11.5" width="3.2" height="9" rx="1.6" fill="#ff6a1a" />
  </svg>
);
