<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg">
  <img alt="Precision HelpDesk: mesa de ayuda y gestión de inventario de TI" src="docs/assets/banner-light.svg" width="100%">
</picture>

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

<br><br>

<img alt="96 rutas de API" src="https://img.shields.io/badge/rutas_de_API-96-1D4ED8?style=flat-square">
<img alt="11 eventos de tiempo real" src="https://img.shields.io/badge/eventos_en_tiempo_real-11-0E7490?style=flat-square">
<img alt="23 tablas" src="https://img.shields.io/badge/tablas-23-15803D?style=flat-square">
<img alt="68 componentes" src="https://img.shields.io/badge/componentes_JSX%2FTSX-68-7C3AED?style=flat-square">
<img alt="29 páginas" src="https://img.shields.io/badge/p%C3%A1ginas-29-B45309?style=flat-square">
<img alt="44 pruebas de cliente" src="https://img.shields.io/badge/pruebas_de_cliente-44-166534?style=flat-square">
<img alt="228 commits" src="https://img.shields.io/badge/commits-228-334155?style=flat-square">

<br><br>

<sub>Software propietario de uso institucional. Esta documentación se publica con fines de ingeniería de software, auditoría informática y evaluación académica. No se autoriza su redistribución ni su uso comercial sin autorización expresa de la titular.</sub>

</div>

---

## Índice

