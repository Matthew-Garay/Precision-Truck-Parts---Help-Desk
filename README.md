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

## Modelo operativo

El HelpDesk organiza la atención de TI en tres procesos conectados.

| Proceso | Qué garantiza |
|---|---|
| **Atención de incidencias** | Cada ticket recibe un folio único, una categoría y una prioridad. El control de tiempos vigila el acuerdo de nivel de servicio (SLA) y emite alertas al personal responsable. |
| **Abasto de insumos** | Las solicitudes se aprueban por partida. Al aprobar, el stock se valida y se descuenta dentro de la misma transacción que el movimiento de kárdex. |
| **Seguimiento** | Los cambios de estatus se difunden por un canal en tiempo real autenticado. Cada cambio queda registrado con su actor para su revisión posterior. |

---

## Flujos clave

<details open>
<summary><strong>Flujo 1 · Creación, atención, resolución y cierre de un ticket</strong></summary>

<br>

```mermaid
flowchart LR
    A["Reporte del usuario<br/>categoría, prioridad y evidencias"] --> B["Asignación a técnico"]
    B --> C{"Control de tiempos"}
    C -- "Sin técnico tras 24 h" --> D["Alerta a administración"]
    C -- "Cerca del límite de 48 h" --> E["Alerta preventiva"]
    C -- "Dentro de plazo" --> F
    D --> F["Atención y diagnóstico<br/>con historial de cambios"]
    E --> F
    F --> G["Resolución documentada<br/>y cierre manual"]
    G --> H["Notificación en tiempo real"]
    H --> I["Calificación de la atención"]
```

<sub>El sistema no cierra tickets de forma automática al vencer el plazo. Retiró esa regla y hoy solo emite alertas.</sub>

</details>

<details open>
<summary><strong>Flujo 2 · Solicitud, aprobación por partida y traslado de insumos</strong></summary>

<br>

```mermaid
flowchart LR
    A["Solicitud del usuario<br/>sin consulta previa de existencias"] --> B["Revisión por partida<br/>por administración"]
    B --> C{"Resolución de la partida"}
    C -- "No aprobada o solicitud rechazada" --> D["Estatus actualizado<br/>y aviso al solicitante"]
    C -- "Aprobada" --> E["Validación de stock<br/>en la misma transacción"]
    E --> F["Ruta de origen y destino<br/>entre sucursales"]
    F --> G["Movimiento en kárdex<br/>y descuento de existencias"]
    G --> H["Aviso de estatus al solicitante"]
```

</details>

<details open>
<summary><strong>Flujo 3 · Control desde administración y soporte técnico</strong></summary>

<br>

```mermaid
flowchart TD
    A["Panel de administración<br/>y soporte técnico"] --> B["Cola de tickets<br/>filtros por estatus, prioridad y categoría"]
    A --> C["Solicitudes de insumos"]
    A --> D["Métricas e indicadores"]
    A --> M["Monitor del sistema<br/>solo administración"]
    B --> E["Atención, documentación<br/>y resolución"]
    C --> F["Aprobación de partidas por administración<br/>observaciones y ruta por soporte técnico"]
    D --> G["Alertas en tiempo real<br/>SLA, tickets sin atender y stock crítico"]
    G --> E
```

</details>

---

## Módulos funcionales

### Notificaciones en tiempo real

| Elemento | Funcionamiento |
|---|---|
| **Canal** | Conexión bidireccional con WebSockets. Cada conexión se autentica con la sesión del usuario; si la sesión no es válida, el canal se rechaza. |
| **Segmentación** | Cada cliente entra a una sala personal. Los administradores entran además a una sala propia. Los eventos se dirigen a salas y nunca se difunden a todos los clientes. |
| **Eventos** | Creación y confirmación de tickets, cambios de estatus, inicio de atención, calificaciones, cancelaciones, alertas de SLA, tickets sin atender, solicitudes, y stock crítico. |
| **Interfaz** | Una campana conserva los eventos recibidos y permite calificar un ticket resuelto desde la notificación. |
| **Correo** | Se reserva al código de recuperación de contraseña. El resto de los avisos no se envía por correo. |

<details>
<summary><strong>Consistencia del historial</strong></summary>

<br>

Los cambios de un ticket se guardan además en su historial, por campo y con su actor. El registro no depende de que el usuario estuviera conectado cuando ocurrió el cambio: la notificación informa, pero la fuente de verdad es el historial.

</details>

### Inventario, insumos y kárdex

