import React from 'react';
import { Plus, NotePencil, ForkKnife } from '@phosphor-icons/react';
import type { Product } from '../types/mesero';

interface ProductCardProps {
  product: Product;
  quantityInCart: number;
  onAdd: () => void;
  onEditNotes?: () => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  quantityInCart,
  onAdd,
  onEditNotes,
}) => {
  const handleTap = () => {
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate(25);
      } catch {}
    }
    onAdd();
  };

  return (
    <div
      onClick={handleTap}
      className={`group relative p-3 rounded-2xl bg-nx-surface border transition-all duration-150 active:scale-[0.97] cursor-pointer touch-manipulation flex flex-col justify-between select-none shadow-xs ${
        quantityInCart > 0
          ? 'border-brand-500 ring-2 ring-brand-500/20 shadow-sm'
          : 'border-nx-border hover:border-nx-border-strong'
      }`}
    >
      {/* Badge de cantidad activa en comanda */}
      {quantityInCart > 0 && (
        <div className="absolute -top-2 -right-2 z-10 bg-brand-600 text-white font-black text-xs w-6 h-6 rounded-full flex items-center justify-center shadow-md animate-pulseTap">
          {quantityInCart}
        </div>
      )}

      {/* Imagen o Placeholder */}
      <div className="w-full aspect-4/3 rounded-xl bg-nx-surface-2 border border-nx-border overflow-hidden mb-2.5 flex items-center justify-center text-nx-ink-3">
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <ForkKnife size={26} weight="duotone" className="text-nx-ink-3" />
        )}
      </div>

      {/* Info */}
      <div className="space-y-1 flex-1 flex flex-col justify-between">
        <div>
          <h3 className="text-xs font-bold text-nx-ink line-clamp-2 leading-snug">
            {product.name}
          </h3>
          {product.description && (
            <p className="text-xs text-nx-ink-2 line-clamp-1 mt-0.5">
              {product.description}
            </p>
          )}
        </div>

        <div className="pt-2 flex items-center justify-between">
          <span className="text-xs font-black text-emerald-700 dark:text-emerald-400 font-mono">
            C$ {product.price.toFixed(2)}
          </span>

          <div className="flex items-center gap-1">
            {quantityInCart > 0 && onEditNotes && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditNotes();
                }}
                className="p-1 rounded-lg bg-nx-surface-2 hover:bg-nx-border text-nx-ink-2 cursor-pointer"
                title="Nota especial"
              >
                <NotePencil size={13} weight="bold" />
              </button>
            )}
            <div className="w-6 h-6 rounded-lg bg-nx-surface-2 group-hover:bg-brand-50 dark:group-hover:bg-brand-950/60 group-hover:text-brand-700 dark:group-hover:text-brand-300 flex items-center justify-center text-nx-ink-2 transition-colors">
              <Plus size={13} weight="bold" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
