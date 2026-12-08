import React, { useEffect } from 'react';
import { Backspace } from '@phosphor-icons/react';

interface PinKeypadProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit?: (pin: string) => void;
  isError?: boolean;
  disabled?: boolean;
}

export const PinKeypad: React.FC<PinKeypadProps> = ({
  value,
  onChange,
  onSubmit,
  isError = false,
  disabled = false,
}) => {
  const handleDigit = (digit: string) => {
    if (disabled || value.length >= 4) return;
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate(25);
      } catch {}
    }
    const newVal = value + digit;
    onChange(newVal);
    if (newVal.length === 4 && onSubmit) {
      onSubmit(newVal);
    }
  };

  const handleBackspace = () => {
    if (disabled || value.length === 0) return;
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate(20);
      } catch {}
    }
    onChange(value.slice(0, -1));
  };

  const handleClear = () => {
    if (disabled || value.length === 0) return;
    onChange('');
  };

  // Soporte para teclado físico o emulador
  useEffect(() => {
    const handlePhysicalKeyDown = (e: KeyboardEvent) => {
      if (disabled) return;
      if (/^[0-9]$/.test(e.key)) {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Escape') {
        handleClear();
      }
    };
    window.addEventListener('keydown', handlePhysicalKeyDown);
    return () => window.removeEventListener('keydown', handlePhysicalKeyDown);
  }, [value, disabled]);

  return (
    <div className="w-full max-w-xs mx-auto space-y-6 select-none">
      {/* Indicadores visuales de 4 puntos (PIN Dots) */}
      <div
        className={`flex items-center justify-center gap-4 py-2 ${
          isError ? 'animate-shake' : ''
        }`}
      >
        {[0, 1, 2, 3].map((index) => {
          const filled = index < value.length;
          return (
            <div
              key={index}
              className={`w-4 h-4 rounded-full transition-all duration-200 ${
                isError
                  ? 'bg-rose-500 border-2 border-rose-600 scale-110'
                  : filled
                  ? 'bg-nx-ink border-2 border-nx-ink scale-110 shadow-xs'
                  : 'bg-nx-surface border-2 border-nx-border-strong'
              }`}
            />
          );
        })}
      </div>

      {/* Teclado numérico táctil grande para móvil */}
      <div className="grid grid-cols-3 gap-3 p-1">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={disabled}
            onClick={() => handleDigit(digit)}
            className="h-16 rounded-2xl bg-nx-surface hover:bg-nx-surface-2 active:bg-nx-border border border-nx-border text-2xl font-bold text-nx-ink shadow-xs flex items-center justify-center transition-transform active:scale-95 cursor-pointer touch-manipulation disabled:opacity-50"
          >
            {digit}
          </button>
        ))}

        {/* Fila inferior: Limpiar, 0, Borrar */}
        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={handleClear}
          className="h-16 rounded-2xl bg-nx-surface-2 hover:bg-nx-border active:bg-nx-border-strong text-xs font-bold uppercase tracking-wider text-nx-ink-2 flex items-center justify-center transition-transform active:scale-95 cursor-pointer touch-manipulation disabled:opacity-30"
        >
          Borrar
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => handleDigit('0')}
          className="h-16 rounded-2xl bg-nx-surface hover:bg-nx-surface-2 active:bg-nx-border border border-nx-border text-2xl font-bold text-nx-ink shadow-xs flex items-center justify-center transition-transform active:scale-95 cursor-pointer touch-manipulation disabled:opacity-50"
        >
          0
        </button>

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={handleBackspace}
          className="h-16 rounded-2xl bg-nx-surface-2 hover:bg-nx-border active:bg-nx-border-strong text-nx-ink-2 flex items-center justify-center transition-transform active:scale-95 cursor-pointer touch-manipulation disabled:opacity-30"
          title="Retroceso"
        >
          <Backspace size={24} weight="bold" />
        </button>
      </div>
    </div>
  );
};
