import { API_URL } from "@/lib/config";

export class ApiError extends Error {
  readonly status: number;
  readonly method: string;
  readonly url: string;
  readonly respuesta: string;
  readonly pista: string;

  constructor(
    mensaje: string,
    datos: {
      status: number;
      method: string;
      url: string;
      respuesta?: string;
      pista?: string;
    },
  ) {
    super(mensaje);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = "ApiError";
    this.status = datos.status;
    this.method = datos.method;
    this.url = datos.url;
    this.respuesta = datos.respuesta ?? "";
    this.pista = datos.pista ?? "";
  }
}

export function extraerMensajeBackend(cuerpo: string): string | null {
  const texto = cuerpo.trim();
  if (!texto) return null;

  try {
    const json = JSON.parse(texto) as { message?: unknown; error?: unknown };
    if (Array.isArray(json.message)) return json.message.map((m) => traducirMensaje(String(m))).join(" · ");
    if (typeof json.message === "string" && json.message) return traducirMensaje(json.message);
    if (typeof json.error === "string" && json.error) return json.error;
  } catch {
  }

  if (texto.startsWith("<")) return null;
  return texto.length > 300 ? `${texto.slice(0, 300)}…` : texto;
}


// nombres de campo como los ve la persona (el back usa nombres tecnicos como nom_mascota)
const ETIQUETAS_CAMPO: Record<string, string> = {
  rut: "RUT",
  nombre: "Nombre",
  nombre_completo: "Nombre completo",
  telefono: "Teléfono",
  correo: "Correo",
  email: "Correo",
  direccion: "Dirección",
  microchip: "Microchip",
  raza: "Raza",
  sexo: "Sexo",
  peso: "Peso",
  alergias: "Alergias",
  antecedentes: "Antecedentes",
  fecha_nacimiento: "Fecha de nacimiento",
  fecha_hora: "Fecha y hora",
  fecha: "Fecha",
  motivo: "Motivo",
  razon_consulta: "Motivo de la consulta",
  nom_mascota: "Nombre de la mascota",
  id_especie: "Especie",
  id_dueno: "Dueño",
  id_mascota: "Mascota",
  idDueno: "Dueño",
  idMascota: "Mascota",
  montoTotal: "Monto total",
  metodoPago: "Método de pago",
  estadoPago: "Estado de pago",
  medicamentos_indicaciones: "Medicamentos e indicaciones",
  proxima_dosis: "Próxima dosis",
  tipo_examen: "Tipo de examen",
  aceptado: "Aceptación de términos",
};

function etiquetaCampo(campo: string): string {
  const ultimo = campo.split(".").pop() ?? campo;
  if (ETIQUETAS_CAMPO[ultimo]) return ETIQUETAS_CAMPO[ultimo];
  const legible = ultimo.replace(/_/g, " ").trim();
  return legible.charAt(0).toUpperCase() + legible.slice(1);
}

// traduce los mensajes por defecto de class-validator (vienen en ingles) a algo que se entienda.
// los mensajes que el back ya escribio en español pasan igual.
export function traducirMensaje(mensaje: string): string {
  const m = mensaje.trim();
  let r: RegExpMatchArray | null;

  if ((r = m.match(/^property (\S+) should not exist$/))) {
    return `${etiquetaCampo(r[1])}: el servidor no reconoce este campo (avisa al equipo del back).`;
  }
  if ((r = m.match(/^(\S+) should not be empty$/))) return `${etiquetaCampo(r[1])} no puede quedar vacío.`;
  if ((r = m.match(/^(\S+) must be a string$/))) return `${etiquetaCampo(r[1])} debe ser texto.`;
  if ((r = m.match(/^(\S+) must be an integer number$/))) return `${etiquetaCampo(r[1])} debe ser un número entero.`;
  if ((r = m.match(/^(\S+) must be a number/))) return `${etiquetaCampo(r[1])} debe ser un número.`;
  if ((r = m.match(/^(\S+) must not be less than (\S+)$/))) {
    return `${etiquetaCampo(r[1])} no puede ser menor que ${r[2]}.`;
  }
  if ((r = m.match(/^(\S+) must not be greater than (\S+)$/))) {
    return `${etiquetaCampo(r[1])} no puede ser mayor que ${r[2]}.`;
  }
  if ((r = m.match(/^(\S+) must be longer than or equal to (\d+) characters$/))) {
    return `${etiquetaCampo(r[1])} debe tener al menos ${r[2]} caracteres.`;
  }
  if ((r = m.match(/^(\S+) must be shorter than or equal to (\d+) characters$/))) {
    return `${etiquetaCampo(r[1])} puede tener como máximo ${r[2]} caracteres.`;
  }
  if ((r = m.match(/^(\S+) must be an email$/))) return `${etiquetaCampo(r[1])} debe ser un correo válido.`;
  if ((r = m.match(/^(\S+) must match .* regular expression$/))) {
    const campo = etiquetaCampo(r[1]);
    return campo === "RUT" ? "El RUT debe tener el formato 12.345.678-5." : `${campo} tiene un formato no válido.`;
  }
  if ((r = m.match(/^(\S+) must be a valid ISO 8601 date string$/)) || (r = m.match(/^(\S+) must be a Date instance$/))) {
    return `${etiquetaCampo(r[1])} debe ser una fecha válida.`;
  }
  if ((r = m.match(/^(\S+) must be one of the following values: (.+)$/))) {
    return `${etiquetaCampo(r[1])} no es válido. Opciones: ${r[2]}.`;
  }
  if ((r = m.match(/^(\S+) must be a boolean value$/))) return `${etiquetaCampo(r[1])} debe ser sí o no.`;
  if ((r = m.match(/^(\S+) must be an array$/))) return `${etiquetaCampo(r[1])} debe ser una lista.`;
  if ((r = m.match(/^(\S+) must be an object$/)) || (r = m.match(/^nested property (\S+) must be either object or array/))) {
    return `Faltan datos de ${etiquetaCampo(r[1]).toLowerCase()}.`;
  }
  return m;
}

