# Sistema Hospitalario De Internaciones - WEB 2 👨🏻‍💻

Este es un proyecto de la materia **Programación Web 2**, con el fin de desarrollar un sistema integral de gestión hospitalaria e internaciones con control de acceso basado en roles (**Admin, Recepción, Médico y Enfermero**).

## Índice 📚
1. [Funcionalidades Principales 📖](#funcionalidades-principales-)
2. [Roles y Control de Acceso (RBAC) 🔐](#roles-y-control-de-acceso-rbac-)
3. [Herramientas utilizadas 🛠](#herramientas-utilizadas-)
4. [Requisitos previos 📑](#requisitos-previos-)
5. [Pasos para la instalación y prueba del proyecto 📄](#pasos-para-la-instalación-y-prueba-del-proyecto-)
6. [Configuración de las variables de entorno 🧪](#configuración-de-las-variables-de-entorno-)
7. [Ejecución 🎇](#ejecución-)
8. [Endpoints 🚩](#endpoints-)

---

## Funcionalidades Principales 📖

La aplicación ofrece las siguientes funcionalidades principales:

- **Gestión de pacientes**: Alta, baja lógica, edición y validación de DNI único en el padrón maestro.
- **Admisión hospitalaria**: Registro administrativo obligatorio del ingreso y motivo antes de derivar a internación.
- **Internación y gestión de camas**: Asignación de ala, habitación y cama con bloqueo automático por **incompatibilidad de género en habitaciones compartidas** y ciclo de higiene (`para_limpieza`) tras el egreso.
- **Protocolo de emergencias (Pacientes NN)**: Ingreso inmediato de pacientes sin identificación mediante código autogenerado (`NN-...`) y posterior vinculación/fusión con su DNI real conservando el historial clínico.
- **Atención de Enfermería**: Control de signos vitales con alertas visuales de temperatura, anamnesis inicial, registro de alergias y ejecución del plan de cuidados.
- **Evolución y Alta Médica**: Diagnósticos, solicitud de pruebas, prescripción de tratamientos, alertas de alergias previas, emisión de alta hospitalaria y archivo de historia clínica cerrada.
- **Administración de Personal**: Alta transaccional, edición y baja lógica de médicos y enfermeros junto con sus credenciales de acceso encriptadas.

---

## Roles y Control de Acceso (RBAC) 🔐

El sistema protege sus rutas mediante autenticación con **JWT** en cookies y middlewares de verificación por perfil:

| Módulo / Ruta | Admin | Recepción | Médico | Enfermero |
| :--- | :---: | :---: | :---: | :---: |
| `/inicio` (Panel principal) | ✅ | ✅ | ✅ | ✅ |
| `/pacientes` (Padrón maestro) | ✅ | ✅ | ❌ | ❌ |
| `/admision` (Ingresos administrativos) | ✅ | ✅ | ❌ | ❌ |
| `/internacion` (Asignación y listado) | ✅ | ✅ | ❌ | ✅ |
| `/habitaciones` (Mapa de camas e higiene) | ✅ | ✅ | ❌ | ✅ |
| `/emergencia` (Ingreso de pacientes NN) | ✅ | ✅ | ❌ | ❌ |
| `/enfermeria` (Evaluación, signos, cuidados) | ✅ | ❌ | ❌ | ✅ |
| `/enfermeria/GestionEnfermero` (ABM Enfermeros) | ✅ | ❌ | ❌ | ❌ |
| `/medico` (Diagnósticos, tratamientos, alta, historial) | ✅ | ❌ | ✅ | ❌ |
| `/medico/GestionMedico` (ABM Médicos) | ✅ | ❌ | ❌ | ❌ |

---

## Herramientas utilizadas 🛠

- **Node.js + Express**: desarrollo del backend y gestión de rutas.
- **Sequelize**: ORM para definir modelos, relaciones y ejecutar transacciones en la base de datos.
- **MySQL**: motor de base de datos relacional.
- **Pug**: motor de plantillas para renderizar vistas dinámicas por rol.
- **Bootstrap 5 & Bootstrap Icons**: diseño responsivo, modales, pestañas e iconografía.
- **JSON Web Token (`jsonwebtoken`) & `cookie-parser`**: autenticación y manejo de sesiones seguras.
- **Bcrypt**: encriptación de contraseñas de usuarios.
- **Dotenv**: carga de variables de entorno desde archivo `.env`.
- **Method-Override**: soporte para métodos HTTP como `PUT` y `PATCH` desde formularios HTML.
- **DataTables & jQuery**: búsqueda, paginación y filtrado dinámico en tablas.
- **Nodemon**: reinicio automático del servidor durante el desarrollo.

---

## Requisitos previos 📑

Antes de ejecutar el proyecto, asegúrate de tener instalados los siguientes componentes:

- **Node.js** y **npm** (Node Package Manager).
- **MySQL Server** (y opcionalmente **MySQL Workbench**) para gestionar la base de datos.

---

## Pasos para la instalación y prueba del proyecto 📄

1. Clona este repositorio:

   ```bash
   git clone https://github.com/CarlosBe-hub/Sistema-Hospitalario.git
   cd Sistema-Hospitalario
   ```

2. Instala las dependencias:

   ```bash
   npm install
   ```

3. Carga la estructura y datos iniciales en MySQL:
   - Importa el archivo `.sql` incluido en el proyecto desde **MySQL Workbench** (*Server -> Data Import -> Import from Self-Contained File*) sobre la base `hospitalsan`.
   - *(Opcional)* Si deseas sincronizar modelos o poblar datos desde scripts:
     ```bash
     node ./config/dbsync.js
     node ./seeders/seed.js
     ```

---

## Configuración de las variables de entorno 🧪

Crea un archivo `.env` en la raíz del proyecto con las siguientes variables de entorno para configurar la conexión a la base de datos y la firma de tokens:

```env
PORT=3000
DB_NAME=hospitalsan
DB_USER=root
DB_PASSWORD=contraseña
DB_HOST=localhost
DB_PORT=3306
DB_DIALECT=mysql
JWT_SECRET=secreto_super_seguro_hospital_ulp_2026
```

---

## Ejecución 🎇

Para ejecutar el proyecto, usa el siguiente comando:

```bash
npm start
```

El servidor estará disponible en `http://localhost:3000/login`.

---

## Endpoints 🚩

### Autenticación 🔑
- `GET /login` / `POST /login`: Inicio de sesión y emisión de token JWT.
- `GET /logout`: Cierre de sesión.

### Pacientes 🚶🏻‍♂️
- `GET /pacientes`: Lista de pacientes registrados.
- `POST /pacientes`: Crea un nuevo paciente.
- `GET /pacientes/:id/editar`: Formulario de edición de paciente.
- `POST /pacientes/:id/editar`: Actualiza los datos o estado del paciente.

### Admisiones 📕
- `GET /admision`: Lista de admisiones hospitalarias.
- `POST /admision`: Registra una nueva admisión administrativa.
- `POST /admision/:id/editar`: Actualiza una admisión.
- `POST /admision/:id/cancelar`: Cancela una admisión activa.

### Internaciones y Habitaciones ⚕
- `GET /internacion/nueva`: Formulario de nueva internación con validación de admisión activa y género.
- `POST /internacion`: Registra una nueva internación y ocupa la cama.
- `GET /internacion/listado`: Listado general de internaciones.
- `POST /internacion/identificar`: Identifica y unifica un paciente NN con su DNI real.
- `GET /habitaciones/mapa`: Mapa visual de habitaciones y camas.
- `POST /habitaciones/limpiar/:id_cama`: Habilita una cama higienizada (`Disponible`).

### Emergencias 🚑
- `GET /emergencia/crear`: Formulario de ingreso rápido para paciente NN.
- `POST /emergencia/crear`: Registra un paciente NN y lo interna de urgencia.

### Enfermería 🩺
- `GET /enfermeria`: Panel de pacientes internados para valoración de enfermería.
- `GET /enfermeria/evaluacion/:id_internacion`: Ficha de signos vitales, historial inicial, alergias y plan de cuidados.
- `POST /enfermeria/signos-vitales`: Registra control de signos vitales.
- `POST /enfermeria/historial`: Registra anamnesis e historial médico inicial.
- `POST /enfermeria/alergias`: Asocia alergias y severidad al paciente.
- `POST /enfermeria/cuidados`: Registra cuidados realizados y medicación administrada.
- `GET /enfermeria/GestionEnfermero`: Panel administrativo (ABM) de enfermeros y usuarios.

### Medicina 🏥
- `GET /medico`: Panel de pacientes internados para evolución médica.
- `GET /medico/paciente/:id_internacion`: Detalle clínico, alertas de alergias, diagnósticos, tratamientos y alta.
- `POST /medico/diagnostico`: Registra evolución médica y pruebas solicitadas.
- `POST /medico/tratamiento`: Registra prescripciones farmacológicas y terapias.
- `POST /medico/alta`: Procesa el alta hospitalaria, cierra la admisión y pasa la cama a limpieza.
- `GET /medico/historial`: Archivo de internaciones finalizadas.
- `GET /medico/historial/:id_internacion`: Reporte clínico completo de una internación cerrada.
- `GET /medico/GestionMedico`: Panel administrativo (ABM) de médicos y usuarios.