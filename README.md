<div align="center">

<img src="client/public/assets/img/PTP%20by%20Refividrio.png" alt="PTP by Refividrio" width="260">

# Precision HelpDesk

**Sistema web de mesa de ayuda y gestión de inventario de TI: tickets de soporte con SLA, solicitudes de insumos, manuales técnicos y métricas en tiempo real realizado con React, Node.js y MySQL.**

<br>

<img alt="Tecnologías" src="https://skillicons.dev/icons?i=js,ts,html,css,react,vite,tailwind,nodejs,express,mysql,git,github,powershell,linux,windows" height="48">

<br>

<img alt="Socket.IO" src="https://img.shields.io/badge/Socket.IO-4-010101?style=for-the-badge&logo=socketdotio&logoColor=white">
<img alt="JWT" src="https://img.shields.io/badge/JWT-firmado-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white">
<img alt="Zod" src="https://img.shields.io/badge/Zod-4-3E67B1?style=for-the-badge">
<img alt="Zoho" src="https://img.shields.io/badge/Zoho-OpenID_Connect-E42527?style=for-the-badge">

</div>

---

## Resumen ejecutivo

Las áreas de TI atienden incidencias y surten insumos con herramientas dispersas, lo que dificulta medir tiempos de atención, conocer el stock disponible y reconstruir quién hizo qué. Precision HelpDesk unifica ese trabajo en una aplicación web que atiende tickets de soporte con folio único y acuerdo de nivel de servicio, con alertas de SLA cada 30 minutos y aviso de los tickets sin atender a las 24 horas; los tickets no se cierran de forma automática. Los empleados solicitan insumos por partida y la administración aprueba o rechaza cada una, con ruta de traslado entre sucursales cuando aplica. El inventario se controla con un kárdex en el que cada entrada, salida o ajuste registra el saldo anterior y el nuevo, y no permite existencias negativas. Los cambios de estatus se difunden en tiempo real a los usuarios involucrados, sin recargar la pantalla. Los manuales técnicos en PDF se consultan por categoría y por texto desde cualquier dispositivo. El acceso se autentica con sesiones firmadas con JWT y puede federarse con Zoho mediante OpenID Connect para personas ya registradas y activas; las bitácoras registran accesos, cambios de tickets y movimientos de inventario. El sistema tiene dos roles, Administrador y Usuario; Soporte Técnico es un departamento con capacidades adicionales, no un rol distinto.

---

## Operación y flujos clave

El modelo operativo se apoya en cuatro reglas: cada ticket recibe un **folio único**, cada solicitud se resuelve **por partida**, cada movimiento de inventario queda **registrado con sus saldos** y cada cambio de estatus se **difunde en tiempo real** a quien debe enterarse.

<details open>
<summary><strong>Flujo 1 · Ticket: de la incidencia a la calificación</strong></summary>

<br>

El reporte se registra con categoría, prioridad y evidencias. El control de tiempos avisa, pero no cierra: ninguna alerta cambia el estatus del ticket.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 28, "rankSpacing": 30}}}%%
flowchart TD
    A["Reporte<br/>categoría y prioridad"]:::accion --> B["Asignación a técnico"]:::accion
    B --> C{"Control de tiempos"}:::decision
    C -- "Sin técnico 24 h" --> D["Aviso a administración"]:::alerta
    C -- "Cerca de 48 h" --> E["Alerta preventiva"]:::alerta
    C -- "En plazo" --> F["Atención y diagnóstico"]:::accion
    D --> F
    E --> F
    F --> G["Resolución y cierre manual"]:::accion
    G --> H["Notificación y calificación"]:::exito

    classDef accion fill:#DBEAFE,stroke:#1D4ED8,color:#0F172A
    classDef decision fill:#FEF3C7,stroke:#B45309,color:#0F172A
    classDef alerta fill:#FEE2E2,stroke:#B91C1C,color:#0F172A
    classDef exito fill:#DCFCE7,stroke:#15803D,color:#0F172A
