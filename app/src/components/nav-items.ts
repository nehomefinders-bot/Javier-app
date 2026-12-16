// Generated from the demo dashboard sidebar (src/index.html) so the real
// app pages use exactly the same navigation and icons.

export interface NavItem {
  key: string;
  label: string;
  /** SVG inner markup, or empty when the dashboard uses a text glyph */
  svg: string;
  /** Text icon used by some dashboard items (e.g. "▤" for document shortcuts) */
  glyph?: string;
  href: string;
  live?: boolean;
  external?: boolean;
}

// Sections that are real (database-backed) pages link to them; the rest
// open that section of the dashboard.
const LIVE: Record<string, string> = {
  clients: "/admin/customers",
  photos: "/admin/galleries",
  invoices: "/admin/invoices",
  appointments: "/admin/appointments",
  map: "/admin/map",
  mileage: "/admin/mileage",
  settings: "/admin/settings",
  help: "/admin/help",
};

const RAW = [
  {
    "key": "dashboard",
    "label": "Dashboard",
    "svg": "<rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1\"/><rect x=\"14\" y=\"14\" width=\"7\" height=\"7\" rx=\"1\"/>"
  },
  {
    "key": "marketing",
    "label": "Marketing",
    "svg": "<path d=\"M3 10v4h4l8 5V5L7 10z\"/><path d=\"M19 9a4 4 0 0 1 0 6\"/>"
  },
  {
    "key": "photos",
    "label": "Photos",
    "svg": "<path d=\"M3 8h4l2-3h6l2 3h4v12H3z\"/><circle cx=\"12\" cy=\"13.5\" r=\"4\"/>"
  },
  {
    "key": "clients",
    "label": "Clients",
    "svg": "<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6\"/><path d=\"M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2.2.6 3.5 2.8 3.5 6\"/>"
  },
  {
    "key": "appointments",
    "label": "Appointments",
    "svg": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M3 10h18M8 3v4M16 3v4\"/>"
  },
  {
    "key": "map",
    "label": "Live Map",
    "svg": "<path d=\"M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z\"/><path d=\"M9 4v13.5M15 6.5V20\"/><circle cx=\"12\" cy=\"10\" r=\"1.6\"/>"
  },
  {
    "key": "mileage",
    "label": "Mileage",
    "svg": "<path d=\"M5 17h14M6 17l1.5-5.5A2 2 0 0 1 9.4 10h5.2a2 2 0 0 1 1.9 1.5L18 17\"/><path d=\"M4 17v2h3v-2M17 17v2h3v-2\"/><circle cx=\"8\" cy=\"14.5\" r=\".8\"/><circle cx=\"16\" cy=\"14.5\" r=\".8\"/><path d=\"M12 3v4M9.5 5.5 12 3l2.5 2.5\"/>"
  },
  {
    "key": "client-touches",
    "label": "Client Touches",
    "svg": "<path d=\"M12 21s-7-4.5-7-10a7 7 0 0 1 14 0c0 5.5-7 10-7 10z\"/><circle cx=\"12\" cy=\"11\" r=\"2.5\"/>"
  },
  {
    "key": "docs",
    "label": "Business Documents",
    "svg": "<path d=\"M3 6h6l2 2h10v11H3z\"/>"
  },
  {
    "key": "storage",
    "label": "Storage",
    "svg": "<rect x=\"3\" y=\"13\" width=\"18\" height=\"7\" rx=\"2\"/><path d=\"M5 13l2-8h10l2 8M7 16.5h.01M11 16.5h.01\"/>"
  },
  {
    "key": "insurance",
    "label": "Insurance",
    "svg": "<path d=\"M3 12a9 9 0 0 1 18 0z\"/><path d=\"M12 12v7a2 2 0 0 0 4 0\"/>"
  },
  {
    "key": "payroll",
    "label": "Payroll",
    "svg": "<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6\"/><path d=\"M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2.2.6 3.5 2.8 3.5 6\"/>"
  },
  {
    "key": "finance",
    "label": "Finance",
    "svg": "<path d=\"M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6\"/>"
  },
  {
    "key": "quickbooks",
    "label": "QuickBooks",
    "svg": "<path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20\"/><path d=\"M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z\"/><path d=\"M8 7h8M8 11h8\"/>"
  },
  {
    "key": "tax",
    "label": "Tax",
    "svg": "<path d=\"M6 2h9l5 5v15H6z\"/><path d=\"M14 2v6h6M9 13h6M9 17h6\"/>"
  }
] as const;

// Items in the dashboard sidebar that use text glyphs or links instead of
// SVG icons. They go right after "Business Documents", as in the dashboard.
const EXTRA_AFTER_DOCS: NavItem[] = [
  { key: "sop", label: "SOP", svg: "", glyph: "▤", href: "/?s=sop" },
  { key: "pricing-sheets", label: "Pricing Sheets", svg: "", glyph: "▤", href: "/?s=pricing-sheets" },
  { key: "contracts", label: "Contracts / Business Documents", svg: "", glyph: "▤", href: "/?s=contracts" },
  { key: "demo-proof", label: "Demo proof", svg: "", glyph: "▷", href: "/?s=demo-proof" },
  { key: "zillow", label: "Zillow — homepage", svg: "", glyph: "↗", href: "https://www.zillow.com/", external: true },
];

const SETTINGS_SVG =
  '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>';

export const SETTINGS_ITEM: NavItem = {
  key: "settings",
  label: "Settings",
  svg: SETTINGS_SVG,
  href: LIVE.settings,
  live: true,
};

/** Help & training: video tutorial and user manual */
export const HELP_ITEM: NavItem = {
  key: "help",
  label: "Help & Tutorial",
  svg: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.9"/><path d="M12 17h.01"/>',
  href: LIVE.help,
  live: true,
};

const BASE: NavItem[] = RAW.map((i) => ({
  key: i.key,
  label: i.label,
  svg: i.svg,
  href: LIVE[i.key] ?? (i.key === "dashboard" ? "/" : `/?s=${i.key}`),
  live: i.key in LIVE,
}));

export const INVOICES_ITEM: NavItem = {
  key: "invoices",
  label: "Invoices",
  svg: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  href: LIVE.invoices,
  live: true,
};

const docsIndex = BASE.findIndex((i) => i.key === "docs");
const clientsIndex = BASE.findIndex((i) => i.key === "clients");

/** Sidebar keys hidden for now. Empty this array to restore them. */
export const HIDDEN_NAV: readonly string[] = [
  "marketing", "payroll", "insurance", "docs", "sop",
  // Hidden features (keep in sync with HIDDEN_FEATURES / HIDDEN_LINKS in src/index.html)
  "finance", "quickbooks", "tax", "client-touches", "zillow",
];

const ALL_NAV_ITEMS: NavItem[] = [
  ...BASE.slice(0, clientsIndex + 1),
  INVOICES_ITEM,
  ...BASE.slice(clientsIndex + 1, docsIndex + 1),
  ...EXTRA_AFTER_DOCS,
  ...BASE.slice(docsIndex + 1),
  SETTINGS_ITEM,
  HELP_ITEM,
];

export const NAV_ITEMS: NavItem[] = ALL_NAV_ITEMS.filter((item) => !HIDDEN_NAV.includes(item.key));

export const CAMERA_SVG = "<path d=\"M3 8h4l2-3h6l2 3h4v12H3z\"/><circle cx=\"12\" cy=\"13.5\" r=\"4\"/>";
