// An MPU-6050 motion sensor on the I2C bus: three axes of acceleration and three of turning.
// The world it sits in sets `accel` and `gyro`; the program reads them as the real chip gives them.
//
// What InvenSense's register map says (RM-MPU-6000A, rev 4.2). The PDF itself could not be opened
// on 2026-12-25, so these come from two copies of it in code: i2cdevlib's MPU6050.h and Adafruit's
// MPU6050 library. Checked there, not against the PDF:
// - Address 0x68 (0x69 with AD0 high). WHO_AM_I (0x75) reads 0x68.
// - PWR_MGMT_1 (0x6B) starts at 0x40 (asleep). Bit 7 resets the chip and clears itself:
//   Adafruit's begin() waits for it to read 0.
// - ACCEL_XOUT_H (0x3B) starts 14 bytes, high byte first: accel x, y, z, temperature, gyro x, y, z.
// - GYRO_CONFIG (0x1B) bits 4:3 choose ±250, 500, 1000, 2000 °/s: 131, 65.5, 32.8, 16.4 counts
//   per °/s. ACCEL_CONFIG (0x1C) bits 4:3 choose ±2, 4, 8, 16 g: 16384, 8192, 4096, 2048 per g.
// - Temperature in °C = counts / 340 + 36.53.
// shortcut: no FIFO, no interrupts, no motion processor (DMP) and no low-pass filter setting.
// Enough for programs that read the raw numbers; add them when a library needs them.
import type { I2cDevice } from "../i2c";

const WHO_AM_I = 0x75;
const PWR_MGMT_1 = 0x6b;
const GYRO_CONFIG = 0x1b;
const ACCEL_CONFIG = 0x1c;
const DATA_FROM = 0x3b;
const DATA_BYTES = 14;
const GYRO_PER_DPS = [131, 65.5, 32.8, 16.4];
const ACCEL_PER_G = [16384, 8192, 4096, 2048];

export class Mpu6050 implements I2cDevice {
  readonly address: number;
  /** Acceleration the sensor feels, in g, on its x, y and z. Lying flat and still: (0, 0, 1). */
  accel: [number, number, number] = [0, 0, 1];
  /** How fast it turns about x, y and z, in degrees a second. */
  gyro: [number, number, number] = [0, 0, 0];
  temperatureC = 25;

  private readonly reg = new Uint8Array(128);
  private readonly sample = new Uint8Array(DATA_BYTES);
  private pointer = 0;
  private expectRegister = true;

  constructor(address = 0x68) {
    this.address = address;
    this.reg[WHO_AM_I] = 0x68;
    this.reg[PWR_MGMT_1] = 0x40;
  }

  begin(write: boolean): void {
    if (write) this.expectRegister = true;
  }

  write(value: number): boolean {
    if (this.expectRegister) {
      this.pointer = value & 0x7f;
      this.expectRegister = false;
      return true;
    }
    const r = this.pointer;
    if (r === PWR_MGMT_1 && value & 0x80) {
      // Reset: everything back to how it starts, and the reset bit reads 0 again.
      this.reg.fill(0);
      this.reg[WHO_AM_I] = 0x68;
      this.reg[PWR_MGMT_1] = 0x40;
    } else if (r !== WHO_AM_I) {
      this.reg[r] = value;
    }
    this.pointer = (r + 1) & 0x7f;
    return true;
  }

  read(): number {
    const r = this.pointer;
    this.pointer = (r + 1) & 0x7f;
    if (r < DATA_FROM || r >= DATA_FROM + DATA_BYTES) return this.reg[r]!;
    // One reading for the whole burst, so the high and low bytes always belong together.
    if (r === DATA_FROM) this.latch();
    return this.sample[r - DATA_FROM]!;
  }

  private latch(): void {
    const asleep = (this.reg[PWR_MGMT_1]! & 0x40) !== 0;
    const perG = ACCEL_PER_G[(this.reg[ACCEL_CONFIG]! >> 3) & 3]!;
    const perDps = GYRO_PER_DPS[(this.reg[GYRO_CONFIG]! >> 3) & 3]!;
    const counts = asleep
      ? [0, 0, 0, 0, 0, 0, 0]
      : [
          this.accel[0] * perG,
          this.accel[1] * perG,
          this.accel[2] * perG,
          (this.temperatureC - 36.53) * 340,
          this.gyro[0] * perDps,
          this.gyro[1] * perDps,
          this.gyro[2] * perDps,
        ];
    counts.forEach((value, i) => {
      const n = Math.max(-32768, Math.min(32767, Math.round(value))) & 0xffff;
      this.sample[i * 2] = n >> 8;
      this.sample[i * 2 + 1] = n & 0xff;
    });
  }
}