// mensajes genericos de Nest/HTTP que no dicen nada: se cambian por algo concreto segun el codigo
export function mensajeAmigable(status: number, crudo: string | null): string {
  const generico =
    !crudo ||
    /^(internal server error|bad request|unauthorized|forbidden( resource)?|not found|conflict|payload too large|unprocessable entity|bad request exception)$/i.test(crudo) ||
    /^cannot (get|post|patch|put|delete) /i.test(crudo);

  if (!generico) return crudo as string;

  switch (status) {
    case 400:
    case 422:
      return "Hay datos que el servidor no aceptó. Revisa los campos del formulario.";
    case 401:
      return "Tu sesión venció. Inicia sesión de nuevo.";
    case 403:
      return "No tienes permiso para hacer esto.";
    case 404:
      return "No se encontró el servicio o el registro. Puede que ya no exista.";
    case 409:
      return "Ya existe un registro igual. Revisa si el RUT, el correo o el microchip están repetidos.";
    case 413:
      return "El archivo es demasiado pesado.";
    default:
      return status >= 500
        ? "El servidor no pudo guardar los datos. Revisa que no haya valores repetidos (RUT, correo, microchip) o textos demasiado largos, e inténtalo de nuevo."
        : `El servidor respondió con un error (${status}).`;
  }
}

export function pistaParaError(status: number, method: string): string {
  const esEscritura = method !== "GET";

  if (status === 0) {
    return `no hubo respuesta del servidor, puede que el backend esté apagado o que la dirección (${API_URL}) no sea la correcta. si cambiaste el .env, reinicia el front. y si solo falla en el navegador, puede ser el cors`;
  }
  if (status === 400 || status === 422) {
    return "el back no aceptó los datos que le mandamos, puede que falte un campo, que sobre uno o que venga con otro tipo. el mensaje de arriba suele decir cuál";
  }
  if (status === 401 || status === 403) {
    return "parece que la sesión se venció o no hay permiso para esto, prueba iniciando sesión de nuevo";
  }
  if (status === 404) {
    return esEscritura
      ? "no encontré esa ruta o ese registro, puede que el id no exista o que el back no tenga ese endpoint. si el id sale como undefined, el dato no llegó desde el front"
      : "no encontré esa ruta, puede que el nombre no coincida con el del controlador del back";
  }
  if (status === 405) {
    return "el back no acepta ese método en esa ruta, quizás usa put en vez de patch";
  }
  if (status === 409) {
    return "ya existe algo igual, probablemente un rut, un correo o un microchip repetido";
  }
  if (status >= 500) {
    return "se cayó algo adentro del back, en su terminal debería aparecer el detalle. suele ser una relación que no existe o un campo vacío que no puede serlo";
  }
  return "el back respondió algo raro, el detalle debería estar en la consola";
}

export function mensajeParaUsuario(err: unknown, porDefecto: string): string {
  if (err instanceof Error && err.message) return err.message;
  return porDefecto;
}
