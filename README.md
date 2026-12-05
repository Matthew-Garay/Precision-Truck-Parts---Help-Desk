<div align="center">

<img src="client/public/assets/img/PTP%20by%20Refividrio.png" alt="PTP by Refividrio" width="320">

# Precision HelpDesk

**Sistema web de mesa de ayuda y gestión de inventario de TI: tickets de soporte con SLA, solicitudes de insumos, manuales técnicos y métricas en tiempo real realizado con React, Node.js y MySQL.**

<br>

<img alt="JavaScript" src="https://skillicons.dev/icons?i=js,ts,html,css,react,vite,tailwind,nodejs,express,mysql,git,github,powershell,linux,windows" height="48">

<br>

<img alt="Socket.IO" src="https://img.shields.io/badge/Socket.IO-4-010101?style=for-the-badge&logo=socketdotio&logoColor=white">
<img alt="JWT" src="https://img.shields.io/badge/JWT-firmado-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white">
<img alt="Zod" src="https://img.shields.io/badge/Zod-4-3E67B1?style=for-the-badge">

<br><br>

<sub>Software propietario de uso institucional. Esta documentación se publica con fines de ingeniería de software, auditoría informática y evaluación académica. No se autoriza su redistribución ni su uso comercial sin autorización expresa de la titular.</sub>

</div>

---

## Operación diaria

El sistema organiza la atención de TI en tres procesos que se conectan entre sí. Cada ticket recibe un folio único y una prioridad, y sigue un control de tiempos que genera alertas al personal responsable. Las solicitudes de insumos pasan por una revisión por renglón antes de descontar existencias, y cada cambio de inventario queda registrado en el kárdex. Los cambios de estatus se difunden en tiempo real a los usuarios involucrados.

---

## Flujos clave

<details open>
<summary><strong>Flujo 1 · Ciclo de un ticket</strong></summary>

<br>

```mermaid
flowchart LR
    A["Creación del ticket<br/>categoría, prioridad y evidencias"] --> B["Asignación a técnico"]
    B --> C{"Seguimiento de SLA"}
    C -- "Sin técnico tras 24 h" --> D["Alerta a administración"]
    C -- "Cerca de 48 h" --> E["Alerta preventiva"]
    C -- "En plazo" --> F
    D --> F["Atención y resolución"]
    E --> F
    F --> G["Cierre manual del ticket"]
    G --> H["Notificación en tiempo real"]
    H --> I["Calificación de la atención"]
```

<sub>El sistema no cierra tickets de forma automática al vencer el plazo; solo emite alertas.</sub>

</details>

<details open>
<summary><strong>Flujo 2 · Solicitud de insumos y traslado</strong></summary>

<br>

```mermaid
flowchart LR
    A["Solicitud de insumos<br/>sin consulta previa de existencias"] --> B["Revisión por renglón<br/>por administración"]
    B --> C{"Decisión por renglón"}
    C -- "Renglón no aprobado o solicitud rechazada" --> D["Estatus actualizado"]
    C -- "Aprobado" --> E["Validación de stock<br/>en la misma transacción"]
    E --> F["Ruta de origen y destino<br/>entre sucursales"]
    F --> G["Movimiento en kárdex<br/>y descuento de existencias"]
    G --> H["Aviso de estatus al solicitante"]
```

</details>

<details open>
<summary><strong>Flujo 3 · Revisión desde administración y soporte técnico</strong></summary>

<br>

```mermaid
flowchart TD
    A["Panel de administración<br/>y soporte técnico"] --> B["Cola de tickets<br/>filtros por estatus y prioridad"]
    A --> C["Solicitudes de insumos"]
    A --> D["Métricas y monitor"]
    B --> E["Atención y documentación"]
    C --> F["Aprobación de renglones por administración<br/>observaciones y ruta por soporte técnico"]
    D --> G["Alertas en tiempo real<br/>SLA, tickets sin atender y stock crítico"]
    G --> E
```

</details>

---

## Módulos funcionales

| Módulo | Componentes | Funcionamiento |
|---|---|---|
| **Notificaciones en tiempo real** | Canal Socket.IO, salas y campana | Cada conexión se autentica con la sesión. Los eventos se dirigen a una sala personal o a la sala de administración; nunca se difunden a todos los clientes. La campana de la interfaz muestra los eventos recibidos y permite calificar un ticket resuelto. El correo se usa solo para el código de recuperación de contraseña. |
| **Inventario e insumos** | Catálogo, existencias, solicitudes y kárdex | Catálogo con fotografía y baja lógica. Las existencias son igual a la suma de sus movimientos. Las solicitudes se aprueban por renglón, con ruta de traslado entre sucursales. Cada entrada, salida o ajuste guarda saldo anterior y nuevo. Un trabajo horario avisa sobre el stock crítico. |
| **Tickets, SLA y manuales** | Folios, evidencias, historial y manuales | Folio único por ticket con bloqueo transaccional. Evidencias validadas por firma de archivo. Alerta a los 24 h sin técnico y alerta preventiva cerca de las 48 h. Historial de cambios por campo. Manuales PDF organizados por categoría, con búsqueda; su gestión está reservada al administrador. |

