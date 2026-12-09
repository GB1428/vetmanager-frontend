"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Pill, Plus, RotateCcw, Syringe, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SelectOpciones } from "@/components/shared/select-opciones";
import { ESTADOS_PAGO, ESTADO_PAGO_INICIAL, METODOS_PAGO } from "@/lib/constants";
import { crearBoleta, listarCitasPorMascota, listarHistorialVacunas, listarRecetas } from "@/lib/api";
import { fechaLocalDeInstante, formatearFechaCorta, hoyLocalISO } from "@/lib/fechas";
import { mensajeParaUsuario } from "@/lib/errors";
import { marcarCobradosLocal, obtenerCobrados } from "@/lib/cobrados";
import { logError, logInfo } from "@/lib/logger";
import { formatearPeso } from "@/lib/utils";
import type { Boleta, Cita, Dueno, ItemBoleta, Paciente, RecetaCreada, RegistroVacuna } from "@/lib/types";

function precioNumero(valor: string): number {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function incluirPorDefecto(r: RegistroVacuna, fechaReferencia: string): boolean {
  return fechaLocalDeInstante(r.fechaAplicacion) === fechaReferencia;
}

// los medicamentos de una receta se marcan si la receta es de la cita elegida o del dia de referencia
function incluirRecetaPorDefecto(r: RecetaCreada, citaId: string, fechaReferencia: string): boolean {
  if (citaId && r.citaId === citaId) return true;
  return r.fecha === fechaReferencia;
}

function itemsDeReceta(r: RecetaCreada, citaId: string, fechaReferencia: string): ItemBoleta[] {
  return r.medicamentos.map<ItemBoleta>((m, idx) => ({
    uid: `receta-${r.id}::${idx}`,
    concepto: `${m.nombre} · receta del ${formatearFechaCorta(r.fecha)}`,
    precio: String(m.precio),
    incluido: incluirRecetaPorDefecto(r, citaId, fechaReferencia),
    origen: "receta",
  }));
}

export function NuevaBoletaDialog({
  duenos,
  pacientes,
  onClose,
  onCreada,
}: {
  duenos: Dueno[];
  pacientes: Paciente[];
  onClose: () => void;
  onCreada: (boleta: Boleta) => void;
}) {
  const [duenoId, setDuenoId] = useState("");
  const [pacienteId, setPacienteId] = useState("");
  const [citaId, setCitaId] = useState("");
  const [items, setItems] = useState<ItemBoleta[]>([]);
  const [registros, setRegistros] = useState<RegistroVacuna[]>([]);
  const [recetas, setRecetas] = useState<RecetaCreada[]>([]);
  // citas solo de la mascota elegida (se piden al back al elegirla, no se cargan todas)
  const [citasDeLaMascota, setCitasDeLaMascota] = useState<Cita[]>([]);
  const [cargandoCitas, setCargandoCitas] = useState(false);
  const [cargandoVacunas, setCargandoVacunas] = useState(false);
  // servicios que ya salieron en una boleta anterior: no se vuelven a ofrecer (salvo que se pida verlos)
  const [cobrados, setCobrados] = useState<Set<string>>(new Set());
  const [mostrarCobrados, setMostrarCobrados] = useState(false);
  const [totalManual, setTotalManual] = useState<string | null>(null);
  const [estadoPago, setEstadoPago] = useState(ESTADO_PAGO_INICIAL);
  const [metodoPago, setMetodoPago] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mascotasDelDueno = useMemo(() => pacientes.filter((p) => p.duenoId === duenoId), [pacientes, duenoId]);
  const citaSeleccionada = citasDeLaMascota.find((c) => c.id === citaId);

  const itemsVisibles = useMemo(
    () => items.filter((i) => mostrarCobrados || !cobrados.has(i.uid)),
    [items, cobrados, mostrarCobrados],
  );
  const cantidadCobrados = items.filter((i) => cobrados.has(i.uid)).length;

  const totalCalculado = useMemo(
    () => items.filter((i) => i.incluido).reduce((acc, i) => acc + precioNumero(i.precio), 0),
    [items],
  );
  const totalMostrado = totalManual ?? String(totalCalculado);

  useEffect(() => {
    if (!pacienteId) {
      setRegistros([]);
      setRecetas([]);
      setItems([]);
      setCitasDeLaMascota([]);
      return;
    }
    let activo = true;
    setCargandoVacunas(true);
    setCargandoCitas(true);
    setCitasDeLaMascota([]);

    listarCitasPorMascota(pacienteId)
      .then((lista) => {
        if (activo) setCitasDeLaMascota(lista);
      })
      .catch((err) => {
        if (!activo) return;
        logError("no se pudieron cargar las citas de la mascota para la boleta", err, { idMascota: pacienteId });
        setError(
          mensajeParaUsuario(err, "no pudimos traer las citas de la mascota, igual puedes guardar la boleta sin cita"),
        );
      })
      .finally(() => {
        if (activo) setCargandoCitas(false);
      });

    // vacunas y recetas se piden juntas, si una falla la otra igual se muestra
    Promise.allSettled([listarHistorialVacunas(pacienteId), listarRecetas(), obtenerCobrados(pacienteId)])
      .then(([resVacunas, resRecetas, resCobrados]) => {
        if (!activo) return;

        const listaVacunas = resVacunas.status === "fulfilled" ? resVacunas.value : [];
        const listaRecetas =
          resRecetas.status === "fulfilled" ? resRecetas.value.filter((r) => r.pacienteId === pacienteId) : [];

        setRegistros(listaVacunas);
        setRecetas(listaRecetas);

        const hoy = hoyLocalISO();
        const yaCobrados = resCobrados.status === "fulfilled" ? resCobrados.value : new Set<string>();
        setCobrados(yaCobrados);
        setMostrarCobrados(false);

        const sinCobrados = (lista: ItemBoleta[]) =>
          lista.map((i) => (yaCobrados.has(i.uid) ? { ...i, incluido: false } : i));

        setItems((prev) => sinCobrados([
          ...listaVacunas.map<ItemBoleta>((r) => ({
            uid: `vacuna-${r.id}`,
            concepto: `${r.vacunaNombre} · aplicada el ${formatearFechaCorta(fechaLocalDeInstante(r.fechaAplicacion))}`,
            precio: String(r.precio),
            incluido: incluirPorDefecto(r, hoy),
            origen: "vacuna",
          })),
          ...listaRecetas.flatMap((r) => itemsDeReceta(r, "", hoy)),
          ...prev.filter((i) => i.origen === "manual"),
        ]));

        if (resVacunas.status === "rejected") {
          logError("no se pudieron cargar las vacunas de la mascota para la boleta", resVacunas.reason, {
            idMascota: pacienteId,
          });
          setError(
            mensajeParaUsuario(
              resVacunas.reason,
              "no pudimos traer las vacunas de la mascota, igual puedes agregar los cobros a mano",
            ),
          );
        }
        if (resRecetas.status === "rejected") {
          logError("no se pudieron cargar las recetas de la mascota para la boleta", resRecetas.reason, {
            idMascota: pacienteId,
          });
          setError(
            mensajeParaUsuario(
              resRecetas.reason,
              "no pudimos traer las recetas de la mascota, igual puedes agregar los cobros a mano",
            ),
          );
        }
      })
      .finally(() => {
        if (activo) setCargandoVacunas(false);
      });
    return () => {
      activo = false;
    };
  }, [pacienteId]);

  function cambiarDueno(id: string) {
    setDuenoId(id);
    setPacienteId("");
    setCitaId("");
    setItems([]);
    setTotalManual(null);
    setError(null);
  }

  function cambiarPaciente(id: string) {
    setPacienteId(id);
    setCitaId("");
    setItems([]);
    setTotalManual(null);
    setError(null);
  }

  function cambiarCita(id: string) {
    setCitaId(id);
    const cita = citasDeLaMascota.find((c) => c.id === id);
    const referencia = cita ? cita.fecha : hoyLocalISO();
    setItems((prev) =>
      prev.map((i) => {
        if (i.origen === "vacuna") {
          const registro = registros.find((r) => `vacuna-${r.id}` === i.uid);
          return registro ? { ...i, incluido: !cobrados.has(i.uid) && incluirPorDefecto(registro, referencia) } : i;
        }
        if (i.origen === "receta") {
          const receta = recetas.find((r) => i.uid.startsWith(`receta-${r.id}::`));
          return receta ? { ...i, incluido: !cobrados.has(i.uid) && incluirRecetaPorDefecto(receta, id, referencia) } : i;
        }
        return i;
      }),
    );
    setTotalManual(null);
  }

  function actualizarItem(uid: string, cambios: Partial<ItemBoleta>) {
    setItems((prev) => prev.map((i) => (i.uid === uid ? { ...i, ...cambios } : i)));
    setTotalManual(null);
  }

  function agregarManual() {
    setItems((prev) => [
      ...prev,
      { uid: `manual-${Date.now()}`, concepto: "", precio: "", incluido: true, origen: "manual" },
    ]);
  }

  function quitarItem(uid: string) {
    setItems((prev) => prev.filter((i) => i.uid !== uid));
    setTotalManual(null);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const dueno = duenos.find((d) => d.id === duenoId);
    const paciente = pacientes.find((p) => p.id === pacienteId);

    if (!dueno) {
      setError("Selecciona un dueño.");
      return;
    }
    if (!paciente) {
      setError("Selecciona una mascota.");
      return;
    }
    const monto = Number(totalMostrado);
    if (totalMostrado === "" || !Number.isInteger(monto) || monto < 0) {
      setError("Ingresa un monto total válido (número entero).");
      return;
    }

    setGuardando(true);
    setError(null);

    try {
      const incluidos = items.filter((i) => i.incluido);
      const { boleta: creada, itemsGuardadosEnBack } = await crearBoleta({
        idDueno: Number(dueno.id),
        idMascota: Number(paciente.id),
        idCita: citaSeleccionada ? Number(citaSeleccionada.id) : undefined,
        montoTotal: monto,
        estadoPago: estadoPago.trim() || undefined,
        metodoPago: metodoPago.trim() || undefined,
        items: incluidos.map((i) => ({
          concepto: i.concepto.trim() || "Servicio",
          precio: precioNumero(i.precio),
          origen: i.origen,
          claveOrigen: i.origen === "manual" ? undefined : i.uid,
        })),
      });
      logInfo("boleta creada", { idBoleta: creada.idBoleta, monto, itemsGuardadosEnBack });

      // si el back no guardo el detalle, lo cobrado se recuerda solo en este navegador
      if (!itemsGuardadosEnBack) {
        marcarCobradosLocal(incluidos.filter((i) => i.origen !== "manual").map((i) => i.uid));
      }

      onCreada({
        ...creada,
        idMascota: Number(paciente.id),
        duenoNombre: creada.duenoNombre !== "—" ? creada.duenoNombre : dueno.nombre,
        pacienteNombre: creada.pacienteNombre !== "—" ? creada.pacienteNombre : paciente.nombre,
      });
      onClose();
    } catch (err) {
      logError("no se pudo guardar la boleta", err, { idDueno: dueno.id, monto });
      setError(mensajeParaUsuario(err, "no se pudo guardar la boleta, intenta de nuevo"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && !guardando && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Nueva Boleta</DialogTitle>
          <DialogDescription>
            Elige dueño y mascota: los cobros de sus vacunas y recetas se cargan solos y puedes ajustarlos.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Dueño *</Label>
            {duenos.length > 0 ? (
              <Select value={duenoId} onValueChange={cambiarDueno}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona un dueño" />
                </SelectTrigger>
                <SelectContent>
                  {duenos.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <div className="flex h-10 w-full items-center rounded-lg border border-dashed border-input bg-secondary/30 px-3 text-sm text-muted-foreground">
                No hay dueños registrados
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label>Mascota *</Label>
            <Select value={pacienteId} onValueChange={cambiarPaciente} disabled={!duenoId || mascotasDelDueno.length === 0}>
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    !duenoId
                      ? "Selecciona primero un dueño"
                      : mascotasDelDueno.length === 0
                      ? "Este dueño no tiene mascotas"
                      : "Selecciona una mascota"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {mascotasDelDueno.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Cita asociada (opcional)</Label>
            <Select value={citaId} onValueChange={cambiarCita} disabled={!pacienteId || cargandoCitas || citasDeLaMascota.length === 0}>
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    !pacienteId
                      ? "Selecciona primero una mascota"
                      : cargandoCitas
                      ? "Cargando citas..."
                      : citasDeLaMascota.length === 0
                      ? "Esta mascota no tiene citas"
                      : "Sin cita asociada"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {citasDeLaMascota.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.fecha} {c.hora} · {c.motivo || "Sin motivo"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {pacienteId && (
            <div className="space-y-3 rounded-2xl border bg-secondary/30 p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Detalle del cobro</p>
                <button
                  type="button"
                  onClick={agregarManual}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  <Plus className="h-3 w-3" />
                  Agregar concepto
                </button>
              </div>

              {cargandoVacunas ? (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Cargando vacunas y recetas...
                </p>
              ) : itemsVisibles.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {cantidadCobrados > 0
                    ? "Todos los servicios de esta mascota ya fueron cobrados. Agrega un concepto para cobrar algo nuevo."
                    : "Esta mascota no tiene vacunas ni recetas registradas. Agrega un concepto para cobrar."}
                </p>
              ) : (
                <ul className="space-y-2">
                  {itemsVisibles.map((i) => (
                    <li key={i.uid} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={i.incluido}
                        onChange={(e) => actualizarItem(i.uid, { incluido: e.target.checked })}
                        className="h-4 w-4 shrink-0 accent-primary"
                        aria-label="Incluir en la boleta"
                      />
                      {i.origen !== "manual" ? (
                        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs">
                          {i.origen === "receta" ? (
                            <Pill className="h-3.5 w-3.5 shrink-0 text-primary" />
                          ) : (
                            <Syringe className="h-3.5 w-3.5 shrink-0 text-primary" />
                          )}
                          <span className="truncate">{i.concepto}</span>
                          {cobrados.has(i.uid) && (
                            <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                              Ya cobrado
                            </span>
                          )}
                        </span>
                      ) : (
                        <Input
                          value={i.concepto}
                          onChange={(e) => actualizarItem(i.uid, { concepto: e.target.value })}
                          placeholder="Concepto (ej. Consulta)"
                          className="h-8 min-w-0 flex-1 text-xs"
                        />
                      )}
                      <Input
                        type="number"
                        min="0"
                        step="1"
                        value={i.precio}
                        onChange={(e) => actualizarItem(i.uid, { precio: e.target.value })}
                        placeholder="0"
                        className="h-8 w-24 shrink-0 text-xs"
                        aria-label="Precio"
                      />
                      {i.origen === "manual" && (
                        <button
                          type="button"
                          onClick={() => quitarItem(i.uid)}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          aria-label="Quitar concepto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {cantidadCobrados > 0 && (
                <button
                  type="button"
                  onClick={() => setMostrarCobrados((v) => !v)}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  {mostrarCobrados
                    ? "Ocultar servicios ya cobrados"
                    : `Ver ${cantidadCobrados} servicio${cantidadCobrados === 1 ? "" : "s"} ya cobrado${cantidadCobrados === 1 ? "" : "s"} en boletas anteriores`}
                </button>
              )}

              <p className="text-xs text-muted-foreground">
                Se marcan las vacunas aplicadas y las recetas de {citaSeleccionada ? "el día de la cita" : "hoy"}. Puedes marcar
                otras o cambiar cualquier precio.
              </p>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="boleta-monto">Monto Total *</Label>
              {totalManual !== null && (
                <button
                  type="button"
                  onClick={() => setTotalManual(null)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  Recalcular ({formatearPeso(totalCalculado)})
                </button>
              )}
            </div>
            <Input
              id="boleta-monto"
              type="number"
              min="0"
              step="1"
              placeholder="Ej: 45000"
              value={totalMostrado}
              onChange={(e) => setTotalManual(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="boleta-estado">Estado de Pago</Label>
              <SelectOpciones
                id="boleta-estado"
                value={estadoPago}
                onValueChange={setEstadoPago}
                opciones={ESTADOS_PAGO}
                placeholder="Selecciona un estado"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="boleta-metodo">Método de Pago</Label>
              <SelectOpciones
                id="boleta-metodo"
                value={metodoPago}
                onValueChange={setMetodoPago}
                opciones={METODOS_PAGO}
                placeholder="Selecciona un método"
              />
            </div>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button type="submit" className="w-full rounded-full" disabled={guardando}>
            {guardando && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            Guardar Boleta
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
