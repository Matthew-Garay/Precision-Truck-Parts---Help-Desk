<p align="center">
  <img src="client/public/assets/img/PTP%20by%20Refividrio.png" alt="PTP by Refividrio" width="320">
</p>

<h1 align="center">PTP by Refividrio — HelpDesk y Gestión de Inventario TI</h1>

<p align="center">
  Sistema web de mesa de ayuda y gestión de inventario de TI: tickets de soporte con SLA, solicitudes de insumos, manuales técnicos y métricas en tiempo real realizado con React, Node.js y MySQL.
</p>

<p align="center">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-ES2020-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-22_LTS-339933?style=for-the-badge&logo=nodedotjs&logoColor=white">
  <img alt="Express" src="https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white">
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white">
  <img alt="MySQL" src="https://img.shields.io/badge/MySQL-8-4479A1?style=for-the-badge&logo=mysql&logoColor=white">
  <img alt="Socket.IO" src="https://img.shields.io/badge/Socket.IO-4-010101?style=for-the-badge&logo=socketdotio&logoColor=white">
  <img alt="JWT" src="https://img.shields.io/badge/JWT-firmado-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white">
  <img alt="OAuth 2.0 y OpenID Connect" src="https://img.shields.io/badge/OAuth_2.0-OpenID_Connect-E42527?style=for-the-badge">
  <img alt="SMTP" src="https://img.shields.io/badge/SMTP-Nodemailer-22B5BF?style=for-the-badge">
  <img alt="Zod" src="https://img.shields.io/badge/Zod-4-3E67B1?style=for-the-badge">
  <img alt="bcryptjs" src="https://img.shields.io/badge/bcryptjs-Hash-003A70?style=for-the-badge">
  <img alt="Helmet" src="https://img.shields.io/badge/Helmet-8-000000?style=for-the-badge">
  <img alt="pdf.js" src="https://img.shields.io/badge/pdf.js-6-E34F26?style=for-the-badge">
  <img alt="Vitest" src="https://img.shields.io/badge/Vitest-3-6E9F18?style=for-the-badge&logo=vitest&logoColor=white">
</p>

---

## 1. Propiedad intelectual

Este proyecto **no está bajo licencia MIT** ni bajo ninguna otra licencia de software libre, de código abierto o de uso permisivo.

- El software es **propiedad de Precision Truck Parts, Parts and Accessories, S.A. de C.V.** (marca PTP by Refividrio) y tiene carácter institucional.
- El código fuente, la arquitectura, los diagramas y la documentación se publican **exclusivamente** para documentación técnica, ingeniería de software, auditoría informática y evaluación académica.
- Queda prohibida la copia, modificación, distribución, publicación o uso comercial del material sin autorización expresa por escrito de la titular.

---

## 2. Arquitectura del sistema

El sistema sigue una arquitectura **cliente-servidor** con separación de capas. El cliente es una aplicación de página única en React que consume una API REST en JSON y un canal de tiempo real. El servidor aplica el patrón **Modelo-Vista-Controlador** en su capa de negocio y datos, y persiste la información en una base relacional MySQL.

```mermaid
flowchart LR
    subgraph Cliente["Cliente · Capa de presentación"]
        SPA["Vista: SPA React 18<br/>Vite 6 · Tailwind CSS 4"]
    end

    subgraph Servidor["Servidor · Node.js 22 · Express 5"]
        direction TB
        MW["Middlewares<br/>cabeceras · CORS · CSRF · límite de tasa<br/>sesión · roles · validación"]
        RT["Rutas<br/>endpoints y guardas"]
        CT["Controladores<br/>orquestación y transacciones"]
        SV["Servicios y modelo<br/>acceso a datos parametrizado"]
        WK["Trabajos programados<br/>SLA · sesiones · stock"]
        IO["Canal de tiempo real<br/>Socket.IO con salas"]
        MW --> RT --> CT --> SV
        CT --> IO
        WK --> SV
        WK --> IO
    end

    DB[("Persistencia<br/>MySQL 8 · InnoDB · utf8mb4")]
    FS[["Archivos<br/>evidencias · fotos · manuales"]]
    SMTP(["Correo SMTP<br/>recuperación de contraseña"])
    IDP(["Proveedor de identidad<br/>Zoho · OAuth 2.0 / OIDC"])

    SPA -- "HTTPS · JSON" --> MW
    SPA <-- "WebSocket con sesión" --> IO
    SV --> DB
    CT --> FS
    CT --> SMTP
    CT <--> IDP
```

