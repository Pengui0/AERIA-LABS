export interface NavLink {
  readonly label: string;
  readonly href: string;
}

export interface PrimaryCta {
  readonly label: string;
  readonly badge: string;
  readonly href: string;
}

export interface BrandConfig {
  readonly name: string;
  readonly subtitle: string;
  readonly tagline: string;
  readonly description: string;
  readonly audience: string;
  readonly contactEmail: string;
  readonly currencySymbol: string;
  readonly unitLabel: string;
  readonly navLinks: readonly NavLink[];
  readonly primaryCta: PrimaryCta;
}

const CONTACT_EMAIL = "sidhartharvind.1808@gmail.com";

export const BRAND = {
  name: "Aeria Labs",
  subtitle: "Scan a flat. Plan it right.",
  tagline:
    "Turn a phone walkthrough into an editable floor plan, checked against clearances, Vastu and local rules.",
  description:
    "Turn a phone walkthrough video of an empty flat into an editable floor plan, place furniture to scale, check walkway clearance, door swing, Vastu and local bylaws, and export contractor-ready DXF plus a rupee BOQ.",
  audience: "Indian interior designers, builders and modular-kitchen companies",
  contactEmail: CONTACT_EMAIL,
  currencySymbol: "₹",
  unitLabel: "mm",
  navLinks: [
    { label: "Overview", href: "/#overview" },
    { label: "Features", href: "/#features" },
    { label: "Pricing", href: "/#pricing" },
    { label: "FAQ", href: "/#faq" },
  ],
  primaryCta: {
    label: "Get the app",
    badge: "Coming soon",
    href: `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Aeria Labs early access")}`,
  },
} as const satisfies BrandConfig;