```

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ciclo-ticket-dark.svg">
  <img alt="Estatus de un ticket: en proceso, resuelto, no resuelto o cancelado; después, calificación" src="docs/assets/ciclo-ticket-light.svg" width="62%">
</picture>

</div>

<sub>Los estatus del ticket son En proceso, Resuelto, No Resuelto y Cancelado. El sistema no cierra tickets de forma automática al vencer el plazo; esa regla fue retirada y hoy solo se emiten alertas.</sub>

</details>

<details>
<summary><strong>Flujo 2 · Solicitud de insumos por partida</strong></summary>

<br>

El empleado arma su pedido sin consultar existencias. La administración aprueba o no aprueba cada partida y puede ajustar la cantidad. La validación de stock ocurre al aprobar, en la misma transacción que el descuento y su movimiento en kárdex.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 28, "rankSpacing": 30}}}%%
flowchart TD
    A["Solicitud<br/>sin consulta previa de existencias"]:::accion --> B["Revisión por partida"]:::accion
    B --> C{"Resolución"}:::decision
    C -- "No aprobada o rechazada" --> D["Estatus actualizado"]:::alerta
    C -- "Aprobada" --> E["Validación de stock<br/>y ruta entre sucursales"]:::accion
    E --> F["Movimiento en kárdex<br/>y descuento"]:::exito
    F --> G["Aviso al solicitante"]:::evento
    D --> G

    classDef accion fill:#DBEAFE,stroke:#1D4ED8,color:#0F172A
    classDef decision fill:#FEF3C7,stroke:#B45309,color:#0F172A
    classDef alerta fill:#FEE2E2,stroke:#B91C1C,color:#0F172A
    classDef evento fill:#E0F2FE,stroke:#0369A1,color:#0F172A
    classDef exito fill:#DCFCE7,stroke:#15803D,color:#0F172A
```

</details>

<details>
<summary><strong>Flujo 3 · Movimientos de inventario</strong></summary>

<br>

Cada entrada, salida o ajuste se escribe en la misma transacción que el cambio de existencias. Una salida interna no requiere solicitud previa: lleva solicitante, responsable, ruta y justificación. Una salida puede anularse con motivo, y la anulación conserva el registro original.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 28, "rankSpacing": 30}}}%%
flowchart TD
    A["Movimiento<br/>entrada, salida o ajuste"]:::accion --> B{"Tipo"}:::decision
    B -- "Entrada" --> C["Suma existencias"]:::accion
    B -- "Salida" --> D["Valida stock disponible"]:::accion
    B -- "Ajuste" --> E["Registra la diferencia"]:::accion
    D --> F["Descuento con bloqueo de fila"]:::exito
    C --> G["Kárdex con saldo anterior y nuevo"]:::exito
    E --> G
    F --> G
    G --> H["Alerta de stock crítico<br/>si cae bajo el umbral"]:::alerta

    classDef accion fill:#DBEAFE,stroke:#1D4ED8,color:#0F172A
    classDef decision fill:#FEF3C7,stroke:#B45309,color:#0F172A
    classDef alerta fill:#FEE2E2,stroke:#B91C1C,color:#0F172A
    classDef exito fill:#DCFCE7,stroke:#15803D,color:#0F172A
```

</details>

<details>
<summary><strong>Flujo 4 · Control desde administración y soporte técnico</strong></summary>

<br>

La administración y el soporte técnico trabajan desde colas filtradas por estatus, prioridad y categoría. Soporte técnico registra observaciones y ruta; la administración aprueba las partidas. Las alertas en tiempo real llegan a quien debe atenderlas.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 28, "rankSpacing": 30}}}%%
flowchart TD
    A["Panel de administración<br/>y soporte técnico"]:::accion --> B["Cola de tickets"]:::accion
    A --> C["Solicitudes de insumos"]:::accion
    A --> D["Indicadores"]:::accion
    A --> M["Monitor<br/>solo administración"]:::decision
    B --> E["Atención y resolución"]:::exito
    C --> F["Aprobación de partidas<br/>y ruta de soporte"]:::accion
    D --> G["Alertas en tiempo real<br/>SLA, sin atender, stock crítico"]:::alerta
    G --> E

    classDef accion fill:#DBEAFE,stroke:#1D4ED8,color:#0F172A
    classDef decision fill:#FEF3C7,stroke:#B45309,color:#0F172A
    classDef alerta fill:#FEE2E2,stroke:#B91C1C,color:#0F172A
    classDef exito fill:#DCFCE7,stroke:#15803D,color:#0F172A
```