**Responsabilidades por capa**

| Capa | Responsabilidad |
|---|---|
| Vista (React) | Pantallas y formularios por rol. No contiene reglas de negocio ni decisiones de autorización. |
| Rutas | Declaran los endpoints y encadenan las guardas. No contienen lógica de negocio. |
| Controladores | Orquestan cada operación, ejecutan las transacciones y emiten los eventos. |
| Servicios y modelo | Concentran el acceso a datos con consultas parametrizadas. |
| Middlewares | Aplican la seguridad transversal antes del controlador. |
| Trabajos programados | Ejecutan tareas periódicas de SLA, sesiones y stock, sin ejecuciones solapadas. |

### Flujo del administrador y del técnico de soporte

```mermaid
flowchart TD
    A["Recepción del ticket<br/>estatus En proceso"] --> B["Aviso en tiempo real<br/>a los administradores"]
    B --> C{"¿Tiene técnico asignado?"}
    C -- No --> D["Alerta de ticket sin atender<br/>tras 24 h sin asignación"]
    D --> C
    C -- Sí --> E["Atención y diagnóstico<br/>con historial de cambios"]
    E --> F{"¿Se acerca el límite de 48 h?"}
    F -- Sí --> G["Alerta preventiva de SLA"]
    G --> H
    F -- No --> H["Resolución documentada"]
    H --> I{"¿Requiere insumos?"}
    I -- Sí --> J["Solicitud de insumos<br/>revisión por renglón"]
    J --> K["Aceptación: descuento de stock<br/>con movimiento de kárdex"]
    K --> L
    I -- No --> L["Estatus final<br/>Resuelto · No Resuelto · Cancelado"]
    L --> M["Notificación al dueño del ticket"]
    M --> N["Calificación de la atención<br/>si el ticket quedó resuelto"]
```

### Flujo del usuario final

```mermaid
flowchart TD
    A["Inicio de sesión<br/>cuenta local o Zoho"] --> B{"¿Cuenta activa?"}
    B -- No --> X["Acceso denegado"]
    B -- Sí --> C["Panel del empleado"]
    C --> D["Registro de ticket<br/>categoría, prioridad y evidencias"]
    C --> E["Solicitud de insumos"]
    C --> F["Consulta de manuales técnicos"]
    D --> G["Seguimiento en tiempo real"]
    E --> G
    G --> H{"Estatus final del ticket"}
    H -- Resuelto --> I["Calificación de la atención"]
    H -- "No Resuelto o Cancelado" --> J["Revisión del historial de cambios"]
    C --> K["Cierre de sesión"]
```

---

## 3. Estructura del repositorio

```
PrecisionTrucks_HelpDesk/
├── client/                     Capa de presentación (vista). React 18, Vite 6 y Tailwind CSS 4
│   ├── public/assets/img/      Logotipos oficiales e imágenes estáticas
│   └── src/
│       ├── pages/              Vistas por rol (Admin y Usuario), inicio de sesión e impresión
│       ├── components/         Componentes por dominio: Insumos, Inventario, Ticket, Monitor,
│       │                       Conocimiento, Login, Personal y plantillas de impresión
│       ├── context/            Tema claro y oscuro, y avisos
│       ├── hooks/              Canal de tiempo real, refresco automático y notificaciones
│       ├── services/           Cliente HTTP con manejo uniforme de sesión y errores
│       ├── assets/             Hoja de estilos del sistema de diseño
│       └── utils/              Escala tipográfica, tokens, fechas, sesión y sanitización
├── server/                     Capa de aplicación (controlador, modelo y servicios). Express 5
│   ├── server.js               Composición del servidor: seguridad, rutas, canal y trabajos
│   ├── routes/                 Enrutamiento y guardas de acceso por dominio
│   ├── controllers/            Orquestación, transacciones y emisión de eventos
│   ├── services/               Acceso a datos por dominio, telemetría y monitor
│   ├── middlewares/            Sesión, roles, validación, cabeceras y archivos
│   ├── workers/                Trabajos programados (SLA, sesiones, stock, sin atender)
│   ├── config/                 Conexión a base de datos, correo, caché y canal de tiempo real
│   ├── utils/                  Utilidades de sesión, imágenes, texto de PDF y registro
│   ├── scripts/                Herramientas de operación: migraciones y pruebas de carga
│   └── tests/                  Pruebas de integración y de reglas de negocio
├── database/                   Esquema de referencia, datos iniciales y migraciones versionadas
├── deploy/                     Artefactos de publicación
├── docs/                       Documentación técnica complementaria
└── .github/workflows/          Integración continua: análisis estático, pruebas y compilación
```

