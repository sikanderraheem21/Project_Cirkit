// What the Marketplace shows while nobody has shared a part yet: three made-up examples, so the
// page (and a demo) is never an empty box. Their text is in `marketplace.list.examples` in the
// messages; the pictures are our own 3D drawings of the parts (lib/canvas3d), not photos.
// shortcut: they stand in only while the list is empty, and go as soon as one real part is shared.
export const EXAMPLE_LISTINGS = [
  { key: "servo", photoUrl: "/marketplace/example-servo.jpg" },
  { key: "sensor", photoUrl: "/marketplace/example-sensor.jpg" },
  { key: "buzzer", photoUrl: "/marketplace/example-buzzer.jpg" },
] as const;