</details>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/separador.svg">
  <img alt="" src="docs/assets/separador.svg" width="100%">
</picture>

---

## Módulos funcionales

Todos los módulos comparten la misma sesión, el mismo control de roles y el mismo canal de tiempo real.

### Tickets y SLA

Los folios tienen formato anual y mensual, y se generan con bloqueo transaccional para impedir duplicados. Las evidencias se validan por su firma binaria y los nombres en disco los genera el servidor. El historial registra cada cambio por campo, con actor y fecha; la notificación informa en el momento, pero el historial es la fuente de verdad. Mientras el ticket está abierto, el empleado puede editar su prioridad y su categoría.

### Solicitudes e inventario

Los insumos pueden llevar fotografía. Un insumo con movimientos o solicitudes pendientes se inhabilita; no se elimina. Las solicitudes se aprueban por partida, con posibilidad de ajustar cantidades. Soporte técnico registra observaciones y ruta, pero no aprueba partidas. Las rutas indican origen y destino entre sucursales.

<details>
<summary><strong>Reglas de consistencia del kárdex</strong></summary>

<br>

- **Concurrencia.** Dos aprobaciones simultáneas sobre el mismo insumo se serializan. La segunda ve el stock ya descontado y no puede comprometer unidades inexistentes.
- **Entradas corregibles.** Una entrada puede corregirse y la diferencia se recalcula en los saldos posteriores. La corrección se rechaza si el inventario quedaría negativo en algún punto.
- **Salidas inmutables en cantidad.** Una salida no cambia de cantidad. Puede anularse con motivo, y la anulación conserva el registro. Solo administración puede corregir su fecha.
- **Salidas internas.** Son entregas sin solicitud previa, con solicitante, responsable, ruta y justificación.

</details>

### Manuales y base de conocimiento

Los manuales técnicos son PDF organizados por categoría, con búsqueda por texto. Su gestión es exclusiva de administración. La base de conocimiento publica artículos de texto, con búsqueda dentro de los PDF y votos de los empleados.

### Tiempo real y notificaciones

El canal se abre con Socket.IO. Cada conexión se autentica con la sesión del usuario; si la sesión no es válida, el canal rechaza la conexión. Cada cliente entra a una sala personal y los administradores a una sala propia. Ningún evento se difunde a todos los clientes.

<details>
<summary><strong>Catálogo de eventos (11)</strong></summary>

<br>

- **Administración:** `ticket:nuevo`, `ticket:sla_warning`, `ticket:sin_atender`, `ticket:calificado`, `solicitud:nueva`, `inventario:movimiento` e `insumo:stock_critico`.
- **Usuario:** `ticket:confirmado`, `ticket:en_atencion`, `ticket:actualizado` y `solicitud:actualizada`.

</details>

### Monitor del sistema

Vista exclusiva de administración con el estado de las conexiones, la telemetría real del servidor, los recursos, los insumos y las alertas del día.

### Modelo de datos

El modelo tiene 22 entidades principales. Se muestran por dominio para que cada diagrama sea legible; una misma entidad puede aparecer en más de uno como referencia.

<details>
<summary><strong>Personal, acceso y catálogos</strong></summary>

<br>

```mermaid
erDiagram
    ROL ||--o{ EMPLEADO : asigna
    DEPARTAMENTO ||--o{ EMPLEADO : agrupa
    SUCURSAL ||--o{ EMPLEADO : ubica
    DIRECCION ||--o{ EMPLEADO : registra
    EMPLEADO ||--o{ HISTORIAL_ACCESO : genera
    CATEGORIA ||--o{ CATEGORIA_AMBITO : define
```

</details>

<details>
<summary><strong>Tickets, manuales y conocimiento</strong></summary>

<br>

```mermaid
erDiagram
    EMPLEADO ||--o{ TICKET : levanta
    EMPLEADO ||--o{ TICKET : atiende
    CATEGORIA ||--o{ TICKET : clasifica
    TICKET ||--o{ TICKET_HISTORIAL : audita
    TICKET ||--o{ TICKET_EVIDENCIA : adjunta
    CATEGORIA ||--o{ MANUAL : clasifica
    CATEGORIA ||--o{ ARTICULO_CONOCIMIENTO : clasifica
    ARTICULO_CONOCIMIENTO ||--o{ ARTICULO_VOTO : recibe
    EMPLEADO ||--o{ ARTICULO_VOTO : emite
```