---

## 4. Módulos clave

### 4.1 Notificaciones en tiempo real y en la interfaz

Las notificaciones combinan tres mecanismos.

1. **Tiempo real.** Cada cliente abre una conexión Socket.IO autenticada con su sesión firmada. La conexión se rechaza si la sesión no es válida. Al autenticarse, el cliente entra a una sala personal y, si es administrador, a la sala de administradores. Los eventos se dirigen a salas y nunca se difunden a todos los clientes.
2. **Interfaz.** Una campana de notificaciones muestra los eventos recibidos: tickets nuevos y confirmados, cambios de estatus, inicio de atención, calificaciones, cancelaciones, alertas de SLA, tickets sin atender, solicitudes y stock crítico. Desde la campana se puede calificar un ticket resuelto.
3. **Correo.** El correo transaccional se usa solo para el código de recuperación de contraseña. Las demás notificaciones no se envían por correo.

Los cambios de un ticket quedan además en su historial de cambios por campo. Así, el registro no depende de que el usuario estuviera conectado cuando ocurrió el cambio.

### 4.2 Inventario, insumos y kárdex

- **Existencias.** El stock de cada insumo se mantiene como instantánea y es igual a la suma de sus entradas, salidas y ajustes. Cada cambio escribe su movimiento en la misma transacción, con bloqueo de fila sobre el insumo.
- **Solicitudes.** El empleado arma su pedido sin consultar existencias. El administrador aprueba o niega cada renglón, puede ajustar la cantidad y define la ruta del material entre sucursales. Al aceptar, el stock se descuenta en la misma transacción que el movimiento. Soporte Técnico puede registrar observaciones y la ruta, pero no aprobar renglones.
- **Concurrencia.** Dos aceptaciones simultáneas sobre el mismo insumo se serializan. La segunda ve el stock ya descontado y no puede comprometer unidades que no existen.
- **Kárdex.** Cada movimiento registra el saldo anterior, el saldo nuevo, el origen, el destino, el responsable y la fecha. Una entrada puede corregirse, y la diferencia se recalcula en los saldos posteriores. La corrección se rechaza si el inventario quedaría negativo. Las cantidades de una salida no se modifican; solo el administrador puede corregir su fecha.
- **Salidas internas.** Son entregas sin solicitud previa, con solicitante, responsable, ruta y justificación. Se anulan con motivo, y la anulación no borra el registro.
- **Bajas.** Un insumo con movimientos registrados o con solicitudes pendientes no puede eliminarse; en ese caso se inhabilita.
- **Alertas.** Un trabajo horario avisa a los administradores de los insumos con stock crítico.

---

## 5. Diseño responsivo

El diseño se escribe desde la pantalla de teléfono y se amplía con consultas de ancho mínimo, de modo que cada escalón agrega disposición sin deshacer la anterior.

- **Rejillas fluidas.** Las tarjetas usan columnas de ancho mínimo flexible, así que el número de columnas se adapta al espacio disponible y no quedan huecos.
- **Tablas adaptables.** Las tablas de datos se contienen en áreas con desplazamiento horizontal, para que una columna extensa no rompa el diseño en teléfono.
- **Escala tipográfica.** Toda la aplicación usa una escala de siete niveles semánticos, ajustada mediante un único valor de compensación. Las hojas de impresión quedan fuera de la escala para conservar un formato fijo.
- **Jerarquía visual.** Los títulos, las cifras principales y las acciones destacan por tamaño y peso. Los metadatos usan niveles menores.
- **Accesibilidad táctil.** En pantallas de hasta 767 px, los botones de acción tienen un área mínima de 44 × 44 px, conforme al criterio WCAG 2.5.5.
- **Temas.** El tema claro y el oscuro usan tokens de color compartidos, de modo que el contraste se define en un solo lugar.

---

## 6. Seguridad y auditoría informática

La seguridad se organiza en capas independientes. Ninguna capa depende de que otra funcione, y cada una se describe aquí solo a nivel conceptual.

