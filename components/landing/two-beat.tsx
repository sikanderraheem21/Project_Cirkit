/** A two-beat headline: the second beat in muted ink. */
export function TwoBeat({ first, second }: { first: string; second: string }) {
  return (
    <>
      {first} <span className="text-muted">{second}</span>
    </>
  );
}