</details>

<details>
<summary><strong>Inventario, solicitudes y salidas</strong></summary>

<br>

```mermaid
erDiagram
    CATEGORIA ||--o{ INSUMO : clasifica
    INSUMO ||--o{ UNIDAD_INSUMO : individualiza
    INSUMO ||--o{ SOLICITUD_INSUMO : se_pide
    INSUMO ||--o{ MOVIMIENTO_INVENTARIO : registra
    SUCURSAL ||--o{ MOVIMIENTO_INVENTARIO : ubica
    SOLICITUD ||--o{ MOVIMIENTO_INVENTARIO : origina
    SALIDA_INTERNA ||--o{ MOVIMIENTO_INVENTARIO : origina
```

</details>

<details>
<summary><strong>Solicitudes y salidas internas</strong></summary>

<br>

```mermaid
erDiagram
    EMPLEADO ||--o{ SOLICITUD : realiza
    SUCURSAL ||--o{ SOLICITUD : origen_destino
    SOLICITUD ||--|{ SOLICITUD_INSUMO : contiene
    EMPLEADO ||--o{ SALIDA_INTERNA : solicita
    SUCURSAL ||--o{ SALIDA_INTERNA : ruta
    SALIDA_INTERNA ||--o{ SALIDA_ANULACION : puede_anularse
    SALIDA_INTERNA ||--o{ SALIDA_CAMBIO : corrige
```

</details>

<sub>Los diagramas muestran las entidades principales y sus cardinalidades. Omiten columnas de credenciales y de control de sesión.</sub>

---

## Integración con Zoho

<div align="center">

<img src="client/public/assets/img/zoho-logo.svg" alt="Zoho" height="44">

</div>

<br>

El servidor se comunica con la API de identidad de Zoho mediante **OpenID Connect**. Con esa integración el sistema cubre tres funciones: inicio de sesión federado, fotografía de perfil y correo. Su uso es opcional y no sustituye el inicio de sesión local.

- **Inicio de sesión federado.** El servidor redirige al proveedor, valida la respuesta y busca al empleado en la base de datos. Solo accede quien ya está registrado y activo; una cuenta de Zoho sin registro no crea empleados.
- **Fotografía de perfil.** Se toma de la identidad solo si la imagen proviene del dominio de Zoho, y se normaliza antes de guardarse.
- **Correo.** El código de recuperación de contraseña se envía por SMTP, compatible con cuentas de Zoho. El correo se reserva a esa función.
- **Monitoreo.** El monitor de administración muestra el estado de la integración.

<details>
<summary><strong>Secuencia del inicio de sesión</strong></summary>

<br>

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant C as Cliente
    participant S as Servidor
    participant Z as Zoho
    participant D as Base de datos
    U->>C: Inicia sesión con Zoho
    C->>S: Solicita inicio federado
    S->>Z: Redirige al proveedor
    Z-->>S: Identidad verificada
    S->>D: Busca empleado activo
    alt Registrado y activo
        D-->>S: Registro encontrado
        S-->>C: Sesión iniciada
    else No registrado o inactivo
        S-->>C: Acceso denegado
    end
