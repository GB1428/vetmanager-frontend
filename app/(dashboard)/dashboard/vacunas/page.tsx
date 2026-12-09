"use client";

import { useEffect, useState } from "react";

import { VacunasView } from "@/components/vacunas/vacunas-view";
import { listarPacientes} from "@/lib/api";
import type { Paciente, Vacuna } from "@/lib/types";

// es componente de cliente porque el token de sesion vive en sessionStorage,
// desde el servidor de next las llamadas salen sin token y el back responde 401
export default function VacunasPage({ searchParams }: { searchParams: { paciente?: string } }) {
  const [pacientes, setPacientes] = useState<Paciente[]>([]);
  const [vacunas, setVacunas] = useState<Vacuna[]>([]);
  const [cargando, setCargando] = useState(true);
  const [hayError, setHayError] = useState(false);

  useEffect(() => {
    let activo = true;

    async function cargarDatos() {
  try {
    const listaPacientes = await listarPacientes();

    if (activo) {
      setPacientes(listaPacientes);
    }
  } catch (err) {
    console.error("Error al cargar pacientes:", err);

    if (activo) {
      setHayError(true);
    }
  } finally {
    if (activo) {
      setCargando(false);
    }
  }
}

    void cargarDatos();
    return () => {
      activo = false;
    };
  }, []);

  if (cargando) {
    return <p className="text-sm text-muted-foreground">Cargando vacunas...</p>;
  }

  return (
    <div className="space-y-4">
      {hayError && (
        <p className="text-sm text-destructive">
          No se pudieron cargar todos los datos. Revisa que el backend esté corriendo y que tu sesión siga activa.
        </p>
      )}
      <VacunasView pacientes={pacientes} vacunas={vacunas} pacienteInicialId={searchParams.paciente} />
    </div>
  );
}
