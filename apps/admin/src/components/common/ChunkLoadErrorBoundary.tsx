import React from 'react';
import { ArrowClockwise, WarningCircle, X } from '@phosphor-icons/react';

/**
 * Detecta errores de descarga de módulos dinámicos (`React.lazy`, chunks JS/CSS o `.wasm`)
 * típicos cuando se publicó una versión nueva y los hashes anteriores ya no existen.
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = String((error as any)?.name || '');
  const message = String((error as any)?.message || error || '');
  const combined = `${name} ${message}`.toLowerCase();
  return (
    combined.includes('chunkloaderror') ||
    combined.includes('failed to fetch dynamically imported module') ||
    combined.includes('importing a module script failed') ||
    combined.includes('error loading dynamically imported module') ||
    combined.includes('loading chunk') ||
    combined.includes('unable to preload css') ||
    combined.includes('dynamically imported module') ||
    combined.includes('zxing_reader') ||
    combined.includes('.wasm') ||
    combined.includes('expected a javascript') ||
    combined.includes('unexpected token')
  );
}

export interface NewVersionNoticeCardProps {
  onClose?: () => void;
  title?: string;
}

export const NewVersionNoticeCard: React.FC<NewVersionNoticeCardProps> = ({
  onClose,
  title = 'Hay una versión nueva. Actualizá la página.',
}) => {
  return (
    <div
      role="alert"
      data-testid="chunk-load-error-notice"
      className="w-full max-w-sm rounded-2xl border border-nx-border-strong bg-nx-surface text-nx-ink p-5 space-y-4 shadow-xl"
    >
      <div className="flex items-start gap-3">
        <WarningCircle size={24} weight="fill" className="text-amber-500 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="text-sm font-bold text-nx-ink leading-snug">{title}</p>
          <p className="text-xs text-nx-ink-2 leading-relaxed">
            No se recargó automáticamente para que no perdás lo que estás haciendo.
          </p>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          data-testid="chunk-load-reload-btn"
          onClick={() => window.location.reload()}
          className="flex-1 min-h-[44px] px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <ArrowClockwise size={15} weight="bold" />
          <span>Actualizar</span>
        </button>
        {onClose && (
          <button
            type="button"
            data-testid="chunk-load-close-btn"
            onClick={onClose}
            className="flex-1 min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface-2 text-nx-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <X size={15} weight="bold" />
            <span>Cerrar</span>
          </button>
        )}
      </div>
    </div>
  );
};

interface ChunkLoadErrorBoundaryProps {
  children: React.ReactNode;
  /** Cuando se usa dentro de un modal/overlay, muestra botón Cerrar sin perder la pantalla ni el carrito. */
  variant?: 'page' | 'overlay';
  onClose?: () => void;
  onError?: (error: Error) => void;
}

interface ChunkLoadErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

export class ChunkLoadErrorBoundary extends React.Component<
  ChunkLoadErrorBoundaryProps,
  ChunkLoadErrorBoundaryState
> {
  state: ChunkLoadErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
  };

  static getDerivedStateFromError(error: Error): ChunkLoadErrorBoundaryState {
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error: Error): void {
    this.props.onError?.(error);
  }

  handleDismiss = (): void => {
    this.setState({ hasError: false, isChunkError: false });
    this.props.onClose?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.state.isChunkError
      ? 'Hay una versión nueva. Actualizá la página.'
      : 'No se pudo cargar esta sección. Actualizá la página.';

    if (this.props.variant === 'overlay') {
      return (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Actualización disponible"
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-xs flex items-center justify-center p-5"
        >
          <NewVersionNoticeCard title={title} onClose={this.handleDismiss} />
        </div>
      );
    }

    return (
      <div className="min-h-[100dvh] w-full bg-nx-bg flex items-center justify-center p-5">
        <NewVersionNoticeCard title={title} />
      </div>
    );
  }
}
