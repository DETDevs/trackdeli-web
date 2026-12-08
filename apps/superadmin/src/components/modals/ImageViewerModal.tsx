import { X, ArrowSquareOut } from '@phosphor-icons/react';

interface ImageViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string | null;
  title?: string;
}

export const ImageViewerModal: React.FC<ImageViewerModalProps> = ({
  isOpen,
  onClose,
  imageUrl,
  title = 'Comprobante de Pago',
}) => {
  if (!isOpen || !imageUrl) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
      />

      <div className="relative max-w-2xl w-full bg-nx-surface rounded-2xl border border-nx-border-strong overflow-hidden z-10 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between px-6 py-4 border-b border-nx-border bg-nx-surface-2/50">
          <h3 className="text-sm font-semibold text-nx-ink">{title}</h3>
          <div className="flex items-center gap-2">
            <a
              href={imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 rounded-lg text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors"
              title="Abrir en pestaña nueva"
            >
              <ArrowSquareOut size={16} />
            </a>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="p-4 bg-nx-surface-2 flex items-center justify-center max-h-[75vh] overflow-auto">
          <img
            src={imageUrl}
            alt="Comprobante"
            className="max-w-full max-h-[70vh] object-contain rounded-lg shadow-sm"
          />
        </div>
      </div>
    </div>
  );
};
