"use client";

import { useEffect } from "react";

// evita seleccionar y copiar los datos de pacientes, duenos, etc. dentro del dashboard.
// los campos editables (inputs y textareas) siguen funcionando normal.
// es una barrera contra copiado casual: no reemplaza la seguridad del back.
function esEditable(destino: EventTarget | null): boolean {
  if (!(destino instanceof HTMLElement)) return false;
  if (destino.isContentEditable) return true;
  const campo = destino.closest("input, textarea");
  return !!campo && !campo.hasAttribute("readonly") && !campo.hasAttribute("disabled");
}

export function ProteccionContenido() {
  useEffect(() => {
    // en body para que tambien cubra los dialogos (se montan fuera del layout)
    document.body.classList.add("sin-seleccion");

    const bloquear = (e: Event) => {
      if (!esEditable(e.target)) e.preventDefault();
    };
    document.addEventListener("copy", bloquear);
    document.addEventListener("cut", bloquear);
    document.addEventListener("dragstart", bloquear);

    return () => {
      document.body.classList.remove("sin-seleccion");
      document.removeEventListener("copy", bloquear);
      document.removeEventListener("cut", bloquear);
      document.removeEventListener("dragstart", bloquear);
    };
  }, []);

  return null;
}
