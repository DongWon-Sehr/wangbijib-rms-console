import type { InputHTMLAttributes } from 'react';

/**
 * Native date input that always reads as 연/월/일 (`2026/12/24`). The browser draws the native value in the device locale
 * (mm/dd/yyyy on an English phone), so the real input sits transparent on top for tapping, keyboard and the picker.
 * `className` styles the visible box.
 */
export function DateInput({ className = '', value, onClick, ...rest }: InputHTMLAttributes<HTMLInputElement> & { value: string }) {
  return (
    <span
      className={`relative inline-flex items-center focus-within:outline-2 focus-within:outline-stone-400 has-[:disabled]:opacity-50 ${className}`}
    >
      <span aria-hidden="true" className={`pointer-events-none truncate tabular-nums ${value ? '' : 'text-stone-400'}`}>
        {value ? value.replaceAll('-', '/') : '연/월/일'}
      </span>
      <input
        type="date"
        value={value}
        onClick={(e) => {
          // Desktop browsers open the picker only from their own icon, which is invisible here.
          try {
            e.currentTarget.showPicker();
          } catch {
            /* not supported or not allowed: typing still works */
          }
          onClick?.(e);
        }}
        {...rest}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
    </span>
  );
}
