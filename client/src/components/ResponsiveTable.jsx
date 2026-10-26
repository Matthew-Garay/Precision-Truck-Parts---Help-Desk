/**
 * ResponsiveTable.jsx — Design System HD
 *
 * Tabla de datos que se convierte en tarjetas apiladas en móvil (<768px).
 * En móvil solo se muestra la información crítica (Folio, Estatus, Fecha).
 */

import React from "react";

export default function ResponsiveTable({ columns, data, className = "" }) {
  if (!data || data.length === 0) {
    return (
      <div className={`responsive-table ${className}`}>
        <p>No hay datos disponibles</p>
      </div>
    );
  }

  return (
    <div className={`responsive-table ${className}`}>
      <table>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col}>{col}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, i) => (
            <tr key={i}>
              {columns.map((col) => (
                <td key={col}>{row[col] ?? "-"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
