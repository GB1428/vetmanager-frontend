"use client";

import * as React from "react";

import { Input, type InputProps } from "@/components/ui/input";
import { completarRut } from "@/lib/rut";

// Input de RUT: al tabular (blur) o apretar Enter calcula el dígito verificador (módulo 11)
// y deja el RUT formateado (12.345.678-5). Funciona controlado (value/onChange) y no controlado (defaultValue).
export function RutInput({ onBlur, onChange, onKeyDown, ...props }: InputProps) {
  const ref = React.useRef<HTMLInputElement>(null);
  const [error, setError] = React.useState<string | null>(null);

  function completar(el: HTMLInputElement) {
    const { valor, error: err } = completarRut(el.value);
    if (valor !== el.value) {
      // setter nativo + evento "input" para que React dispare onChange si el campo es controlado
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(el, valor);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    el.setCustomValidity(err ?? "");
    setError(err);
  }

  return (
    <>
      <Input
        {...props}
        ref={ref}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          e.currentTarget.setCustomValidity("");
          setError(null);
          onChange?.(e);
        }}
        onBlur={(e) => {
          completar(e.currentTarget);
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          // Enter envía el formulario: se completa antes para que pase la validación del pattern
          if (e.key === "Enter") completar(e.currentTarget);
          onKeyDown?.(e);
        }}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </>
  );
}
