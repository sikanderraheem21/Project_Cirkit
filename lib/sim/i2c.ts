// The Uno's I2C bus (A4 = SDA, A5 = SCL) and the sensors on it. Environment-free, like the rest
// of lib/sim.
//
// avr8js 0.21.1, read in the installed source on 2026-12-25 (dist/esm/peripherals/twi.js):
// - AVRTWI is the master only. For every step of a transfer it calls its `eventHandler`
//   (start, stop, connectToSlave(addr, write), writeByte, readByte) and waits for the matching
//   completeStart / completeStop / completeConnect(ack) / completeWrite(ack) / completeRead(value).
// - A transfer takes no simulated time unless the handler waits before answering. We answer at
//   once: shortcut: I2C is instant here, add a delay if a program ever depends on bus timing.
import type { AVRTWI, TWIEventHandler } from "avr8js";

export type I2cDevice = {
  /** The 7-bit address. */
  readonly address: number;
  /** A transfer to this device begins; `write` is true when the Uno is about to send. */
  begin?(write: boolean): void;
  /** The Uno sends a byte. Return false to refuse it. */
  write(value: number): boolean;
  /** The Uno asks for the next byte. */
  read(): number;
};

export class I2cBus implements TWIEventHandler {
  private readonly devices = new Map<number, I2cDevice>();
  private active: I2cDevice | null = null;

  constructor(private readonly twi: AVRTWI) {
    twi.eventHandler = this;
  }

  attach(device: I2cDevice): void {
    this.devices.set(device.address, device);
  }

  start(): void {
    this.twi.completeStart();
  }

  stop(): void {
    this.active = null;
    this.twi.completeStop();
  }

  connectToSlave(addr: number, write: boolean): void {
    this.active = this.devices.get(addr) ?? null;
    this.active?.begin?.(write);
    this.twi.completeConnect(this.active !== null);
  }

  writeByte(value: number): void {
    this.twi.completeWrite(this.active ? this.active.write(value) : false);
  }

  readByte(): void {
    this.twi.completeRead(this.active ? this.active.read() : 0xff);
  }
}
