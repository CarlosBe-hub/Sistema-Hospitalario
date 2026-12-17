const Internacion = require("../models/InternacionModel");
const Paciente = require("../models/PacienteModel");
const Habitacion = require("../models/HabitacionModel");
const Cama = require("../models/CamaModel");
const Ala = require("../models/AlaModel");
const MotivoInternacion = require("../models/MotivoInternacionModel");
const Admisiones = require("../models/AdmisionModel");
const ObraSocial = require("../models/ObraSocialModel");
const {
  sequelize,
  PacienteAlergia,
  Alergia,
  Diagnostico,
  Tratamiento,
  SignosVitales,
  CuidadosEnfermeria,
  AdministracionTratamiento,
  AltaMedica,
  HistorialMedico,
} = require("../models");
const { Op } = require("sequelize");

const obtenerInternaciones = async () => {
  return await Internacion.findAll({
    include: [
      {
        model: Paciente,
        as: "Paciente",
        attributes: ["id_paciente", "nombre", "apellido", "dni", "genero"],
      },
      {
        model: Cama,
        as: "Cama",
        attributes: ["numero", "estado"],
        include: [
          {
            model: Habitacion,
            as: "Habitacion",
            attributes: ["id_habitacion", "numero"],
            include: [{ model: Ala, as: "Ala", attributes: ["nombre"] }],
          },
        ],
      },
      {
        model: MotivoInternacion,
        as: "MotivoInternacion",
        attributes: ["descripcion"],
      },
    ],
    order: [["fecha_ingreso", "DESC"]],
  });
};

// Devuelve el detalle de actividad clínica cargada para una internación puntual
const obtenerDetalleActividadClinica = async (id_internacion, transaction = undefined) => {
  const opciones = { where: { id_internacion }, transaction };

  const [
    cantDiagnosticos,
    cantTratamientos,
    cantSignos,
    cantCuidados,
    cantAdminTrat,
    cantAltas,
    cantHistorial,
  ] = await Promise.all([
    Diagnostico.count(opciones),
    Tratamiento.count(opciones),
    SignosVitales.count(opciones),
    CuidadosEnfermeria.count(opciones),
    AdministracionTratamiento.count(opciones),
    AltaMedica.count(opciones),
    HistorialMedico.count(opciones),
  ]);

  const detalle = [];
  if (cantDiagnosticos > 0) detalle.push(`${cantDiagnosticos} diagnóstico(s)`);
  if (cantTratamientos > 0) detalle.push(`${cantTratamientos} tratamiento(s)`);
  if (cantSignos > 0) detalle.push(`${cantSignos} control(es) de signos vitales`);
  if (cantCuidados > 0) detalle.push(`${cantCuidados} registro(s) de cuidados`);
  if (cantAdminTrat > 0) detalle.push(`${cantAdminTrat} administración(es) de tratamiento`);
  if (cantAltas > 0) detalle.push("alta médica registrada");
  if (cantHistorial > 0) detalle.push(`${cantHistorial} registro(s) en historial médico`);

  return detalle;
};

// Arma un mapa { [id_internacion]: { total, detalle, resumen } } para el listado
const obtenerResumenActividadPorInternacion = async (idsInternacion) => {
  const mapa = {};
  if (!idsInternacion || idsInternacion.length === 0) return mapa;

  const sumarConteos = (filas) => {
    const conteo = {};
    for (const fila of filas) {
      const id = fila.id_internacion;
      conteo[id] = (conteo[id] || 0) + 1;
    }
    return conteo;
  };

  const filtro = {
    where: { id_internacion: { [Op.in]: idsInternacion } },
    attributes: ["id_internacion"],
    raw: true,
  };

  const [
    diagnosticos,
    tratamientos,
    signos,
    cuidados,
    adminTrat,
    altas,
    historial,
  ] = await Promise.all([
    Diagnostico.findAll(filtro),
    Tratamiento.findAll(filtro),
    SignosVitales.findAll(filtro),
    CuidadosEnfermeria.findAll(filtro),
    AdministracionTratamiento.findAll(filtro),
    AltaMedica.findAll(filtro),
    HistorialMedico.findAll(filtro),
  ]);

  const cDiag = sumarConteos(diagnosticos);
  const cTrat = sumarConteos(tratamientos);
  const cSignos = sumarConteos(signos);
  const cCuidados = sumarConteos(cuidados);
  const cAdmin = sumarConteos(adminTrat);
  const cAltas = sumarConteos(altas);
  const cHist = sumarConteos(historial);

  for (const id of idsInternacion) {
    const detalle = [];
    if (cDiag[id]) detalle.push(`${cDiag[id]} diagnóstico(s)`);
    if (cTrat[id]) detalle.push(`${cTrat[id]} tratamiento(s)`);
    if (cSignos[id]) detalle.push(`${cSignos[id]} control(es) de signos vitales`);
    if (cCuidados[id]) detalle.push(`${cCuidados[id]} registro(s) de cuidados`);
    if (cAdmin[id]) detalle.push(`${cAdmin[id]} administración(es) de tratamiento`);
    if (cAltas[id]) detalle.push("alta médica registrada");
    if (cHist[id]) detalle.push(`${cHist[id]} registro(s) en historial médico`);

    mapa[id] = {
      total: detalle.length,
      detalle,
      resumen: detalle.join(", "),
    };
  }

  return mapa;
};

