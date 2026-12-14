interface BrandMarkProps {
  className?: string;
}

/**
 * Tuned Aeria Labs architectural monogram ("A"):
 * Continuous outer A-arch with notched upper-right shoulder, interlocked inner
 * vault chevron, and flush ascending structural crossbar.
 */
export function BrandMark({ className = "h-5 w-5" }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Primary notched architectural A-arch */}
      <path
        d="M 17 85 L 50 14 L 64 44 L 55.6 47.8 L 50 35 L 26.8 85 Z"
        fill="currentColor"
        fillOpacity={0.16}
        stroke="currentColor"
        strokeWidth="3.8"
        strokeLinejoin="miter"
        strokeMiterlimit="6"
      />
      {/* Interlocked inner vault chevron seated flush against inner left wall */}
      <path
        d="M 29.8 78.5 L 50 43 L 60.5 62 L 53.6 65 L 50 57.5 L 38.5 74 Z"
        fill="currentColor"
        fillOpacity={0.12}
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinejoin="miter"
        strokeMiterlimit="6"
      />
      {/* Diagonal ascending crossbar wrapping onto collinear right leg to baseline */}
      <path
        d="M 26.8 85 L 30.2 77.8 L 67.5 51.5 L 83 85 L 72.8 85 L 62.8 63 L 33.4 85 Z"
        fill="currentColor"
        fillOpacity={0.26}
        stroke="currentColor"
        strokeWidth="3.8"
        strokeLinejoin="miter"
        strokeMiterlimit="6"
      />
    </svg>
  );
}

export default BrandMark;
