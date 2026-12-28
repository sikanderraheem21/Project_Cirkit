"use client";

import { Button } from "@/components/ui/button";
import "./globals.css";

/**
 * The last resort: the layout itself broke, so there is no language and no strings file to read.
 * It says the same thing in both languages. (Next docs, error.js "Global Error", read 2026-12-28:
 * it must bring its own html, body, styles and title.)
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-paper text-ink antialiased">
        <title>Cirkit</title>
        <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-16">
          <h1 className="text-[36px]">Something went wrong</h1>
          <p>This is our mistake, not yours. Try again in a minute.</p>
          <p lang="ur" dir="rtl" className="self-stretch">
            یہ ہماری غلطی ہے، آپ کی نہیں۔ ایک منٹ بعد دوبارہ کوشش کریں۔
          </p>
          <Button onClick={() => retry()}>
            Try again · <span lang="ur">دوبارہ کوشش کریں</span>
          </Button>
        </main>
      </body>
    </html>
  );
}