```

<sub>El flujo verifica el estado de cada solicitud para impedir su falsificación. Los parámetros técnicos de la integración se omiten deliberadamente.</sub>

</details>

---

## Diseño responsivo y experiencia de usuario

El diseño combina una **base fluida** con **ajustes por ancho de pantalla**. La hoja de estilos no sigue un enfoque estrictamente *mobile-first*: contiene reglas generales y reglas para pantallas angostas, y en algunos componentes predominan las segundas.

| Aspecto | Criterio aplicado en el código |
|---|---|
| **Cuadrículas** | CSS Grid con columnas de ancho mínimo flexible, para que el número de columnas se ajuste sin dejar huecos. |
| **Flexbox** | Barras, listas, encabezados y alineaciones internas de tarjetas. |
| **Tablas** | Contenidas en áreas con desplazamiento horizontal controlado, para que una columna extensa no rompa la página. |
| **Tipografía** | Escala de siete niveles semánticos. Los metadatos usan niveles menores; las hojas de impresión quedan fuera de la escala. |
| **Área táctil** | En pantallas de hasta 767 px, los botones de acción tienen un área mínima de 44 × 44 px (WCAG 2.5.5). |
| **Tema claro y oscuro** | Tokens de color compartidos y preferencia persistente entre sesiones. |

<details>
<summary><strong>Puntos de ruptura declarados en las hojas de estilos</strong></summary>

<br>

Conteo de reglas `@media` por valor de ancho en el código del cliente:

| Ancho | Reglas |
|:---:|:---:|
| 480 px o menos | 3 |
| 639 px y 640 px | 9 |
| 767 px o menos | 8 |
| 768 px o más | 3 |
| 880 px o menos | 1 |
| 900 px o más | 2 |
| 1023 px o menos | 2 |
| 1120 px o menos | 1 |
| 1280 px o más | 2 |

</details>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/separador.svg">
  <img alt="" src="docs/assets/separador.svg" width="100%">
</picture>

---

## Seguridad y auditoría informática

Las capas defensivas son independientes: ninguna depende de que otra funcione. Esta sección describe su propósito y funcionamiento conceptual; no incluye parámetros ni configuraciones.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 28, "rankSpacing": 30}}}%%
flowchart LR
    L1["1 · Perímetro"]:::capa --> L2["2 · Identidad"]:::capa --> L3["3 · Autorización"]:::capa --> L4["4 · Entrada"]:::capa --> L5["5 · Lógica y datos"]:::capa --> L6["6 · Evidencia"]:::capa

    classDef capa fill:#EFF6FF,stroke:#1D4ED8,color:#0F172A
```

| Capa | Propósito | Mecanismo a nivel conceptual |
|---|---|---|
| **Identidad y sesiones** | Verificar quién accede | Contraseñas con hash adaptativo que nunca se devuelven. Sesiones con vigencia limitada y revocación inmediata mediante una versión almacenada en la base de datos. |
| **Identidad federada** | Usar la cuenta corporativa | Inicio con OAuth 2.0 y OpenID Connect. Solo vincula empleados registrados y activos. |
| **Control de acceso** | Limitar cada acción | Verificación de rol y titularidad en cada ruta protegida. Ante un error interno, el acceso se deniega. |
| **Protección de mutaciones** | Impedir peticiones forjadas | Las escrituras exigen una cabecera de petición que no puede enviarse desde un formulario de otro sitio. |
| **Limitación de tasa** | Contener abuso y fuerza bruta | Límites de frecuencia en autenticación, recuperación, tickets y solicitudes. |
| **Validación de entradas** | Aceptar solo datos esperados | Esquemas para cuerpo, parámetros y consultas; consultas parametrizadas; sanitización del contenido enriquecido. |
| **Archivos** | Admitir solo tipos permitidos | Verificación por firma binaria y eliminación de los archivos que no coinciden. Rutas validadas contra el directorio permitido. |
| **Integridad transaccional** | Mantener consistencia | Operaciones con varios registros en transacciones con bloqueo y reversión completa ante fallo. |
| **Trazabilidad** | Reconstruir hechos | Bitácora de inicios y cierres de sesión, historial por ticket con actor y movimientos de inventario con saldos. La telemetría es visible solo para administración. |

<details>
<summary><strong>Principios de operación en producción</strong></summary>

<br>

- Los errores internos no revelan detalles técnicos al cliente.
- La configuración de seguridad se verifica al arrancar, y el servidor no inicia con una configuración insegura.
- Las tareas programadas no se ejecutan de forma solapada.

</details>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/separador.svg">
  <img alt="" src="docs/assets/separador.svg" width="100%">
</picture>

---

## Arquitectura del sistema

