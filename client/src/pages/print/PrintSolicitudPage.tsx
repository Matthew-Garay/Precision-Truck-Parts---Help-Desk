/**
 * PrintSolicitudPage.tsx
 *
 * Página /print/solicitud/:folio: carga la solicitud por folio y renderiza su
 * hoja de entrega (PrintSolicitudView).
 *
 * Export default: PrintSolicitudPage
 * Endpoint: GET /api/solicitudes/folio/:folio.
 *
 * @module client/pages/print/PrintSolicitudPage
 * @requires react
 * @requires react-router-dom
 * @requires ../../services/api-client.js
 * @requires ../../components/print/PrintSolicitudView.tsx
 * @requires ../../components/PrintShared.tsx
 * @requires ../../utils/print-utils.ts
 * @exports PrintSolicitudPage (default)
 */
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import PrintSolicitudView from '../../components/print/PrintSolicitudView.tsx';
import { LoadingPrint, ErrorPrint, PrintToolbar } from '../../components/PrintShared.tsx';
import { waitForImages } from '../../utils/print-utils.ts';

interface DetalleItem {
  id_solicitud_insumo: number;
  id_insumo: number;
  nombre: string;
  marca?: string | null;
  modelo?: string | null;
  num_serie?: string | null;
  /** Cantidad pedida por el empleado */
  cantidad: number;
  cantidad_solicitada?: number | null;
  /** Cantidad que el administrador acepto entregar */
  cantidad_aprobada?: number | null;
  cantidad_a_entregar?: number | null;
  descripcion?: string | null;
  justificacion?: string | null;
  aprobado?: number | null;
  imagen_url?: string | null;
}

interface Solicitud {
  folio_solicitud: string;
  fecha: string;
  estatus: string;
  prioridad: string;
  nombre_empleado: string;
  nombre_departamento: string;
  nombre_sucursal?: string | null;
  nombre_sucursal_origen?: string | null;
  nombre_sucursal_destino?: string | null;
  fecha_atencion?: string | null;
  justificacion?: string | null;
  observacion?: string | null;
  observacion_autor?: string | null;
  observacion_fecha?: string | null;
  /** Soporte tecnico (o admin) que acepto la solicitud. */
  quien_entrega?: string | null;
  detalle: DetalleItem[];
}

export default function PrintSolicitudPage() {
  const { folio }                 = useParams<{ folio: string }>();
  const [searchParams]            = useSearchParams();
  const [solicitud, setSolicitud] = useState<Solicitud | null>(null);
  const [error, setError]         = useState<string>("");
  const [ready, setReady]         = useState(false);

  useEffect(() => {
    if (!folio) return;
    // La sesión viaja en la cookie httpOnly (misma página de origen): sin token en la URL.
    fetch(`/api/solicitudes/folio/${folio}`, {
      headers: {
        "x-requested-with": "XMLHttpRequest",
      },
    })
      .then(r => {
        if (r.status === 401) throw new Error("Sesión expirada. Inicia sesión de nuevo y vuelve a exportar el PDF.");
        if (!r.ok) throw new Error(`Error ${r.status} al cargar la solicitud`);
        return r.json();
      })
      .then(data => setSolicitud(data))
      .catch(e => setError(e.message));
  }, [folio, searchParams]);

  useEffect(() => {
    if (!solicitud) return;
    document.title = `${solicitud.folio_solicitud}.pdf`;
    waitForImages().then(() => setReady(true));
  }, [solicitud]);

  if (error)      return <ErrorPrint message={error} />;
  if (!solicitud) return <LoadingPrint />;

  return (
    <>
      <PrintToolbar titulo={`Vista previa de solicitud ${solicitud.folio_solicitud}`} listo={ready} />
      <PrintSolicitudView solicitud={solicitud} />
    </>
  );
}