**Identidad y autenticación.** Las contraseñas se almacenan como hash adaptativo y nunca se devuelven en las respuestas. El inicio de sesión puede ser local o federado con la cuenta corporativa en Zoho, mediante OAuth 2.0 con OpenID Connect. La sesión se firma con vigencia limitada, y cerrar sesión la invalida de inmediato mediante una versión de sesión que vive en la base de datos. La recuperación de contraseña usa un código de un solo uso, con caducidad y límite de intentos. El inicio federado no crea cuentas: solo vincula empleados ya registrados y activos.

**Autorización.** Cada ruta protegida verifica la autenticación, el rol y la propiedad del recurso. La pertenencia al departamento de Soporte Técnico se consulta en cada petición, de modo que un cambio de área surte efecto de inmediato. Si la verificación falla por un error interno, el acceso se deniega.

**Protección de la API.** Las operaciones que modifican datos exigen una cabecera personalizada que impide las peticiones forjadas desde otros sitios. Hay límites de frecuencia en autenticación, recuperación, creación de tickets y solicitudes. Las cabeceras HTTP restringen el origen, el tipo de contenido y la información de referencia. Solo un origen configurado puede hacer peticiones con credenciales.

**Validación de entradas.** Cuerpos, parámetros y consultas se validan con esquemas antes de llegar a la lógica de negocio. Todas las consultas a la base usan parámetros enlazados, así que los datos del usuario nunca forman parte del texto SQL. El contenido enriquecido se sanitiza antes de mostrarse.

**Archivos.** El tipo real de cada archivo se verifica por su firma binaria, no solo por su extensión, y los archivos que no coinciden se eliminan. Los nombres en disco los genera el servidor. Las rutas se validan contra el directorio permitido para evitar el recorrido de rutas.

**Integridad.** Las operaciones que afectan varios registros se ejecutan en transacciones con bloqueo, y revierten por completo ante un fallo. Los folios se generan con bloqueo para evitar duplicados. La base aplica llaves foráneas y restricciones de dominio, y el kárdex verifica su propia aritmética.

**Trazabilidad.** Se registran los inicios y cierres de sesión, los cambios de cada ticket con su actor, y cada movimiento de inventario con su saldo anterior y nuevo. La bitácora de telemetría es visible solo para administradores.

**Producción.** En producción, los errores internos no revelan detalles técnicos, y el servidor verifica su configuración de seguridad antes de iniciar.

---

## 7. Documentación complementaria

| Documento | Contenido |
|---|---|
| [Arquitectura y requisitos](docs/ARQUITECTURA_Y_REQUISITOS.md) | Problema operativo y alcance, roles y matriz de accesos, requisitos funcionales (RF-01 a RF-25) y no funcionales (RNF-01 a RNF-17), tiempo real, tareas programadas y patrón cliente-servidor. |
| [Contrato de API](docs/CONTRATO_API.md) | Convenciones de respuesta, autenticación y niveles de acceso, catálogo de endpoints por dominio, limitación de frecuencia, ejemplos y excepciones del contrato. |
| [Seguridad y auditoría](docs/SEGURIDAD_Y_AUDITORIA.md) | Defensa en profundidad y criterios de auditoría, identidad y control de acceso, protección de la API y manejo de archivos, evidencia de trazabilidad (accesos, tickets y kárdex), endurecimiento del entorno, riesgos aceptados y hallazgos S-1 a S-16. |
| [Modelo y base de datos](docs/MODELO_Y_BASE_DE_DATOS.md) | Motor y estandarización, análisis de normalización (1FN a BCNF), integridad referencial, evolución del esquema, diccionario de datos, diagrama entidad-relación, especificación DBML y hallazgos de auditoría. |
| [Servidor y operación](docs/SERVIDOR_Y_OPERACION.md) | Arquitectura de ejecución, gestión de configuración y política de comunicación, rendimiento y optimización multimedia, respaldos y recuperación, pruebas, migraciones, política de baja lógica y monitoreo. |
| [Diseño UX/UI](docs/DISENO_UX_UI.md) | Identidad visual y sistema de color, temas claro y oscuro, navegación por rol con recorridos, patrones de interfaz, responsividad, accesibilidad, rendimiento percibido y validación de calidad. |

---

<p align="center">
  <sub>© Precision Truck Parts, Parts and Accessories, S.A. de C.V. (PTP by Refividrio). Software propietario de uso institucional y documentación académica o de ingeniería. Sin licencia MIT.</sub>
</p>