<details>
<summary><strong>Reglas del kárdex</strong></summary>

<br>

- Las operaciones concurrentes sobre un mismo insumo se serializan con bloqueo de fila. Una aprobación nunca compromete unidades que ya no existen.
- Una entrada puede corregirse, y la diferencia se recalcula en los saldos posteriores. La corrección se rechaza si el inventario quedaría negativo.
- Las salidas no cambian en cantidad. Se anulan con motivo y la anulación conserva el registro.
- Un insumo con movimientos o solicitudes pendientes no se elimina; se inhabilita.

</details>

---

## Diseño responsivo y experiencia de usuario

| Aspecto | Criterio aplicado |
|---|---|
| **Enfoque** | Base fluida con ajustes por ancho de pantalla. La hoja de estilos combina reglas generales y adaptaciones para pantallas angostas; no todas las vistas siguen un enfoque estrictamente *mobile-first*. |
| **Cuadrículas** | CSS Grid con columnas de ancho mínimo flexible, de modo que el número de columnas se adapta sin dejar huecos. Flexbox para barras, listas y alineaciones. |
| **Tablas y vistas densas** | Las tablas se contienen en áreas con desplazamiento horizontal controlado, para que una columna extensa no rompa el diseño en teléfono. |
| **Jerarquía tipográfica** | Escala de siete niveles semánticos. Títulos, cifras y acciones destacan por tamaño y peso; los metadatos usan niveles menores. Las hojas de impresión quedan fuera de la escala. |
| **Accesibilidad táctil** | En pantallas de hasta 767 px, los botones de acción tienen un área mínima de 44 × 44 px (criterio WCAG 2.5.5). |
| **Tema claro y oscuro** | Ambos temas usan tokens de color compartidos, de modo que el contraste se define en un solo lugar. La preferencia se conserva entre sesiones. |

---

## Seguridad y auditoría informática

Las capas de seguridad son independientes entre sí y se describen aquí a nivel conceptual.

| Capa | Propósito | Funcionamiento |
|---|---|---|
| **Identidad y sesiones** | Verificar quién accede | Contraseñas almacenadas con hash adaptativo. Tokens de sesión con vigencia limitada y revocación inmediata mediante una versión de sesión almacenada en la base de datos. Inicio federado con la cuenta corporativa (OAuth 2.0 y OpenID Connect), que solo vincula empleados registrados y activos. |
| **Control de acceso** | Limitar cada acción | Roles de administrador, técnico de soporte y usuario. Cada ruta protegida verifica autenticación, rol y titularidad del recurso. Ante un error interno, el acceso se deniega. |
| **Protección de peticiones** | Impedir mutaciones no autorizadas | Las operaciones de escritura exigen una cabecera de petición que bloquea solicitudes forjadas desde otros sitios. Límites de frecuencia en autenticación, recuperación, tickets y solicitudes. Solo los orígenes configurados pueden operar con credenciales. |
| **Validación de entradas** | Aceptar solo datos esperados | Esquemas de validación para cuerpo, parámetros y consultas. Consultas parametrizadas en toda la base. Sanitización del contenido enriquecido antes de mostrarlo. |
| **Archivos** | Admitir solo tipos permitidos | El tipo real se verifica por firma binaria, no por extensión. Los nombres en disco los genera el servidor y las rutas se validan contra el directorio permitido. |
| **Integridad transaccional** | Mantener consistencia | Operaciones que afectan varios registros se ejecutan en transacciones con bloqueo y se revierten por completo ante un fallo. Llaves foráneas y restricciones de dominio en la base de datos. |
| **Trazabilidad y auditoría** | Reconstruir hechos | Bitácora de inicios y cierres de sesión, historial de cambios por ticket con su actor y movimientos de inventario con saldo anterior y nuevo. La bitácora de telemetría es visible solo para administradores. |

---

## Estructura del repositorio

<details open>
<summary><strong>Árbol de carpetas principales</strong></summary>

<br>

```text
PrecisionTrucks_HelpDesk/
├── client/     Capa de presentación. Aplicación de página única en React 18 con Vite y Tailwind CSS 4.
├── server/     Capa de aplicación. API REST en Express 5 con rutas, controladores, servicios,
│               middlewares, trabajos programados y canal de tiempo real.
├── database/   Esquema de referencia, datos iniciales y migraciones versionadas.
└── docs/       Documentación técnica: arquitectura, contrato de API, modelo de datos,
                operación, seguridad y diseño de interfaz.
```

</details>

---

## Arquitectura del sistema

El sistema sigue una arquitectura **cliente-servidor desacoplada**. El cliente es una aplicación de página única que consume una API REST en JSON y un canal de tiempo real. El servidor aplica el patrón **Modelo-Vista-Controlador** en su capa de negocio: las rutas declaran los endpoints, los controladores orquestan cada operación y los servicios concentran el acceso a datos. La persistencia es relacional (MySQL 8). Las tareas programadas ejecutan vigilancia de SLA, limpieza de sesiones y alertas de stock, sin ejecuciones solapadas.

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