module.exports = {
  async formNuevaInternacion(req, res) {
    try {
      const [alas, habitaciones, camas, motivos, internaciones] = await Promise.all([
        Ala.findAll(),
        Habitacion.findAll(),
        Cama.findAll(),
        MotivoInternacion.findAll(),
        obtenerInternaciones(),
      ]);

      res.render("internacion/internacion", {
        alas,
        habitaciones,
        camas,
        motivos,
        internaciones,
        datosPrevios: {},
        error: null,
      });
    } catch (error) {
      console.error(error);
      res.status(500).send("Error al cargar el formulario de internación");
    }
  },

  // Buscar paciente por DNI (incluyendo alergias registradas en su ficha)
  async buscarPacienteDni(req, res) {
    try {
      const { dni } = req.query;

      if (!dni) {
        return res.status(400).json({ error: 'Debe proporcionar un DNI' });
      }

      // Buscamos al paciente y exigimos que tenga una admisión activa
      const paciente = await Paciente.findOne({
        where: { dni: dni.trim(), estado: "Activo" },
        include: [
          {
            model: Admisiones,
            where: { estado: { [Op.in]: ["Activo", "activo"] } },
            required: true,
          },
          {
            model: PacienteAlergia,
            as: "AlergiasPaciente",
            required: false,
            include: [
              {
                model: Alergia,
                as: "Alergia",
                attributes: ["nombre", "categoria"],
              },
            ],
          },
        ],
      });

      if (paciente) {
        const alergias = (paciente.AlergiasPaciente || []).map((pa) => ({
          nombre: pa.Alergia ? pa.Alergia.nombre : "Alergia registrada",
          categoria: pa.Alergia ? pa.Alergia.categoria : "",
          severidad: pa.severidad,
          observaciones: pa.observaciones || "",
        }));

        return res.json({
          success: true,
          paciente: {
            id_paciente: paciente.id_paciente,
            nombre: paciente.nombre,
            apellido: paciente.apellido,
            dni: paciente.dni,
            genero: paciente.genero,
            alergias,
          }
        });
      } else {
        return res.json({
          success: false,
          message: 'No se encontró un paciente con ese DNI o no posee una admisión activa.'
        });
      }
    } catch (error) {
      console.error('Error buscando paciente por DNI:', error);
      res.status(500).json({ error: 'Error interno del servidor al buscar el paciente.' });
    }
  },

  async crearInternacion(req, res) {
    try {
      const { id_paciente, fecha_ingreso, id_habitacion, id_motivo, id_cama } = req.body;

      if (!id_paciente) {
        return await module.exports.renderFormularioConError(res, req.body, "Debe buscar y seleccionar un paciente.");
      }

      const paciente = await Paciente.findByPk(id_paciente);

      // Verificar que el paciente tenga una admisión activa
      const admisionActiva = await Admisiones.findOne({
        where: {
          id_paciente,
          estado: { [Op.in]: ["Activo", "activo"] }
        },
      });

      if (!admisionActiva) {
        return await module.exports.renderFormularioConError(res, req.body, "El paciente no tiene una admisión activa.");
      }

      // Verificar conflicto de género
      const internados = await Internacion.findAll({
        where: { id_habitacion, estado: "Activa" },
        include: [{ model: Paciente, as: "Paciente", attributes: ["genero"] }],
      });

      const conflictoGenero =
        internados.length > 0 &&
        internados.some((i) => i.Paciente.genero !== paciente.genero);

      if (conflictoGenero) {
        return await module.exports.renderFormularioConError(res, req.body, "No se puede internar un paciente de género diferente en esta habitación.");
      }

      // Verificar que la cama pertenezca a la habitación y esté en estado Libre
      const cama = await Cama.findByPk(id_cama);
      if (!cama || cama.id_habitacion != id_habitacion) {
        return await module.exports.renderFormularioConError(res, req.body, "La cama seleccionada no pertenece a la habitación elegida.");
      }

      const estadoCama = cama.estado ? cama.estado.trim().toLowerCase() : '';
      if (estadoCama !== "libre") {
        return await module.exports.renderFormularioConError(res, req.body, "La cama seleccionada no está disponible.");
      }

      // Verificar si el paciente ya tiene una internación activa
      const internacionActiva = await Internacion.findOne({
        where: { id_paciente, estado: "Activa" },
        include: [
          {
            model: Cama,
            as: "Cama",
            include: [{ model: Habitacion, as: "Habitacion", include: [{ model: Ala, as: "Ala" }] }],
          },
        ],
      });

      if (internacionActiva) {
        const camaActual = internacionActiva.Cama;
        const habitacion = camaActual?.Habitacion;
        const ala = habitacion?.Ala;
        const fecha = new Date(internacionActiva.fecha_ingreso).toLocaleDateString();

        const mensaje = `El paciente ya se encuentra internado desde el ${fecha} en la cama ${camaActual?.numero}, habitación ${habitacion?.numero}, ala ${ala?.nombre}.`;
        return await module.exports.renderFormularioConError(res, req.body, mensaje);
      }

      // Crear la internación
      await Internacion.create({
        fecha_ingreso,
        estado: "Activa",
        id_paciente,
        id_habitacion,
        id_motivo: id_motivo || null,
        id_cama,
      });

      // Cambiar estado de la cama a Ocupada
      await cama.update({ estado: "Ocupada" });

      res.redirect("/internacion/listado?success=1");
    } catch (error) {
      console.error(error);
      res.status(500).send("Error al crear la internación");
    }
  },

  async listadoInternaciones(req, res) {
    try {
      const [internaciones, obrasSociales, habitaciones] = await Promise.all([
        obtenerInternaciones(),
        ObraSocial.findAll({ order: [['nombre', 'ASC']] }),
        Habitacion.findAll({ order: [['numero', 'ASC']] }),
      ]);

      const idsActivas = internaciones
        .filter((i) => i.estado === "Activa")
        .map((i) => i.id_internacion);

      const actividadClinica = await obtenerResumenActividadPorInternacion(idsActivas);

      res.render("internacion/internacionListado", {
        internaciones,
        obrasSociales,
        habitaciones,
        actividadClinica,
      });
    } catch (error) {
      console.error(error);
      res.status(500).send("Error al obtener el listado de internaciones");
    }
  },

  async renderFormularioConError(res, datosPrevios, error) {
    console.log("INTERNACIÓN RECHAZADA. MOTIVO:", error);
    const [alas, habitaciones, camas, motivos, internaciones] = await Promise.all([
      Ala.findAll(),
      Habitacion.findAll(),
      Cama.findAll(),
      MotivoInternacion.findAll(),
      obtenerInternaciones(),
    ]);

    res.render("internacion/internacion", {
      alas,
      habitaciones,
      camas,
      motivos,
      internaciones,
      datosPrevios,
      error,
    });
  },

  async anularInternacion(req, res) {
    const t = await sequelize.transaction();
    try {
      const { id } = req.params;

      // Buscar la internación en curso
      const internacion = await Internacion.findByPk(id, { transaction: t });

      if (!internacion) {
        await t.rollback();
        return res.status(404).json({ error: 'La internación especificada no existe.' });
      }

      if (internacion.estado !== 'Activa') {
        await t.rollback();
        return res.status(400).json({ error: 'Operación denegada: Solo se pueden anular internaciones que estén en estado Activa.' });
      }

      // Validar que no tenga evaluaciones ni registros clínicos cargados
      const detalleActividad = await obtenerDetalleActividadClinica(id, t);
      if (detalleActividad.length > 0) {
        await t.rollback();
        return res.status(409).json({
          error: `No se puede anular la internación porque ya tiene actividad clínica cargada (${detalleActividad.join(', ')}). Corresponde cerrarla mediante Alta Médica o que el profesional elimine primero los registros erróneos.`
        });
      }

      // Cambiar estado de la Internación a 'Anulada'
      await internacion.update({ estado: 'Anulada' }, { transaction: t });

      // Buscar la Admisión activa asociada al paciente y cancelarla
      const admision = await Admisiones.findOne({
        where: {
          id_paciente: internacion.id_paciente,
          estado: { [Op.in]: ['activo', 'Activo'] }
        },
        transaction: t
      });

      if (admision) {
        await admision.update({ estado: 'cancelado' }, { transaction: t });
      }

      // Liberar la cama asociada dejándola en 'Libre'
      if (internacion.id_cama) {
        const cama = await Cama.findByPk(internacion.id_cama, { transaction: t });
        if (cama) {
          await cama.update({ estado: 'Libre' }, { transaction: t });
        }
      }

      await t.commit();
      return res.status(200).json({ message: 'La internación fue anulada y la cama quedó en estado Libre.' });
    } catch (error) {
      await t.rollback();
      console.error('Error al anular la internación:', error);
      return res.status(500).json({ error: 'Error interno del servidor al procesar la anulación hospitalaria.' });
    }
  },

  async trasladarPaciente(req, res) {
    const t = await sequelize.transaction();

    try {
      const { id } = req.params;
      const { id_nueva_habitacion, id_nueva_cama } = req.body;

      // Buscamos la internación y al paciente que queremos cambiar de habitación
      const internacion = await Internacion.findByPk(id, {
        include: [{ model: Paciente, as: 'Paciente' }],
        transaction: t
      });

      if (!internacion || internacion.estado !== 'Activa') {
        await t.rollback();
        return res.status(404).json({ error: 'La internación no existe o ya no está activa.' });
      }

      if (internacion.id_cama == id_nueva_cama) {
        await t.rollback();
        return res.status(400).json({ error: 'El paciente ya se encuentra asignado a esa cama.' });
      }

      // Validamos la cama destino y que pertenezca a la habitación elegida
      const nuevaCama = await Cama.findByPk(id_nueva_cama, { transaction: t });
      if (!nuevaCama || nuevaCama.id_habitacion != id_nueva_habitacion) {
        await t.rollback();
        return res.status(400).json({ error: 'La cama seleccionada es inválida o no pertenece a esa habitación.' });
      }

      const estadoNuevaCama = nuevaCama.estado ? nuevaCama.estado.trim().toLowerCase() : '';
      if (estadoNuevaCama !== "libre") {
        await t.rollback();
        return res.status(400).json({ error: 'La cama destino se encuentra ocupada o fuera de servicio.' });
      }

      // Validación de género
      const internadosNuevaHab = await Internacion.findAll({
        where: { id_habitacion: id_nueva_habitacion, estado: 'Activa' },
        include: [{ model: Paciente, as: 'Paciente', attributes: ['genero'] }],
        transaction: t
      });

      const conflictoGenero = internadosNuevaHab.length > 0 && internadosNuevaHab.some(
        (i) => i.Paciente.genero !== internacion.Paciente.genero
      );

      if (conflictoGenero) {
        await t.rollback();
        return res.status(400).json({ error: 'Conflicto de género: La habitación está ocupada por pacientes de otro sexo.' });
      }

      const id_cama_vieja = internacion.id_cama;

      await nuevaCama.update({ estado: 'Ocupada' }, { transaction: t });

      await internacion.update({
        id_habitacion: id_nueva_habitacion,
        id_cama: id_nueva_cama
      }, { transaction: t });

      // La cama anterior vuelve directo a 'Libre'
      if (id_cama_vieja) {
        const camaVieja = await Cama.findByPk(id_cama_vieja, { transaction: t });
        if (camaVieja) {
          await camaVieja.update({ estado: 'Libre' }, { transaction: t });
        }
      }

      await t.commit();
      return res.status(200).json({ message: 'El traslado de habitación se completó de manera exitosa.' });
    } catch (error) {
      await t.rollback();
      console.error('Error al realizar el traslado de paciente:', error);
      return res.status(500).json({ error: 'Error interno del servidor al procesar el traslado.' });
    }
  },
};