| Elemento | Funcionamiento |
|---|---|
| **Catálogo** | Insumos con fotografía opcional. Un insumo con movimientos o solicitudes pendientes se inhabilita; no se elimina. |
| **Existencias** | El stock de cada insumo es igual a la suma de sus movimientos. Cada cambio escribe su movimiento en la misma transacción, con bloqueo de fila sobre el insumo. |
| **Solicitudes por partida** | El empleado arma su pedido sin consultar existencias. El administrador aprueba cada partida, puede ajustar la cantidad y define la ruta del material. Soporte técnico puede registrar observaciones y la ruta, pero no aprobar partidas. |
| **Rutas** | Origen y destino entre sucursales, visibles para administración y soporte técnico. |
| **Movimientos** | Entradas, salidas y ajustes. Cada movimiento registra el saldo anterior, el saldo nuevo, el origen, el destino, el responsable y la fecha. |
| **Stock crítico** | Un trabajo horario avisa a los administradores de los insumos por debajo del umbral. |

<details>
<summary><strong>Reglas de consistencia del kárdex</strong></summary>

<br>

- **Concurrencia.** Dos aprobaciones simultáneas sobre el mismo insumo se serializan. La segunda ve el stock ya descontado y no puede comprometer unidades inexistentes.
- **Entradas corregibles.** Una entrada puede corregirse y la diferencia se recalcula en los saldos posteriores. La corrección se rechaza si el inventario quedaría negativo en algún punto.
- **Salidas inmutables en cantidad.** Una salida no cambia de cantidad. Puede anularse con motivo, y la anulación conserva el registro. Solo el administrador puede corregir su fecha.
- **Salidas internas.** Son entregas sin solicitud previa, con solicitante, responsable, ruta y justificación.

</details>

### Tickets, SLA y manuales técnicos

| Elemento | Funcionamiento |
|---|---|
| **Folios** | Cada ticket recibe un folio con formato anual y mensual, generado con bloqueo transaccional para impedir duplicados. |
| **Evidencias** | Archivos adjuntos validados por su firma binaria. Los nombres en disco los genera el servidor. |
| **Control de tiempos** | Alerta a los 24 h sin técnico asignado y alerta preventiva cerca de las 48 h. Las alertas no cierran el ticket. |
| **Historial** | Registro por campo de cada cambio, con actor y fecha. |
| **Manuales** | Repositorio de documentos PDF organizados por categoría, con búsqueda por texto. La gestión está reservada al administrador. |

---

## Diseño responsivo y experiencia de usuario

| Aspecto | Criterio aplicado |
|---|---|
| **Enfoque** | Base fluida con ajustes por ancho de pantalla. La hoja de estilos combina reglas generales con adaptaciones para pantallas angostas. No todas las vistas siguen un enfoque estrictamente *mobile-first*. |
| **Cuadrículas** | CSS Grid con columnas de ancho mínimo flexible, para que el número de columnas se ajuste al espacio disponible sin huecos. Flexbox para barras, listas y alineaciones. |
| **Tablas y vistas densas** | Las tablas se contienen en áreas con desplazamiento horizontal controlado. La columna extensa no rompe el diseño de la página. |
| **Jerarquía tipográfica** | Escala de siete niveles semánticos. Títulos, cifras y acciones destacan por tamaño y peso; los metadatos usan niveles menores. Las hojas de impresión quedan fuera de la escala. |
| **Accesibilidad táctil** | En pantallas de hasta 767 px, los botones de acción tienen un área mínima de 44 × 44 px (criterio WCAG 2.5.5). |
| **Tema claro y oscuro** | Ambos temas usan tokens de color compartidos, de modo que el contraste se define en un solo lugar. La preferencia se conserva entre sesiones. |

**Aporte a la usabilidad operativa.** Las tablas contenidas y la jerarquía tipográfica permiten leer los datos críticos en pantallas pequeñas sin perder el contexto de cada fila.
---

## Seguridad y auditoría informática

Las capas defensivas son independientes: ninguna depende de que otra funcione. Se describen aquí a nivel conceptual.

