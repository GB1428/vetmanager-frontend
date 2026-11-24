// módulo 11 para el RUT chileno (misma lógica que usa el back en src/duenos/rut.validator.ts)

/** Calcula el dígito verificador de un cuerpo numérico (sin puntos ni guion). Ej: "12345678" -> "4" */
export function calcularDv(cuerpo: string): string {
  let suma = 0;
  let factor = 2;
  for (let i = cuerpo.length - 1; i >= 0; i -= 1) {
    suma += Number(cuerpo[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const resultado = 11 - (suma % 11);
  if (resultado === 11) return "0";
  if (resultado === 10) return "K";
  return String(resultado);
}

/** Pone puntos y guion: ("12345678", "5") -> "12.345.678-5" */
export function formatearRut(cuerpo: string, dv: string): string {
  return `${cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${dv}`;
}

export interface ResultadoRut {
  /** valor que debe quedar en el input (formateado si se pudo interpretar, el original si no) */
  valor: string;
  /** mensaje de error para mostrar, o null si el RUT quedó bien (o el campo está vacío) */
  error: string | null;
}

/**
 * Se llama al salir del campo (blur / tabular).
 * - "12345678"      -> "12.345.678-5"  (calcula el dígito verificador)
 * - "12345678-"     -> "12.345.678-5"
 * - "12.345.678-5"  -> lo deja igual y verifica que el dígito sea el correcto
 * - "12345678-9"    -> lo deja como lo escribió, pero marca error (el correcto sería 5)
 * Cuerpo válido: 7 u 8 dígitos (igual que el back).
 */
export function completarRut(entrada: string): ResultadoRut {
  const original = entrada;
  const s = entrada.trim().toUpperCase();
  if (!s) return { valor: original, error: null };

  const limpio = s.replace(/[^0-9K]/g, "");
  const terminaEnGuion = /-\s*$/.test(s);
  const tieneGuion = s.includes("-");

  let cuerpo: string;
  let dvIngresado: string | null;

  if (tieneGuion && !terminaEnGuion) {
    cuerpo = limpio.slice(0, -1);
    dvIngresado = limpio.slice(-1);
  } else if (terminaEnGuion) {
    cuerpo = limpio;
    dvIngresado = null;
  } else if (limpio.endsWith("K") || limpio.length === 9) {
    // sin guion pero ya trae el dígito (termina en K o son 9 caracteres)
    cuerpo = limpio.slice(0, -1);
    dvIngresado = limpio.slice(-1);
  } else {
    // sin guion y 7 u 8 dígitos: es solo el cuerpo, se calcula el verificador
    cuerpo = limpio;
    dvIngresado = null;
  }

  if (!/^\d{7,8}$/.test(cuerpo)) {
    return { valor: original, error: "El RUT debe tener 7 u 8 dígitos antes del verificador." };
  }

  const dvCorrecto = calcularDv(cuerpo);

  if (dvIngresado === null) {
    return { valor: formatearRut(cuerpo, dvCorrecto), error: null };
  }

  const valor = formatearRut(cuerpo, dvIngresado);
  if (dvIngresado !== dvCorrecto) {
    return { valor, error: `El dígito verificador no coincide (el correcto sería ${dvCorrecto}).` };
  }
  return { valor, error: null };
}
