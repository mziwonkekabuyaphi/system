type LogoProps = {
  size?: number;
  className?: string;
};

/** The three forward-moving green strokes used across the ZozoQueue brand. */
export function Logo({ size = 24, className }: LogoProps) {
  return (
    <svg
      viewBox="0 0 28 28"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 4 24 0v5L12 9a2.6 2.6 0 0 1 0-5Z" fill="var(--qless-green, #126849)" />
      <path d="M4 12 24 5v5L4 17a2.6 2.6 0 0 1 0-5Z" fill="var(--qless-green, #126849)" />
      <path d="M8 20 21 15v5L8 25a2.6 2.6 0 0 1 0-5Z" fill="var(--qless-green, #126849)" />
    </svg>
  );
}