El sistema sigue una arquitectura **cliente-servidor desacoplada**. El cliente es una aplicación de página única que consume una API REST en JSON y un canal de tiempo real. El servidor aplica el patrón **Modelo-Vista-Controlador** en su capa de negocio.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 28, "rankSpacing": 30}}}%%
flowchart TB
    SPA["Cliente · React 18 · Vite 6"]:::vista
    subgraph Servidor["Servidor · Node.js 22 · Express 5"]
        MW["Middlewares<br/>seguridad · roles · validación"]:::transversal --> RT["Rutas y guardas"]:::control --> CT["Controladores<br/>orquestación y transacciones"]:::control --> SV["Servicios y modelo<br/>acceso a datos"]:::modelo
        CT --> IO["Tiempo real<br/>Socket.IO"]:::transversal
        WK["Tareas programadas"]:::transversal --> SV
    end
    DB[("MySQL 8")]:::datos
    SPA -- "HTTPS · JSON" --> MW
    SPA <-- "WebSocket autenticado" --> IO
    SV --> DB

    classDef vista fill:#DBEAFE,stroke:#1D4ED8,color:#0F172A
    classDef control fill:#FEF3C7,stroke:#B45309,color:#0F172A
    classDef modelo fill:#DCFCE7,stroke:#15803D,color:#0F172A
    classDef transversal fill:#EDE9FE,stroke:#6D28D9,color:#0F172A
    classDef datos fill:#E0F2FE,stroke:#0369A1,color:#0F172A
```

### Cómo se aplicó MVC

| Capa | Rol en el patrón | Responsabilidad concreta |
|---|---|---|
| **Vista** (cliente) | Presentación | Pantallas por rol, componentes por dominio y formularios. No toma decisiones de autorización ni reglas de negocio. |
| **Rutas** (servidor) | Entrada | Declaran los endpoints y encadenan las guardas de sesión, rol y validación. No contienen lógica de negocio. |
| **Controladores** (servidor) | Control | Orquestan cada operación, ejecutan las transacciones y emiten los eventos de tiempo real. |
| **Servicios y modelo** (servidor) | Modelo | Concentran el acceso a datos con consultas parametrizadas, cálculos del kárdex y reglas de consistencia. |
| **Middlewares** | Transversal | Cabeceras, protección de mutaciones, límites de tasa, validación por esquema y verificación de archivos. |
| **Trabajos programados** | Transversal | Control de SLA, limpieza de sesiones huérfanas, alertas de stock y de tickets sin atender. |

<details>
<summary><strong>Diagrama de capas</strong></summary>

<br>

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 28, "rankSpacing": 30}}}%%
flowchart TB
    P["Presentación<br/>páginas por rol · componentes por dominio · contextos y servicios HTTP"]:::vista
    Ap["Aplicación<br/>middlewares transversales · rutas · controladores"]:::control
    D["Dominio y datos<br/>servicios · consultas parametrizadas · MySQL 8"]:::modelo
    P --> Ap --> D

    classDef vista fill:#DBEAFE,stroke:#1D4ED8,color:#0F172A
    classDef control fill:#FEF3C7,stroke:#B45309,color:#0F172A
    classDef modelo fill:#DCFCE7,stroke:#15803D,color:#0F172A
```

</details>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/separador.svg">
  <img alt="" src="docs/assets/separador.svg" width="100%">
</picture>

---

## Estructura del repositorio

<details open>
<summary><strong>Vista compacta de las carpetas principales</strong></summary>

<br>

| Carpeta | Responsabilidad |
|---|---|
| `client/` | Capa de presentación en React 18, con Vite 6 y Tailwind CSS 4 |
| `server/` | Capa de aplicación en Express 5: rutas, controladores, servicios y tiempo real |
| `database/` | Esquema de referencia, datos iniciales y migraciones versionadas |
| `docs/` | Documentación técnica y recursos gráficos |

</details>

<details>
<summary><strong>Árbol detallado</strong></summary>

<br>

