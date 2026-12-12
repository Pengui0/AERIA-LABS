export interface NavLink {
  readonly label: string;
  readonly href: string;
}

export interface BrandConfig {
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly audience: string;
  readonly currencySymbol: string;
  readonly unitLabel: string;
  readonly navLinks: readonly NavLink[];
  readonly primaryCta: NavLink;
}

export const BRAND = {
  name: "BRAND",
  tagline: "Phone walkthrough to editable floor plan, DXF, and ₹ BOQ.",
  description:
    "Convert a walkthrough video of an empty flat into an editable integer-millimetre floor plan with walkway clearance, door-swing, and Vastu checks, plus DXF and ₹ BOQ exports for Indian interior designers and builders.",
  audience: "Indian interior designers & builders",
  currencySymbol: "₹",
  unitLabel: "mm",
  navLinks: [
    { label: "Workflow", href: "#workflow" },
    { label: "Rule Checks", href: "#rules" },
    { label: "Exports", href: "#exports" },
    { label: "3D Preview", href: "#preview" },
  ],
  primaryCta: { label: "Open Demo", href: "#preview" },
} as const satisfies BrandConfig;
