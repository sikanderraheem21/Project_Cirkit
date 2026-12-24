import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BadgeCheck, Info, TriangleAlert } from "lucide-react";
import { AnimatedLogo, Logo, LogoMark } from "@/components/layout/logo";
import { SiteHeader } from "@/components/layout/site-header";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { SignatureCard } from "@/components/ui/signature-card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("tokens");
  return { title: t("title") };
}

type Swatch = { name: string; hex: string; className: string };

const LIGHT: Swatch[] = [
  { name: "ink", hex: "#15181B", className: "bg-ink" },
  { name: "paper", hex: "#F3F4F1", className: "bg-paper" },
  { name: "surface", hex: "#FFFFFF", className: "bg-surface" },
  { name: "line", hex: "#DADDD8", className: "bg-line" },
  { name: "line-soft", hex: "#E6E8E4", className: "bg-line-soft" },
  { name: "border-input", hex: "#C9CDC7", className: "bg-border-input" },
  { name: "muted", hex: "#50565C", className: "bg-muted" },
  { name: "lime", hex: "#C8F04A", className: "bg-lime" },
  { name: "lime-tint", hex: "#EEF8D4", className: "bg-lime-tint" },
  { name: "copper", hex: "#B8430A", className: "bg-copper" },
  { name: "info-fg", hex: "#1D4F91", className: "bg-info-fg" },
  { name: "info-bg", hex: "#E3F0FF", className: "bg-info-bg" },
  { name: "warn-fg", hex: "#8A3208", className: "bg-warn-fg" },
  { name: "warn-bg", hex: "#FDE7D9", className: "bg-warn-bg" },
  { name: "success-fg", hex: "#3E5A06", className: "bg-success-fg" },
  { name: "focus", hex: "#2563EB", className: "bg-focus" },
];

const WORKSPACE: Swatch[] = [
  { name: "ws-bg", hex: "#0C0F0D", className: "bg-ws-bg" },
  { name: "ws-panel", hex: "#111412", className: "bg-ws-panel" },
  { name: "ws-panel-2", hex: "#1A1F1C", className: "bg-ws-panel-2" },
  { name: "ws-line", hex: "#2C332F", className: "bg-ws-line" },
  { name: "ws-text", hex: "#E8ECE9", className: "bg-ws-text" },
  { name: "ws-muted", hex: "#9AA49E", className: "bg-ws-muted" },
  { name: "code-keyword", hex: "#5AA9FF", className: "bg-code-keyword" },
  { name: "code-number", hex: "#F08A4B", className: "bg-code-number" },
  { name: "code-comment", hex: "#8A958F", className: "bg-code-comment" },
];

const WIRES: Swatch[] = [
  { name: "signal", hex: "#C8F04A", className: "bg-wire-signal" },
  { name: "power", hex: "#F08A4B", className: "bg-wire-power" },
  { name: "data", hex: "#5AA9FF", className: "bg-wire-data" },
  { name: "analog", hex: "#B794F6", className: "bg-wire-analog" },
  { name: "ground", hex: "#7E8A83", className: "bg-wire-ground" },
  { name: "led-on", hex: "#FF6B57", className: "bg-led-on" },
  { name: "led-off", hex: "#5A2A24", className: "bg-led-off" },
];

function SwatchGrid({ swatches, dark = false }: { swatches: Swatch[]; dark?: boolean }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6" dir="ltr">
      {swatches.map((s) => (
        <li
          key={s.name}
          className={`overflow-hidden rounded-xl border ${dark ? "border-ws-line bg-ws-panel" : "border-line bg-surface"}`}
        >
          <div className={`h-14 ${s.className} ${dark ? "" : "border-b border-line-soft"}`} />
          <div className="px-3 py-2">
            <p
              className={`font-mono text-[13px] font-medium ${dark ? "text-ws-text" : "text-ink"}`}
            >
              {s.name}
            </p>
            <p className={`font-mono text-xs ${dark ? "text-ws-muted" : "text-muted"}`}>{s.hex}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="mb-4 text-[22px] sm:text-[26px]">{title}</h2>
      {children}
    </section>
  );
}

export default async function TokensPage() {
  const t = await getTranslations("tokens");

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-4 pt-10 pb-20 sm:px-6">
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="mt-2 text-[44px] sm:text-[56px]">{t("title")}</h1>
        <p className="mt-3 max-w-2xl text-muted">{t("intro")}</p>

        <Section title={t("lightColours")}>
          <SwatchGrid swatches={LIGHT} />
        </Section>

        <Section title={t("workspaceColours")}>
          <div className="rounded-card bg-ws-bg p-4 sm:p-6">
            <SwatchGrid swatches={WORKSPACE} dark />
          </div>
        </Section>

        <Section title={t("wireColours")}>
          <div className="rounded-card bg-ws-bg p-4 sm:p-6">
            <SwatchGrid swatches={WIRES} dark />
          </div>
        </Section>

        <Section title={t("typography")}>
          <div className="space-y-5 rounded-card border border-line bg-surface p-5 sm:p-6">
            <p className="eyebrow">{t("eyebrowSample")}</p>
            <p className="font-display text-[40px] leading-tight font-semibold tracking-[-0.02em] sm:text-[52px]">
              {t("h1Sample")}
            </p>
            <p className="font-display text-[24px] font-semibold tracking-[-0.02em] sm:text-[30px]">
              {t("h2Sample")}
            </p>
            <p className="max-w-2xl text-[17px]">{t("bodySample")}</p>
            <p className="font-mono text-sm text-muted" dir="ltr">
              {t("monoSample")}
            </p>
          </div>
        </Section>

        <Section title={t("buttons")}>
          <div className="flex flex-wrap gap-3">
            <Button arrow>{t("primary")}</Button>
            <Button variant="accent">{t("accent")}</Button>
            <Button variant="secondary">{t("secondary")}</Button>
          </div>
        </Section>

        <Section title={t("chips")}>
          <div className="flex flex-wrap gap-2">
            <Chip tone="info" icon={<Info aria-hidden="true" className="size-3.5" />}>
              {t("chipInfo")}
            </Chip>
            <Chip tone="warn" icon={<TriangleAlert aria-hidden="true" className="size-3.5" />}>
              {t("chipWarn")}
            </Chip>
            <Chip tone="success" icon={<BadgeCheck aria-hidden="true" className="size-3.5" />}>
              {t("chipSuccess")}
            </Chip>
            <Chip>{t("chipNeutral")}</Chip>
          </div>
        </Section>

        <Section title={t("signature")}>
          <SignatureCard className="max-w-xl">
            <h3 className="text-[26px]">{t("signatureTitle")}</h3>
            <p className="mt-2 text-muted">{t("signatureBody")}</p>
            <Button arrow className="mt-5">
              {t("primary")}
            </Button>
          </SignatureCard>
        </Section>

        <Section title={t("logo")}>
          <div className="flex flex-wrap items-center gap-4">
            <div className="rounded-card border border-line bg-surface p-5">
              <Logo />
            </div>
            <div className="rounded-card bg-ws-bg p-5">
              <Logo onDark />
            </div>
            <div className="flex items-center gap-3 rounded-card border border-line bg-surface p-5">
              <LogoMark size={44} />
            </div>
            <div className="rounded-card bg-ws-bg p-5">
              <LogoMark size={44} onDark />
            </div>
            <div className="max-w-full rounded-card border border-line bg-paper">
              <AnimatedLogo />
            </div>
          </div>
        </Section>
      </main>
    </>
  );
}