```text
PrecisionTrucks_HelpDesk/
├── client/                              Capa de presentación (vista)
│   ├── public/assets/img/               Logotipos e imágenes estáticas
│   └── src/
│       ├── pages/                       29 páginas
│       │   ├── Admin/                   Vistas de administración
│       │   ├── Usuario/                 Vistas del usuario final
│       │   └── print/                   Hojas de impresión
│       ├── components/                  68 componentes JSX y TSX
│       │   ├── Inventario/              Kárdex, existencias y movimientos
│       │   ├── Insumos/                 Solicitudes por partida
│       │   ├── Ticket/                  Detalle, historial y calificación
│       │   ├── Monitor/                 Monitor del sistema
│       │   ├── Conocimiento/            Base de conocimiento y visor PDF
│       │   ├── Login/                   Acceso y recuperación
│       │   ├── Personal/                Gestión de empleados
│       │   ├── Reporte/                 Reportes y vistas previas
│       │   └── print/                   Plantillas de impresión
│       ├── context/                     Tema claro y oscuro, avisos
│       ├── hooks/                       Canal de tiempo real, refresco y notificaciones
│       ├── services/                    Cliente HTTP con manejo uniforme de sesión
│       ├── utils/                       Escala tipográfica, tokens, fechas y sanitización
│       └── assets/                      Hojas de estilos del sistema de diseño
├── server/                              Capa de aplicación (controlador y modelo)
│   ├── server.js                        Composición: seguridad, rutas, canal y tareas
│   ├── routes/                          7 módulos de rutas y guardas de acceso
│   ├── controllers/                     12 controladores de orquestación
│   ├── services/                        15 servicios de acceso a datos y de dominio
│   ├── middlewares/                     8 middlewares: sesión, roles, validación, archivos
│   ├── workers/                         Tareas programadas y estado de alertas
│   ├── config/                          Conexión, correo, caché y canal de tiempo real
│   ├── utils/                           Sesión, imágenes, texto de PDF, registro y utilidades
│   ├── scripts/                         Herramientas de operación y pruebas de carga
│   └── tests/                           Pruebas de integración y de reglas de negocio
├── database/                            Persistencia
│   ├── esquema-normalizado.sql          Esquema de referencia normalizado
│   ├── datos-iniciales.sql              Catálogos base, incluido el de roles
│   └── migraciones/                     15 migraciones versionadas
├── docs/                                Documentación técnica
│   ├── assets/                          Recursos gráficos animados con variante clara y oscura
│   └── (seis documentos técnicos)       Ver índice de documentación
└── .github/workflows/                   Integración continua: análisis estático, pruebas y compilación
```

</details>

---

## Recorrido del proyecto

Las fechas provienen del historial de commits del repositorio. Cada hito es el commit que introduce o consolida la capacidad indicada.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 28, "rankSpacing": 26, "wrappingWidth": 420}}}%%
flowchart TD
    H1["29 abr · Incidencias y modo oscuro"]:::fund --> H2["30 abr · Manuales técnicos"]:::fund
    H2 --> H3["18 may · CSRF y control de archivos"]:::seg
    H3 --> H4["8 jul · Visor PDF, impresión y caché"]:::cons
    H4 --> H5["22 jul · Documentación técnica"]:::cons
    H5 --> H6["7 oct · Inicio de sesión con Zoho"]:::ident
    H6 --> H7["18 nov · Integridad de BD e indicadores"]:::inv
    H7 --> H8["23 nov · Conocimiento con búsqueda en PDF"]:::inv
    H8 --> H9["4 dic · Monitor en vivo"]:::op
    H9 --> H10["5 dic · Documentación técnica completa"]:::op

    classDef fund fill:#DBEAFE,stroke:#1D4ED8,color:#0F172A
    classDef seg fill:#EDE9FE,stroke:#6D28D9,color:#0F172A
    classDef cons fill:#FEF3C7,stroke:#B45309,color:#0F172A
    classDef ident fill:#E0F2FE,stroke:#0369A1,color:#0F172A
    classDef inv fill:#DCFCE7,stroke:#15803D,color:#0F172A
    classDef op fill:#FEE2E2,stroke:#B91C1C,color:#0F172A
