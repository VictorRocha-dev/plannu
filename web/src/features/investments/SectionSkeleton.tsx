/** The shape of a section while its numbers arrive. */
export function SectionSkeleton() {
  return (
    <div role="status" aria-label="Atualizando os preços…" className="flex flex-col gap-5">
      <div className="rounded-3xl border border-line bg-surface p-5 sm:p-7">
        <span className="block h-4 w-36 animate-pulse rounded bg-surface-muted" />
        <span className="mt-3 block h-10 w-64 max-w-full animate-pulse rounded-lg bg-surface-muted" />
        <span className="mt-3 block h-4 w-52 max-w-full animate-pulse rounded bg-surface-muted" />
        <span className="mt-8 block h-48 animate-pulse rounded-2xl bg-surface-muted" />
      </div>
      <div className="rounded-3xl border border-line bg-surface p-5 sm:p-7">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-b border-line py-3.5 last:border-b-0">
            <span className="size-10 animate-pulse rounded-full bg-surface-muted" />
            <span className="flex-1 space-y-2">
              <span className="block h-3.5 w-24 animate-pulse rounded bg-surface-muted" />
              <span className="block h-3 w-40 max-w-full animate-pulse rounded bg-surface-muted" />
            </span>
            <span className="block h-4 w-20 animate-pulse rounded bg-surface-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
