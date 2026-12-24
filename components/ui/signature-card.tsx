import type { HTMLAttributes, ReactNode } from "react";

/**
 * 2px ink border + hard lime shadow.
 * Use for the ONE most important card on a screen only (idea prompt, "Try it live", "Ready to build").
 */
export function SignatureCard({
  children,
  className = "",
  ...rest
}: HTMLAttributes<HTMLElement> & { children: ReactNode }) {
  return (
    <section
      className={`rounded-card border-2 border-ink bg-surface p-5 shadow-signature sm:p-6 ${className}`}
      {...rest}
    >
      {children}
    </section>
  );
}
