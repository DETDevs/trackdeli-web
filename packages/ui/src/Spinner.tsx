export const Spinner = ({ className = '' }: { className?: string }) => (
  <div
    role="status"
    aria-label="Cargando"
    className={`spinner inline-flex items-center justify-center ${className}`}
  >
    <span className="h-5 w-5 rounded-full border-2 border-nx-border-strong border-t-nx-ink animate-spin" />
    <span className="sr-only">Cargando...</span>
  </div>
);