| Sección | Contenido |
|---|---|
| [Resumen ejecutivo](#resumen-ejecutivo) | Problema, usuarios y capacidades |
| [Operación y flujos](#operación-y-flujos-clave) | Modelo operativo y tres flujos con diagrama |
| [Módulos funcionales](#módulos-funcionales) | Tiempo real, inventario, tickets y manuales |
| [Integración con Zoho](#integración-con-zoho) | Identidad federada, fotografía y correo |
| [Diseño responsivo](#diseño-responsivo-y-experiencia-de-usuario) | Cuadrículas, tablas, tipografía y temas |
| [Seguridad y auditoría](#seguridad-y-auditoría-informática) | Capas defensivas y trazabilidad |
| [Arquitectura](#arquitectura-del-sistema) | Cliente-servidor y MVC aplicado |
| [Estructura del repositorio](#estructura-del-repositorio) | Carpetas, módulos y responsabilidades |
| [Recorrido del proyecto](#recorrido-del-proyecto) | Hitos verificados en el historial |
| [Métricas del código](#métricas-del-código) | Líneas por lenguaje y rutas por dominio |
| [Documentación técnica](#índice-de-documentación-técnica) | Índice de los documentos de docs |
| [Contacto](#contacto) | Canales de contacto |

---

## Resumen ejecutivo

Las áreas de TI atienden incidencias y surten insumos con herramientas dispersas, lo que dificulta medir tiempos de atención, conocer el stock disponible y reconstruir quién hizo qué. Precision HelpDesk unifica ese trabajo en una sola aplicación con tres propósitos: **atender tickets dentro de un acuerdo de nivel de servicio**, **controlar existencias con kárdex auditable** y **consultar manuales técnicos** desde cualquier dispositivo.

| Capacidad | Usuario que la usa | Resultado |
|---|---|---|
| Tickets con folio y SLA | Empleado, técnico y administración | Seguimiento del tiempo de atención y alertas oportunas |
| Solicitudes por partida | Empleado y administración | Aprobación individual con ruta de traslado entre sucursales |
| Kárdex de inventario | Administración | Saldo anterior y nuevo en cada movimiento |
| Tiempo real | Todos los roles | Cambios de estatus visibles sin recargar |
| Manuales PDF | Todos los roles | Consulta por categoría y búsqueda por texto |
| Trazabilidad | Auditoría | Bitácoras de accesos, cambios de tickets y movimientos |

> [!NOTE]
> Los roles del sistema son dos: **Administrador** y **Usuario**. Soporte Técnico es un departamento con capacidades adicionales; no es un rol distinto.

---

## Operación y flujos clave

El modelo operativo se apoya en cuatro reglas: cada ticket recibe un **folio único**, cada solicitud se resuelve **por partida**, cada cambio de inventario deja un **movimiento auditable** y cada cambio de estatus se **difunde en tiempo real** a los usuarios involucrados.

<details open>
<summary><strong>Flujo 1 · Creación, atención, resolución y cierre de un ticket</strong></summary>

<br>

El reporte se registra con categoría, prioridad y evidencias. El control de tiempos vigila dos umbrales: un aviso cuando el ticket no tiene técnico asignado tras 24 horas y una alerta preventiva cerca de las 48 horas. Las alertas no cierran el ticket.

```mermaid
flowchart TD
    A["Reporte del usuario<br/>categoría, prioridad y evidencias"]:::accion --> B["Asignación a técnico"]:::accion
    B --> C{"Control de tiempos"}:::decision
    C -- "Sin técnico tras 24 h" --> D["Alerta a administración"]:::alerta
    C -- "Cerca de 48 h" --> E["Alerta preventiva"]:::alerta
    C -- "Dentro de plazo" --> F
    D --> F["Atención y diagnóstico<br/>con historial de cambios"]:::accion
    E --> F
    F --> G["Resolución documentada<br/>y cierre manual"]:::accion
    G --> H["Notificación en tiempo real"]:::evento
    H --> I["Calificación de la atención"]:::exito

    classDef accion fill:#DBEAFE,stroke:#1D4ED8,color:#0F172A
    classDef decision fill:#FEF3C7,stroke:#B45309,color:#0F172A
    classDef alerta fill:#FEE2E2,stroke:#B91C1C,color:#0F172A
    classDef evento fill:#E0F2FE,stroke:#0369A1,color:#0F172A
    classDef exito fill:#DCFCE7,stroke:#15803D,color:#0F172A
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ciclo-ticket-dark.svg">
  <img alt="Estatus de un ticket: en proceso, resuelto, no resuelto o cancelado; después, calificación" src="docs/assets/ciclo-ticket-light.svg" width="100%">
</picture>

<sub>Los estatus del ticket son En proceso, Resuelto, No Resuelto y Cancelado. El sistema no cierra tickets de forma automática al vencer el plazo; esa regla fue retirada y hoy solo se emiten alertas.</sub>

</details>

<details open>
<summary><strong>Flujo 2 · Solicitud, aprobación por partida y traslado de insumos</strong></summary>

<br>

El empleado arma su pedido sin consultar existencias. La administración aprueba o no aprueba cada partida, puede ajustar la cantidad y define la ruta. La validación de stock ocurre al aprobar, en la misma transacción que el descuento y su movimiento en kárdex.

```mermaid
flowchart TD
    A["Solicitud del usuario<br/>sin consulta previa de existencias"]:::accion --> B["Revisión por partida<br/>administración"]:::accion
    B --> C{"Resolución de la partida"}:::decision
    C -- "No aprobada o solicitud rechazada" --> D["Estatus actualizado"]:::alerta
    C -- "Aprobada" --> E["Validación de stock<br/>en la misma transacción"]:::accion
    E --> F["Ruta de origen y destino<br/>entre sucursales"]:::accion
    F --> G["Movimiento en kárdex<br/>y descuento de existencias"]:::exito
    G --> H["Aviso de estatus al solicitante"]:::evento
    D --> H

    classDef accion fill:#DBEAFE,stroke:#1D4ED8,color:#0F172A
    classDef decision fill:#FEF3C7,stroke:#B45309,color:#0F172A
    classDef alerta fill:#FEE2E2,stroke:#B91C1C,color:#0F172A
    classDef evento fill:#E0F2FE,stroke:#0369A1,color:#0F172A
    classDef exito fill:#DCFCE7,stroke:#15803D,color:#0F172A
```

</details>

<details open>
<summary><strong>Flujo 3 · Control desde administración y soporte técnico</strong></summary>

<br>

La administración y el soporte técnico trabajan desde colas filtradas por estatus, prioridad y categoría. Soporte técnico registra observaciones y ruta; la administración aprueba las partidas. Las alertas en tiempo real llegan a quien debe atenderlas.

```mermaid
flowchart TD
    A["Panel de administración<br/>y soporte técnico"]:::accion --> B["Cola de tickets<br/>filtros por estatus, prioridad y categoría"]:::accion
    A --> C["Solicitudes de insumos"]:::accion
    A --> D["Métricas e indicadores"]:::accion
    A --> M["Monitor del sistema<br/>solo administración"]:::decision
    B --> E["Atención, documentación<br/>y resolución"]:::exito
    C --> F["Aprobación de partidas por administración<br/>observaciones y ruta por soporte técnico"]:::accion
    D --> G["Alertas en tiempo real<br/>SLA, tickets sin atender y stock crítico"]:::alerta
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

### Notificaciones en tiempo real

El canal bidireccional se abre con **Socket.IO**. Cada conexión se autentica con la sesión del usuario; si la sesión no es válida, el canal rechaza la conexión. La segmentación se hace por salas: cada cliente entra a una sala personal y los administradores a una sala propia. Ningún evento se difunde a todos los clientes.

| Elemento | Funcionamiento |
|---|---|
| **Autenticación del canal** | Se valida la sesión antes de aceptar la conexión. |
| **Sala por usuario** | Recibe los cambios de sus propios tickets y solicitudes. |
| **Sala de administración** | Recibe alertas de SLA, tickets sin atender y stock crítico. |
| **Campana en la interfaz** | Conserva los eventos recibidos y permite calificar un ticket resuelto. |
| **Correo** | Se reserva al código de recuperación de contraseña. |

<details>
<summary><strong>Catálogo de eventos (11)</strong></summary>

<br>

| Evento | Ámbito | Uso |
|---|---|---|
| `ticket:nuevo` | Administración | Nuevo ticket registrado |
| `ticket:confirmado` | Usuario | Confirmación de recepción |
| `ticket:en_atencion` | Usuario | Inicio de atención |
| `ticket:actualizado` | Usuario | Cambio de estatus o de campos |
| `ticket:sla_warning` | Administración | Alerta preventiva de SLA |
| `ticket:sin_atender` | Administración | Ticket sin técnico tras 24 h |
| `ticket:calificado` | Administración | Calificación de la atención |
| `solicitud:nueva` | Administración | Nueva solicitud de insumos |
| `solicitud:actualizada` | Usuario | Cambio de estatus de la solicitud |
| `inventario:movimiento` | Administración | Entrada, salida o ajuste |
| `insumo:stock_critico` | Administración | Insumo por debajo del umbral |

</details>

<details>
<summary><strong>Consistencia del historial</strong></summary>

<br>

Los cambios de un ticket se guardan además en su historial, por campo y con su actor. La notificación informa en el momento; el historial es la fuente de verdad y no depende de que el usuario estuviera conectado cuando ocurrió el cambio.

</details>

### Inventario, insumos y kárdex

| Elemento | Funcionamiento |
|---|---|
| **Catálogo** | Insumos con fotografía opcional. Un insumo con movimientos o solicitudes pendientes se inhabilita; no se elimina. |
| **Existencias** | Son igual a la suma de los movimientos. Cada cambio escribe su movimiento en la misma transacción, con bloqueo de fila sobre el insumo. |
| **Solicitudes por partida** | Aprobación individual con posibilidad de ajustar cantidades. Soporte técnico registra observaciones y ruta, pero no aprueba partidas. |
| **Rutas** | Origen y destino entre sucursales, visibles para administración y soporte técnico. |
| **Movimientos** | Entradas, salidas y ajustes con saldo anterior, saldo nuevo, origen, destino, responsable y fecha. |
| **Stock crítico** | Un trabajo horario avisa a administración cuando un insumo está por debajo del umbral. |

<details>
<summary><strong>Reglas de consistencia del kárdex</strong></summary>

<br>

- **Concurrencia.** Dos aprobaciones simultáneas sobre el mismo insumo se serializan. La segunda ve el stock ya descontado y no puede comprometer unidades inexistentes.
- **Entradas corregibles.** Una entrada puede corregirse y la diferencia se recalcula en los saldos posteriores. La corrección se rechaza si el inventario quedaría negativo en algún punto.
- **Salidas inmutables en cantidad.** Una salida no cambia de cantidad. Puede anularse con motivo, y la anulación conserva el registro. Solo administración puede corregir su fecha.
- **Salidas internas.** Son entregas sin solicitud previa, con solicitante, responsable, ruta y justificación.

</details>

### Tickets, SLA y manuales técnicos

| Elemento | Funcionamiento |
|---|---|
| **Folios** | Formato anual y mensual, generado con bloqueo transaccional para impedir duplicados. |
| **Evidencias** | Archivos validados por su firma binaria. Los nombres en disco los genera el servidor. |
| **Control de tiempos** | Aviso a las 24 h sin técnico y alerta preventiva cerca de las 48 h. No cierra el ticket. |
| **Prioridades y categorías** | Filtros de cola y edición por el empleado mientras el ticket está abierto. |
| **Historial** | Registro por campo de cada cambio, con actor y fecha. |
| **Manuales** | PDF organizados por categoría, con búsqueda por texto. La gestión es exclusiva de administración. |

---

## Integración con Zoho

Zoho cumple tres funciones en el sistema, verificadas en el código: **identidad federada**, **fotografía de perfil** y **correo**. Su uso es opcional para el usuario y no sustituye el inicio de sesión local.

| Función | Beneficio operativo |
|---|---|
| **Inicio con cuenta corporativa** | Centraliza la identidad y evita contraseñas adicionales para quien ya tiene cuenta institucional. |
| **Vinculación sin altas automáticas** | Solo accede quien ya está registrado y activo; una cuenta de Zoho sin registro no crea empleados. |
| **Fotografía de perfil** | Se toma del proveedor solo si proviene de su dominio, y se normaliza antes de guardarse. |
| **Correo transaccional** | Envío del código de recuperación mediante un servicio SMTP configurable, compatible con cuentas de Zoho. |
| **Monitoreo** | El monitor de administración muestra el estado de la integración. |

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant C as Cliente
    participant S as Servidor
    participant Z as Zoho
    participant D as Base de datos
    U->>C: Inicia sesión con Zoho
    C->>S: Solicita el inicio federado
    S->>Z: Redirige a la autenticación del proveedor
    Z-->>S: Identidad verificada
    S->>D: Busca un empleado registrado y activo
    alt Existe y está activo
        D-->>S: Registro encontrado
        S-->>C: Sesión iniciada
    else No existe o está inactivo
        S-->>C: Acceso denegado
    end
```

<sub>El flujo verifica el estado de cada solicitud para impedir su falsificación. Los parámetros técnicos de la integración se omiten deliberadamente.</sub>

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
flowchart TB
    subgraph L1["1 · Perímetro"]
        P1["Cabeceras de seguridad<br/>límites de tasa<br/>orígenes configurados"]:::capa
    end
    subgraph L2["2 · Identidad"]
        P2["Sesión firmada con vigencia<br/>revocación por versión de sesión<br/>inicio federado sin altas automáticas"]:::capa
    end
    subgraph L3["3 · Autorización"]
        P3["Rol y titularidad del recurso<br/>denegación ante error"]:::capa
    end
    subgraph L4["4 · Entrada"]
        P4["Validación por esquema<br/>consultas parametrizadas<br/>firma binaria de archivos"]:::capa
    end
    subgraph L5["5 · Lógica y datos"]
        P5["Transacciones con bloqueo<br/>llaves foráneas y restricciones"]:::capa
    end
    subgraph L6["6 · Evidencia"]
        P6["Bitácoras de accesos<br/>historial de tickets<br/>kárdex con saldos"]:::capa
    end
    L1 --> L2 --> L3 --> L4 --> L5 --> L6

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
flowchart LR
    subgraph Cliente["Cliente · Vista"]
        SPA["React 18 · Vite 6<br/>Tailwind CSS 4"]:::vista
    end

    subgraph Servidor["Servidor · Node.js 22 · Express 5"]
        MW["Middlewares<br/>seguridad · roles · validación"]:::transversal
        RT["Rutas y guardas"]:::control
        CT["Controladores<br/>orquestación y transacciones"]:::control
        SV["Servicios y modelo<br/>acceso a datos"]:::modelo
        WK["Tareas programadas"]:::transversal
        IO["Tiempo real<br/>Socket.IO"]:::transversal
        MW --> RT --> CT --> SV
        CT --> IO
        WK --> SV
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
flowchart TB
    subgraph A["Presentación"]
        A1["Páginas por rol"]:::vista
        A2["Componentes por dominio"]:::vista
        A3["Contextos, hooks y servicios HTTP"]:::vista
    end
    subgraph B["Aplicación"]
        B1["Middlewares transversales"]:::transversal
        B2["Rutas"]:::control
        B3["Controladores"]:::control
    end
    subgraph C["Dominio y datos"]
        C1["Servicios"]:::modelo
        C2["Consultas parametrizadas"]:::modelo
        C3[("MySQL 8")]:::datos
    end
    A3 --> B1 --> B2 --> B3 --> C1 --> C2 --> C3

    classDef vista fill:#DBEAFE,stroke:#1D4ED8,color:#0F172A
    classDef control fill:#FEF3C7,stroke:#B45309,color:#0F172A
    classDef modelo fill:#DCFCE7,stroke:#15803D,color:#0F172A
    classDef transversal fill:#EDE9FE,stroke:#6D28D9,color:#0F172A
    classDef datos fill:#E0F2FE,stroke:#0369A1,color:#0F172A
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

Las fechas provienen del historial de commits del repositorio. Cada hito es el primer commit que introduce la capacidad indicada.

```mermaid
timeline
    title Hitos verificados en el historial
    section Fundación
        2026-04-29 : Formulario de incidencias y modo oscuro
        2026-04-30 : Módulo de manuales técnicos
    section Seguridad
        2026-05-18 : Protección CSRF y control de rutas de archivo
    section Consolidación
        2026-07-08 : Visor PDF, impresión, caché y documentación del backend
    section Identidad
        2026-10-07 : Inicio de sesión con Zoho
    section Inventario y conocimiento
        2026-11-18 : Integridad de base de datos e indicadores
        2026-11-23 : Base de conocimiento con búsqueda en PDF
    section Operación
        2026-12-04 : Monitor en vivo para administración
        2026-12-05 : Documentación técnica del sistema
```

Cifras del historial: **228 commits** en la rama principal, entre el 29 de abril y el 5 de diciembre de 2026.

---

## Métricas del código

<details open>
<summary><strong>Líneas por lenguaje en archivos versionados</strong></summary>

<br>

Se excluyen la documentación en Markdown y los archivos de bloqueo de dependencias.

```mermaid
pie showData
    title Líneas por lenguaje (archivos versionados)
    "JSX" : 24226
    "JavaScript" : 19068
    "CSS" : 3284
    "TSX" : 3081
    "SQL" : 1576
    "PowerShell" : 458
    "Shell" : 120
    "TypeScript" : 62
```

<sub>Cuantifica la composición del código. Las líneas de prueba y de scripts se incluyen en sus lenguajes correspondientes.</sub>

</details>

<details open>
<summary><strong>Rutas de API por dominio</strong></summary>

<br>

Conteo de declaraciones de verbos HTTP en los módulos de rutas. Se excluyen cuatro rutas de nivel de aplicación.

```mermaid
xychart-beta
    title "Rutas de API por dominio"
    x-axis ["Solicitudes", "Tickets", "Autenticación", "Conocimiento", "Manuales", "Monitor", "Categorías"]
    y-axis "Rutas" 0 --> 40
    bar [38, 20, 20, 9, 7, 1, 1]
```

<sub>Solicitudes concentra el mayor número de rutas por el flujo de partidas, aprobaciones, rutas y movimientos.</sub>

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

**Precision HelpDesk** · Versión 1.0.0 · Software propietario de uso institucional. Sin licencia MIT.

<sub>PRECISION TRUCK PARTS, PARTS AND ACCESSORIES, S.A. DE C.V.</sub>

</div>
