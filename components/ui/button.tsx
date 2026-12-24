import { ArrowRight } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "accent" | "secondary";

const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-button px-5 text-[15px] font-semibold " +
  "transition-colors disabled:cursor-not-allowed disabled:opacity-50";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-ink text-white hover:bg-ink/90",
  accent: "bg-lime text-ink hover:bg-lime/85",
  secondary: "border border-ink bg-transparent text-ink hover:bg-ink/5",
};

/** Shared classes so links (<a>, <Link>) can look like buttons too. */
export function buttonClasses(variant: ButtonVariant = "primary", extra = ""): string {
  return `${base} ${variants[variant]} ${extra}`.trim();
}

/** The lime arrow that sits on primary buttons. Mirrors in right-to-left layouts. */
export function ButtonArrow({ variant = "primary" }: { variant?: ButtonVariant }) {
  return (
    <ArrowRight
      aria-hidden="true"
      className={`size-4 rtl:-scale-x-100 ${variant === "primary" ? "text-lime" : ""}`}
      strokeWidth={2.5}
    />
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  arrow?: boolean;
  children: ReactNode;
};

export function Button({
  variant = "primary",
  arrow = false,
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button type={type} className={buttonClasses(variant, className)} {...rest}>
      {children}
      {arrow && <ButtonArrow variant={variant} />}
    </button>
  );
}
