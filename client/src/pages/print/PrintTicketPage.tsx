/**
 * PrintTicketPage.tsx
 *
 * Página /print/ticket/:folio: carga el ticket por folio y renderiza su hoja
 * imprimible (PrintReportView).
 *
 * Export default: PrintTicketPage
 * Endpoint: GET /api/tickets/folio/:folio.
 *
 * @module client/pages/print/PrintTicketPage
 * @requires react
 * @requires react-router-dom
 * @requires ../../services/api-client.js
 * @requires ../../components/print/PrintReportView.tsx
 * @requires ../../components/PrintShared.tsx
 * @requires ../../utils/print-utils.ts
 * @exports PrintTicketPage (default)
 */
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import PrintReportView from '../../components/print/PrintReportView.tsx';
import { LoadingPrint, ErrorPrint, PrintToolbar } from '../../components/PrintShared.tsx';
import { waitForImages } from '../../utils/print-utils.ts';

interface TicketPrint {
  folio_ticket: string;
  titulo: string;
  descripcion: string;
  estatus: "En proceso" | "Resuelto" | "No Resuelto" | "Cancelado";
  prioridad: "Urgente" | "Alta" | "Media" | "Baja";
  nombre_empleado: string;
  nombre_departamento: string;
  nombre_sucursal: string | null;
  nombre_categoria: string;
  fecha_subido: string;
  fecha_resuelto: string | null;
  resuelto_por: string | null;
  comentarios: string | null;
  calificacion: number | null;
  imagenes: string[];
  generado_por?: string;
}

export default function PrintTicketPage() {
  const { folio } = useParams<{ folio: string }>();
  const [ticket, setTicket] = useState<TicketPrint | null>(null);
  const [error,  setError]  = useState<string>("");
  const [ready,  setReady]  = useState(false);

  useEffect(() => {
    if (!folio) return;
    // La sesión viaja en la cookie httpOnly (misma página de origen).
    fetch(`/api/tickets/folio/${folio}`, {
      headers: {
        "x-requested-with": "XMLHttpRequest",
      },
    })
      .then(r => {
        if (r.status === 401) throw new Error("Sesión expirada. Inicia sesión de nuevo y vuelve a exportar el PDF.");
        if (!r.ok) throw new Error(`Error ${r.status} al cargar el ticket`);
        return r.json();
      })
      .then(data => setTicket(data))
      .catch(e => setError(e.message));
  }, [folio]);

  useEffect(() => {
    if (!ticket) return;
    document.title = `${ticket.folio_ticket}.pdf`;
    waitForImages().then(() => setReady(true));
  }, [ticket]);

  if (error)  return <ErrorPrint message={error} />;
  if (!ticket) return <LoadingPrint />;

  return (
    <>
      <PrintToolbar titulo={`Vista previa del ticket ${ticket.folio_ticket}`} listo={ready} />
      <PrintReportView ticket={ticket} />
    </>
  );
}
