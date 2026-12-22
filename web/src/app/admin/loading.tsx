/** While the numbers of the panel arrive. */
export default function Loading() {
  return (
    <div role="status" aria-label="Carregando a administração…" className="w-full px-4 py-5 sm:px-5 lg:px-6 2xl:px-8 2xl:py-7">
      <span className="block h-8 w-56 animate-pulse rounded-lg bg-surface-muted" />
      <span className="mt-3 block h-4 w-96 max-w-full animate-pulse rounded bg-surface-muted" />
      <div className="mt-8 flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 rounded-3xl border border-line bg-surface p-5 sm:grid-cols-3 xl:grid-cols-6 sm:p-6">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="h-24 animate-pulse rounded-2xl bg-surface-muted" />
          ))}
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <span className="block h-60 animate-pulse rounded-2xl bg-surface-muted" />
        </div>
      </div>
    </div>
  );
}