```

<sub>Cifras del historial: **230 commits** en la rama principal, entre el 29 de abril y el 5 de diciembre de 2026.</sub>

---

## Métricas del código

<div align="center">

<img alt="Líneas de código" src="https://img.shields.io/badge/l%C3%ADneas_de_c%C3%B3digo-51%20875-0E7490?style=flat-square">
<img alt="Rutas de API" src="https://img.shields.io/badge/rutas_de_API-96-1D4ED8?style=flat-square">
<img alt="Componentes" src="https://img.shields.io/badge/componentes_JSX%2FTSX-68-7C3AED?style=flat-square">
<img alt="Páginas" src="https://img.shields.io/badge/p%C3%A1ginas-29-B45309?style=flat-square">
<img alt="Tablas" src="https://img.shields.io/badge/tablas-22-15803D?style=flat-square">
<img alt="Migraciones" src="https://img.shields.io/badge/migraciones-15-334155?style=flat-square">
<img alt="Pruebas de cliente" src="https://img.shields.io/badge/pruebas_de_cliente-44-166534?style=flat-square">

</div>

<br>

<details>
<summary><strong>Desglose de líneas por lenguaje</strong></summary>

<br>

| Lenguaje | Líneas | Participación |
|---|---:|---:|
| JSX | 24 226 | 46.7 % |
| JavaScript | 19 068 | 36.8 % |
| CSS | 3 284 | 6.3 % |
| TSX | 3 081 | 5.9 % |
| SQL | 1 576 | 3.0 % |
| PowerShell | 458 | 0.9 % |
| Shell | 120 | 0.2 % |
| TypeScript | 62 | 0.1 % |

<sub>Archivos versionados. Se excluyen la documentación en Markdown y los archivos de bloqueo de dependencias. Las líneas de prueba y de scripts se incluyen en sus lenguajes correspondientes.</sub>

</details>

<details>
<summary><strong>Rutas de API por dominio</strong></summary>

<br>

| Dominio | Rutas | Participación |
|---|---:|---:|
| Solicitudes | 38 | 39.6 % |
| Tickets | 20 | 20.8 % |
| Autenticación | 20 | 20.8 % |
| Conocimiento | 9 | 9.4 % |
| Manuales | 7 | 7.3 % |
| Monitor | 1 | 1.0 % |
| Categorías | 1 | 1.0 % |

<sub>Conteo de declaraciones de verbos HTTP en los módulos de rutas. Se excluyen cuatro rutas de nivel de aplicación.</sub>

</details>

---

## Índice de documentación técnica

| Documento | Contenido |
|---|---|
| [Arquitectura y requisitos](docs/ARQUITECTURA_Y_REQUISITOS.md) | Problema operativo, alcance, roles y matriz de accesos, requisitos funcionales y no funcionales, tiempo real y tareas programadas. |
| [Contrato de API](docs/CONTRATO_API.md) | Convenciones de respuesta, autenticación y niveles de acceso, catálogo de endpoints por dominio y limitación de frecuencia. |
| [Modelo y base de datos](docs/MODELO_Y_BASE_DE_DATOS.md) | Motor y estandarización, normalización, integridad referencial, diccionario de datos, diagrama entidad-relación y hallazgos. |
| [Servidor y operación](docs/SERVIDOR_Y_OPERACION.md) | Arquitectura de ejecución, configuración, rendimiento, respaldos, pruebas, migraciones y monitoreo. |
| [Seguridad y auditoría](docs/SEGURIDAD_Y_AUDITORIA.md) | Defensa en profundidad, identidad y control de acceso, protección de la API, evidencia de trazabilidad, riesgos aceptados y hallazgos. |
| [Diseño UX/UI](docs/DISENO_UX_UI.md) | Identidad visual y sistema de color, temas, navegación por rol, patrones de interfaz, responsividad, accesibilidad y validación de calidad. |

---

## Contacto

<div align="center">

<br>

[<img alt="Correo" src="https://img.shields.io/badge/Correo-0D1117?style=for-the-badge&logo=gmail&logoColor=white&labelColor=0D1117">](#pendiente-correo)
[<img alt="GitHub" src="https://img.shields.io/badge/GitHub-0D1117?style=for-the-badge&logo=github&logoColor=white&labelColor=0D1117">](#pendiente-github)
[<img alt="LinkedIn" src="https://img.shields.io/badge/LinkedIn-0D1117?style=for-the-badge&logo=linkedin&logoColor=white&labelColor=0D1117">](#pendiente-linkedin)

<br>

</div>

---

<div align="center">

**Precision HelpDesk** · Versión 1.0.0

<sub>PRECISION TRUCK PARTS, PARTS AND ACCESSORIES, S.A. DE C.V.</sub>

</div>
