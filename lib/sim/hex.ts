/** ATmega328P flash size. */
export const FLASH_BYTES = 32 * 1024;

/**
 * Parses an Intel HEX file (arduino-cli output) into a flash image.
 * Supports data (00), end-of-file (01) and extended linear address (04) records,
 * and checks every record's checksum.
 */
export function parseIntelHex(text: string): Uint8Array {
  const flash = new Uint8Array(FLASH_BYTES);
  let base = 0;

  const lines = text.split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n]!.trim();
    if (!line) continue;
    if (!line.startsWith(":")) throw new Error(`HEX line ${n + 1}: missing ':'`);

    const bytes = line
      .slice(1)
      .match(/../g)
      ?.map((h) => parseInt(h, 16));
    if (!bytes || bytes.some(Number.isNaN)) throw new Error(`HEX line ${n + 1}: not hexadecimal`);

    const [count = 0, hi = 0, lo = 0, type = 0] = bytes;
    if (bytes.length !== count + 5) throw new Error(`HEX line ${n + 1}: wrong length`);
    const sum = bytes.reduce((a, b) => a + b, 0) & 0xff;
    if (sum !== 0) throw new Error(`HEX line ${n + 1}: bad checksum`);

    const data = bytes.slice(4, 4 + count);
    if (type === 0x00) {
      const addr = base + ((hi << 8) | lo);
      if (addr + count > FLASH_BYTES)
        throw new Error(`HEX line ${n + 1}: program too big for the Uno`);
      flash.set(data, addr);
    } else if (type === 0x01) {
      break;
    } else if (type === 0x04) {
      base = (((data[0] ?? 0) << 8) | (data[1] ?? 0)) << 16;
    }
    // Other record types (02, 03, 05) are not used by AVR builds; ignore them.
  }
  return flash;
}

/** avr8js reads program memory as 16-bit words. */
export function toProgramWords(flash: Uint8Array): Uint16Array {
  return new Uint16Array(flash.buffer, flash.byteOffset, flash.byteLength / 2);
}
