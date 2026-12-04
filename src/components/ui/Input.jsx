import React, { useId } from 'react';

export function CharCounter({ value, max, className = '' }) {
  if (!max) return null;
  const count = String(value ?? '').length;
  const ratio = count / max;
  const tone =
    ratio >= 1
      ? 'text-red-700 font-semibold'
      : ratio >= 0.85
        ? 'text-amber-700 font-medium'
        : 'text-[#7a7a7a]';

  return (
    <span className={`tabular-nums text-[11px] ${tone} ${className}`}>
      {count}/{max}
    </span>
  );
}

export function Input({
  icon: Icon,
  label,
  error,
  hint,
  showCounter = false,
  className = '',
  ...props
}) {
  const generatedId = useId();
  const controlId = props.id || generatedId;
  const showMax = showCounter && typeof props.maxLength === 'number';

  return (
    <div className="space-y-1.5">
      {(label || showMax) && (
        <div className="flex items-center justify-between gap-2">
          {label && (
            <label htmlFor={controlId} className="text-sm font-semibold text-[#333333]">
              {label}
            </label>
          )}
          {showMax && <CharCounter value={props.value} max={props.maxLength} />}
        </div>
      )}
      <div className="relative">
        {Icon && (
          <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7a7a7a]" size={18} />
        )}
        <input
          id={controlId}
          className={`min-h-11 w-full rounded-lg border border-[#e0e0e0] bg-white px-3.5 py-2.5 text-sm text-[#1d1d1f] outline-none transition focus:border-[#0066cc] focus:ring-2 focus:ring-[#0066cc]/15 ${
            error ? 'border-red-500 ring-2 ring-red-500/15' : ''
          } ${Icon ? 'pl-11' : ''} ${className}`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${controlId}-error` : undefined}
          {...props}
        />
      </div>
      {hint && !error && <p className="text-xs text-[#7a7a7a]">{hint}</p>}
      {error && (
        <p id={`${controlId}-error`} className="mt-1 flex items-center gap-1 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function Textarea({
  label,
  error,
  hint,
  showCounter = true,
  className = '',
  ...props
}) {
  const generatedId = useId();
  const controlId = props.id || generatedId;
  const showMax = showCounter && typeof props.maxLength === 'number';

  return (
    <div className="space-y-1.5">
      {(label || showMax) && (
        <div className="flex items-center justify-between gap-2">
          {label && (
            <label htmlFor={controlId} className="text-sm font-semibold text-[#333333]">
              {label}
            </label>
          )}
          {showMax && <CharCounter value={props.value} max={props.maxLength} />}
        </div>
      )}
      <textarea
        id={controlId}
        className={`w-full rounded-lg border border-[#e0e0e0] bg-white px-3.5 py-2.5 text-sm text-[#1d1d1f] outline-none transition focus:border-[#0066cc] focus:ring-2 focus:ring-[#0066cc]/15 ${
          error ? 'border-red-500 ring-2 ring-red-500/15' : ''
        } ${className}`}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${controlId}-error` : undefined}
        {...props}
      />
      {hint && !error && <p className="text-xs text-[#7a7a7a]">{hint}</p>}
      {error && (
        <p id={`${controlId}-error`} className="mt-1 flex items-center gap-1 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function Select({ icon: Icon, label, error, children, className = '', ...props }) {
  const generatedId = useId();
  const controlId = props.id || generatedId;

  return (
    <div className="space-y-2">
      {label && (
        <label htmlFor={controlId} className="text-sm font-semibold text-[#333333]">{label}</label>
      )}
      <div className="relative">
        {Icon && (
          <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7a7a7a]" size={18} />
        )}
        <select
          id={controlId}
          className={`min-h-11 w-full appearance-none rounded-lg border border-[#e0e0e0] bg-white px-3.5 py-2.5 text-sm text-[#1d1d1f] outline-none transition focus:border-[#0066cc] focus:ring-2 focus:ring-[#0066cc]/15 ${
            error ? 'border-red-500' : ''
          } ${Icon ? 'pl-11' : ''} ${className}`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${controlId}-error` : undefined}
          {...props}
        >
          {children}
        </select>
      </div>
      {error && <p id={`${controlId}-error`} className="mt-1 text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
