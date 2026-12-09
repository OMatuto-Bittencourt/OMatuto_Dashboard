const Bloco = ({ className }: { className: string }) => <div className={`animate-pulse rounded-2xl border border-border bg-surface-muted ${className}`} />;

export default function Carregando() {
  return (
    <div className="grid gap-5" role="status" aria-label="Carregando o DRE">
      <div className="h-10 w-48 animate-pulse rounded-lg bg-surface-muted" />
      <div className="flex flex-wrap gap-3">
        <Bloco className="h-11 w-56 rounded-full" />
        <Bloco className="h-11 w-56 rounded-full" />
        <Bloco className="h-11 w-64 rounded-full" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Bloco key={i} className={i === 4 ? "col-span-2 h-32 lg:col-span-1" : "h-32"} />
        ))}
      </div>
      <Bloco className="h-64" />
      <Bloco className="h-[560px]" />
      <span className="sr-only">Carregando…</span>
    </div>
  );
}
