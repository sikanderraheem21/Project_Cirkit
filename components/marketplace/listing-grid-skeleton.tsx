/** Placeholder cards while the listings stream in. */
export function ListingGridSkeleton() {
  return (
    <ul
      aria-hidden="true"
      className="grid animate-pulse grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {[0, 1, 2].map((i) => (
        <li key={i} className="overflow-hidden rounded-card border border-line bg-surface">
          <div className="aspect-[4/3] bg-line-soft" />
          <div className="space-y-2 p-4">
            <div className="h-5 w-2/3 rounded bg-line-soft" />
            <div className="h-4 w-full rounded bg-line-soft" />
            <div className="h-4 w-1/2 rounded bg-line-soft" />
          </div>
        </li>
      ))}
    </ul>
  );
}
