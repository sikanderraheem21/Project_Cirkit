/** Arduino Uno pin names → ATmega328P port and bit. */
export type PortName = "B" | "C" | "D";
export type PortBit = { port: PortName; bit: number };

export const DIGITAL_PINS = Array.from({ length: 14 }, (_, i) => `D${i}`);
export const ANALOG_PINS = Array.from({ length: 6 }, (_, i) => `A${i}`);
export const IO_PINS = [...DIGITAL_PINS, ...ANALOG_PINS];

/** D0–D7 = PORTD0–7, D8–D13 = PORTB0–5, A0–A5 = PORTC0–5. */
export function portBit(pin: string): PortBit | null {
  const d = /^D(\d{1,2})$/.exec(pin);
  if (d) {
    const n = Number(d[1]);
    if (n <= 7) return { port: "D", bit: n };
    if (n <= 13) return { port: "B", bit: n - 8 };
    return null;
  }
  const a = /^A([0-5])$/.exec(pin);
  if (a) return { port: "C", bit: Number(a[1]) };
  return null;
}

/** The pin name for a port bit, e.g. ("B", 0) → "D8". */
export function pinName(port: PortName, bit: number): string | null {
  if (port === "D" && bit <= 7) return `D${bit}`;
  if (port === "B" && bit <= 5) return `D${bit + 8}`;
  if (port === "C" && bit <= 5) return `A${bit}`;
  return null;
}

/** ADC channel for an analog pin: "A3" → 3. */
export function adcChannel(pin: string): number | null {
  const a = /^A([0-5])$/.exec(pin);
  return a ? Number(a[1]) : null;
}
