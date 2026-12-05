<div align="center">

<img src="client/public/assets/img/PTP%20by%20Refividrio.png" alt="PTP by Refividrio" width="320">

# PrecisionTrucks HelpDesk

**Sistema web de mesa de ayuda y gestión de inventario de TI: tickets de soporte con SLA, solicitudes de insumos, manuales técnicos y métricas en tiempo real realizado con React, Node.js y MySQL.**

<br>

<img alt="React" src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black">
<img alt="Vite" src="https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white">
<img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white">
<img alt="Node.js" src="https://img.shields.io/badge/Node.js-22_LTS-339933?style=for-the-badge&logo=nodedotjs&logoColor=white">
<img alt="Express" src="https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white">
<img alt="MySQL" src="https://img.shields.io/badge/MySQL-8-4479A1?style=for-the-badge&logo=mysql&logoColor=white">
<img alt="Socket.IO" src="https://img.shields.io/badge/Socket.IO-4-010101?style=for-the-badge&logo=socketdotio&logoColor=white">
<img alt="JWT" src="https://img.shields.io/badge/JWT-firmado-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white">
<img alt="Zod" src="https://img.shields.io/badge/Zod-4-3E67B1?style=for-the-badge">

<br>

<sub>Software propietario de uso institucional. Esta documentación se publica con fines de ingeniería de software, auditoría informática y evaluación académica. No se autoriza su redistribución ni su uso comercial sin autorización expresa de la titular.</sub>

</div>

---

## Operación y flujos clave

### Administrador y técnico de soporte

```mermaid
flowchart LR
    A["Recepción del ticket"] --> B["Asignación a técnico"]
    B --> C{"Seguimiento de SLA"}
    C -- "Próximo a vencer" --> D["Alerta preventiva"]
    C -- "En plazo" --> E
    D --> E["Atención y evidencias"]
    E --> F{"¿Requiere insumos?"}
    F -- "Sí" --> G["Aprobación de renglones<br/>con descuento de stock"]
    F -- "No" --> H
    G --> H["Resolución y cierre"]
    H --> I["Notificación al solicitante"]
```

### Usuario final

```mermaid
flowchart LR
    A["Inicio de sesión"] --> B{"Tipo de trámite"}
    B --> C["Ticket de soporte<br/>con evidencias"]
    B --> D["Solicitud de insumos"]
    B --> E["Consulta de manuales"]
    C --> F["Seguimiento en tiempo real"]
    D --> F
    F --> G["Ticket resuelto"]
    G --> H["Calificación de la atención"]
```

---

## Módulos funcionales

| Módulo | Funcionamiento |
|---|---|
| **Tickets y SLA** | Registro con categoría, prioridad y evidencias validadas. Cada ticket recibe un folio único generado con bloqueo transaccional. El control de tiempos emite alertas: aviso cuando un ticket lleva 24 h sin técnico asignado y alerta preventiva cerca del límite de 48 h. El sistema no cierra tickets de forma automática. |
| **Notificaciones en tiempo real** | Canal bidireccional con WebSockets autenticados con la sesión. Cada cliente entra a una sala personal y los administradores a una sala propia, de modo que los eventos se dirigen y nunca se difunden a todos. La campana de la interfaz muestra los eventos recibidos y permite calificar tickets resueltos. El correo se reserva al código de recuperación de contraseña. |
| **Inventario, insumos y kárdex** | Existencias por insumo, solicitudes por renglón con aprobación individual y ruta de traslado entre sucursales. Cada entrada, salida o ajuste genera un movimiento con saldo anterior y nuevo, y se registra en la misma transacción que el cambio de stock. Un trabajo horario avisa sobre el stock crítico. |
| **Manuales técnicos** | Repositorio de documentos PDF organizados por categoría, con búsqueda por texto. La gestión está reservada al administrador. |

<details>
<summary><strong>Reglas del kárdex</strong></summary>

<br>

- Las operaciones concurrentes sobre un mismo insumo se serializan con bloqueo de fila; una aceptación nunca compromete unidades que ya no existen.
- Una entrada puede corregirse y la diferencia se recalcula en los saldos posteriores. La corrección se rechaza si el inventario quedaría negativo.
- Las salidas no se modifican en cantidad. Se anulan con motivo, y la anulación conserva el registro.
- Un insumo con movimientos o solicitudes pendientes no se elimina; se inhabilita.

</details>

---

## Diseño responsivo y experiencia de usuario

| Aspecto | Criterio aplicado |
|---|---|
| **Enfoque** | Base fluida con ajustes por ancho de pantalla. La hoja de estilos combina reglas generales con adaptaciones para pantallas angostas; no todas las vistas siguen un enfoque estrictamente *mobile-first*. |
| **Cuadrículas** | CSS Grid con columnas de ancho mínimo flexible, de modo que el número de columnas se adapta sin dejar huecos. Flexbox para barras, listas y alineaciones. |
| **Tablas y vistas densas** | Las tablas se contienen en áreas con desplazamiento horizontal controlado, para que una columna extensa no rompa el diseño en teléfono. |
| **Jerarquía tipográfica** | Escala de siete niveles semánticos. Títulos, cifras y acciones destacan por tamaño y peso; los metadatos usan niveles menores. Las hojas de impresión quedan fuera de la escala. |
| **Accesibilidad táctil** | En pantallas de hasta 767 px, los botones de acción tienen un área mínima de 44 × 44 px (criterio WCAG 2.5.5). |
| **Tema claro y oscuro** | Ambos temas usan tokens de color compartidos, de modo que el contraste se define en un solo lugar. La preferencia se conserva entre sesiones. |