| Capa | Propósito | Funcionamiento |
|---|---|---|
| **Identidad y sesiones** | Verificar quién accede | Contraseñas con hash adaptativo que nunca se devuelven en las respuestas. Tokens de sesión con vigencia limitada y revocación inmediata mediante una versión de sesión almacenada en la base de datos. |
| **Identidad federada** | Usar la cuenta corporativa | Inicio con OAuth 2.0 y OpenID Connect. El flujo solo vincula empleados ya registrados y activos; no crea cuentas nuevas. |
| **Control de acceso** | Limitar cada acción | Roles de administrador, técnico de soporte y usuario. Cada ruta protegida verifica autenticación, rol y titularidad del recurso. Si la verificación falla por un error interno, el acceso se deniega. |
| **Protección de mutaciones** | Impedir peticiones forjadas | Las operaciones de escritura exigen una cabecera de petición que no puede enviarse desde un formulario de otro sitio. Solo los orígenes configurados pueden operar con credenciales. |
| **Limitación de tasa** | Contener abuso y fuerza bruta | Límites de frecuencia en autenticación, recuperación de contraseña, creación de tickets y solicitudes. |
| **Validación de entradas** | Aceptar solo datos esperados | Esquemas de validación para cuerpo, parámetros y consultas. Todas las consultas a la base son parametrizadas. El contenido enriquecido se sanitiza antes de mostrarse. |
| **Archivos** | Admitir solo tipos permitidos | El tipo real se verifica por firma binaria, no por extensión, y los archivos que no coinciden se eliminan. Las rutas se validan contra el directorio permitido. |
| **Integridad transaccional** | Mantener consistencia | Las operaciones que afectan varios registros se ejecutan en transacciones con bloqueo y se revierten por completo ante un fallo. Llaves foráneas y restricciones de dominio en la base de datos. |
| **Trazabilidad y auditoría** | Reconstruir hechos | Bitácora de inicios y cierres de sesión, historial de cambios por ticket con su actor y movimientos de inventario con saldo anterior y nuevo. La bitácora de telemetría es visible solo para administradores. |

<details>
<summary><strong>Principios de operación en producción</strong></summary>

<br>

- Los errores internos no revelan detalles técnicos al cliente.
- La configuración de seguridad se verifica al arrancar, y el servidor no inicia con una configuración insegura.

</details>

---

## Estructura del repositorio

<details open>
<summary><strong>Árbol de carpetas principales</strong></summary>

<br>

```text
PrecisionTrucks_HelpDesk/
├── client/     Capa de presentación. Aplicación de página única en React 18 con Vite 6
│               y Tailwind CSS 4. Vistas por rol, componentes por dominio, temas,
│               canal de tiempo real y servicios HTTP.
├── server/     Capa de aplicación. API REST en Express 5 organizada en rutas, controladores,
│               servicios y modelo, middlewares de seguridad, trabajos programados,
│               canal de tiempo real y pruebas.
├── database/   Esquema de referencia, datos iniciales y migraciones versionadas.
└── docs/       Documentación técnica: arquitectura, contrato de API, modelo de datos,
                operación, seguridad y diseño de interfaz.
```

</details>

---

## Arquitectura del sistema

El sistema sigue una arquitectura **cliente-servidor desacoplada**. El cliente es una aplicación de página única que consume una API REST en JSON y un canal de tiempo real. El servidor aplica el patrón **Modelo-Vista-Controlador** en su capa de negocio: las rutas declaran los endpoints y encadenan las guardas, los controladores orquestan cada operación y ejecutan las transacciones, y los servicios concentran el acceso a datos. La persistencia es relacional (MySQL 8). Las tareas programadas ejecutan control de SLA, limpieza de sesiones huérfanas y alertas de stock, sin ejecuciones solapadas.

```mermaid
flowchart LR
    subgraph Cliente["Cliente · Vista"]
        SPA["React 18 · Vite 6<br/>Tailwind CSS 4"]
    end

    subgraph Servidor["Servidor · Node.js 22 · Express 5"]
        MW["Middlewares<br/>seguridad · roles · validación"]
        RT["Rutas y guardas"]
        CT["Controladores<br/>orquestación y transacciones"]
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

---

## Índice de documentación técnica

| Documento | Contenido |
|---|---|
| [Arquitectura y requisitos](docs/ARQUITECTURA_Y_REQUISITOS.md) | Problema operativo, alcance, roles y matriz de accesos, requisitos funcionales y no funcionales, tiempo real y tareas programadas. |
| [Contrato de API](docs/CONTRATO_API.md) | Convenciones de respuesta, autenticación y niveles de acceso, catálogo de endpoints por dominio y limitación de frecuencia. |
| [Modelo y base de datos](docs/MODELO_Y_BASE_DE_DATOS.md) | Motor y estandarización, análisis de normalización, integridad referencial, diccionario de datos, diagrama entidad-relación y hallazgos. |
| [Servidor y operación](docs/SERVIDOR_Y_OPERACION.md) | Arquitectura de ejecución, configuración, rendimiento, respaldos, pruebas, migraciones y monitoreo. |
| [Seguridad y auditoría](docs/SEGURIDAD_Y_AUDITORIA.md) | Defensa en profundidad, identidad y control de acceso, protección de la API, evidencia de trazabilidad, riesgos aceptados y hallazgos. |
| [Diseño UX/UI](docs/DISENO_UX_UI.md) | Identidad visual y sistema de color, temas, navegación por rol, patrones de interfaz, responsividad, accesibilidad y validación de calidad. |

---

<div align="center">
  <sub>PRECISION TRUCK PARTS, PARTS AND ACCESSORIES, S.A. DE C.V.</sub>
</div>
