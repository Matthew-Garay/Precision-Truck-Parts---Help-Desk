/**
 * PrintEntradasPage.tsx
 *
 * Página /print/entradas: lee de sessionStorage el payload preparado por
 * Inventario.jsx y renderiza PrintEntradasView para imprimir.
 *
 * Export default: PrintEntradasPage
 *
 * @module client/pages/print/PrintEntradasPage
 * @requires react
 * @requires ../../components/print/PrintEntradasView.tsx
 * @requires ../../components/PrintShared.tsx
 * @requires ../../utils/print-utils.ts
 * @exports PrintEntradasPage (default)
 */
import { useEffect, useState } from "react";
import PrintEntradasView, { EntradasPayload } from '../../components/print/PrintEntradasView.tsx';
import { LoadingPrint, ErrorPrint, PrintToolbar } from '../../components/PrintShared.tsx';
import { waitForImages } from '../../utils/print-utils.ts';

const SESSION_KEY = "print_entradas_datos";

export default function PrintEntradasPage() {
  const [payload, setPayload] = useState<EntradasPayload | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) { setError("No se encontraron datos para imprimir."); return; }
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.rows)) { setError("Datos inválidos."); return; }
      setPayload({
        rows:    parsed.rows,
        filtros: Array.isArray(parsed.filtros) ? parsed.filtros : [],
        total:   Number(parsed.total) || parsed.rows.length,
        tipo:    parsed.tipo === "Salida" ? "Salida" : "Entrada",
      });
    } catch {
      setError("Error al leer los datos de las entradas.");
    }
  }, []);

  useEffect(() => {
    if (!payload) return;
    waitForImages().then(() => setReady(true));
  }, [payload]);

  if (error)  return <ErrorPrint message={error} />;
  if (!payload) return <LoadingPrint />;

  return (
    <>
      <PrintToolbar titulo={`Vista previa — ${payload?.tipo === "Salida" ? "Salidas" : "Entradas"} de material (${payload.rows.length} registros)`} listo={ready} />
      <PrintEntradasView payload={payload} />
    </>
  );
}