---

## Seguridad y auditoría informática

Las capas de seguridad son independientes y se describen aquí a nivel conceptual.

| Capa | Propósito | Funcionamiento |
|---|---|---|
| **Identidad y sesiones** | Verificar quién accede | Contraseñas almacenadas con hash adaptativo. Sesiones firmadas con vigencia limitada y revocación inmediata mediante una versión de sesión almacenada en la base de datos. Inicio federado con la cuenta corporativa (OAuth 2.0 y OpenID Connect), que solo vincula empleados registrados y activos. |
| **Control de acceso** | Limitar cada acción | Roles de administrador, técnico de soporte y usuario. Cada ruta protegida verifica autenticación, rol y titularidad del recurso. Ante un error interno, el acceso se deniega. |
| **Protección de peticiones** | Impedir mutaciones no autorizadas | Las operaciones de escritura exigen una cabecera de petición que bloquea solicitudes forjadas desde otros sitios. Límites de frecuencia en autenticación, recuperación, tickets y solicitudes. Solo los orígenes configurados pueden operar con credenciales. |
| **Validación de entradas** | Aceptar solo datos esperados | Esquemas de validación para cuerpo, parámetros y consultas. Consultas parametrizadas en toda la base. Sanitización del contenido enriquecido antes de mostrarlo. |
| **Archivos** | Admitir solo tipos permitidos | El tipo real se verifica por firma binaria, no por extensión. Los nombres en disco los genera el servidor y las rutas se validan contra el directorio permitido. |
| **Integridad transaccional** | Mantener consistencia | Operaciones que afectan varios registros en transacciones con bloqueo, con reversión completa ante fallo. Llaves foráneas y restricciones de dominio en la base de datos. |
| **Trazabilidad y auditoría** | Reconstruir hechos | Bitácora de inicios y cierres de sesión, historial de cambios por ticket con su actor y movimientos de inventario con saldo anterior y nuevo. La bitácora de telemetría es visible solo para administradores. |

---

## Estructura del repositorio

<details open>
<summary><strong>Árbol de carpetas principales</strong></summary>

<br>

```text
PrecisionTrucks_HelpDesk/
├── client/     Capa de presentación. Aplicación de página única en React 18 con Vite y Tailwind CSS.
├── server/     Capa de aplicación. API REST en Express 5 con controladores, rutas, servicios,
│               middlewares, trabajos programados y canal de tiempo real.
├── database/   Esquema de referencia, datos iniciales y migraciones versionadas.
└── docs/       Documentación técnica: arquitectura, contrato de API, modelo de datos,
                operación, seguridad y diseño de interfaz.
```

</details>

---

## Arquitectura del sistema

El sistema sigue una arquitectura **cliente-servidor desacoplada**. El cliente es una aplicación de página única que consume una API REST en JSON y un canal de tiempo real. El servidor aplica el patrón **Modelo-Vista-Controlador** en su capa de negocio: las rutas declaran los endpoints, los controladores orquestan cada operación y los servicios concentran el acceso a datos. La persistencia es relacional (MySQL 8), y las tareas programadas ejecutan vencimientos, sesiones y stock sin ejecuciones solapadas.

```mermaid
flowchart LR
    subgraph Cliente["Cliente · Vista"]
        SPA["React 18 · Vite 6<br/>Tailwind CSS 4"]
    end

    subgraph Servidor["Servidor · Node.js 22 · Express 5"]
        MW["Middlewares<br/>seguridad · roles · validación"]
        RT["Rutas"]
        CT["Controladores"]
        SV["Servicios y modelo"]
        WK["Tareas programadas"]
        IO["Tiempo real<br/>Socket.IO"]
        MW --> RT --> CT --> SV
        CT --> IO
        WK --> SV
    end

    DB[("MySQL 8")]
    SPA -- "HTTPS · JSON" --> MW
    SPA <-- "WebSocket autenticado" --> IO
    SV --> DB
```

Documentación técnica detallada:

- [Arquitectura y requisitos](docs/ARQUITECTURA_Y_REQUISITOS.md)
- [Contrato de API](docs/CONTRATO_API.md)
- [Modelo y base de datos](docs/MODELO_Y_BASE_DE_DATOS.md)
- [Servidor y operación](docs/SERVIDOR_Y_OPERACION.md)
- [Seguridad y auditoría](docs/SEGURIDAD_Y_AUDITORIA.md)
- [Diseño UX/UI](docs/DISENO_UX_UI.md)

---

<div align="center">
  <sub>PRECISION TRUCK PARTS, PARTS AND ACCESSORIES, S.A. DE C.V.</sub>
</div>
