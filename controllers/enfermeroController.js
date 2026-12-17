const bcrypt = require('bcrypt');
const { 
  sequelize, Internacion, Paciente, SignosVitales, HistorialMedico, 
  CuidadosEnfermeria, Cama, Habitacion, Enfermero,
  Tratamiento, AdministracionTratamiento, Medico, Alergia, PacienteAlergia, Usuario, Rol
} = require('../models');
const { Op } = require('sequelize');

// Helper estricto devuelve el id_enfermero asociado a la sesión actual
const resolverIdEnfermeroSesion = async (req, res) => {
  const userSession = res.locals.user || req.user;
  if (!userSession) return null;

  const idUsuario = userSession.id_usuario || userSession.id;
  let nombreUsuario = userSession.nombre || '';

  if (idUsuario) {
    const usuarioDb = await Usuario.findByPk(idUsuario);
    if (usuarioDb && usuarioDb.nombre) {
      nombreUsuario = usuarioDb.nombre;
    }
  }

  const nombreLimpio = nombreUsuario.replace(/^enf\.\s*/i, '').trim().toLowerCase();
  if (!nombreLimpio) return null;

  const enfermeros = await Enfermero.findAll();
  const enfermeroMatch = enfermeros.find(
    (e) => `${e.nombre.trim()} ${e.apellido.trim()}`.toLowerCase() === nombreLimpio
  );

  return enfermeroMatch ? enfermeroMatch.id_enfermero : null;
};

// Helper para altas de registros 
const resolverIdEnfermero = async (req, res) => {
  const idSesion = await resolverIdEnfermeroSesion(req, res);
  if (idSesion) return idSesion;

  if (req.body.id_enfermero) {
    return parseInt(req.body.id_enfermero, 10);
  }

  const enfermeroDefault = await Enfermero.findOne({ order: [['id_enfermero', 'ASC']] });
  return enfermeroDefault ? enfermeroDefault.id_enfermero : 1;
};

// Valida si el usuario actual puede editar o eliminar un registro clínico de enfermería
const puedeEliminarRegistro = async (req, res, idEnfermeroRegistro) => {
  const userSession = res.locals.user || req.user;
  if (userSession && userSession.rol && userSession.rol.toLowerCase() === 'admin') {
    return true;
  }

  const idEnfermeroActivo = await resolverIdEnfermeroSesion(req, res);
  if (!idEnfermeroActivo || !idEnfermeroRegistro) {
    return false;
  }

  return Number(idEnfermeroRegistro) === Number(idEnfermeroActivo);
};

// Mostrar panel con pacientes internados
exports.vistaPacientesInternados = async (req, res) => {
  try {
    const internacionesActivas = await Internacion.findAll({
      where: { estado: 'Activa' }, 
      include: [
        { model: Paciente, as: 'Paciente' },
        { 
          model: Cama, as: 'Cama',
          include: [{ model: Habitacion, as: 'Habitacion' }]
        },
        { model: SignosVitales } 
      ],
      order: [['id_internacion', 'DESC']]
    });

    res.render('enfermeria/panel_internados', { pacientes: internacionesActivas });
  } catch (error) {
    console.error('Error al cargar panel de enfermería:', error);
    res.status(500).json({ error: 'Error al cargar los pacientes internados' });
  }
};

// Detalle para evaluación
exports.detallePaciente = async (req, res) => {
  try {
    const { id_internacion } = req.params;

    const internacion = await Internacion.findByPk(id_internacion, {
      include: [
        { 
          model: Paciente, 
          as: 'Paciente',
          include: [
            {
              model: PacienteAlergia,
              as: 'AlergiasPaciente',
              include: [{ model: Alergia, as: 'Alergia' }]
            }
          ]
        },
        { model: HistorialMedico },
        { model: SignosVitales, include: [{ model: Enfermero }] },
        { model: CuidadosEnfermeria, include: [{ model: Enfermero }] },
        { 
          model: Tratamiento,
          include: [
            { model: Medico },
            { model: AdministracionTratamiento, as: 'Administraciones', include: [{ model: Enfermero }] }
          ]
        },
        {
          model: AdministracionTratamiento,
          as: 'AdministracionesTratamiento',
          include: [
            { model: Enfermero },
            { model: Tratamiento }
          ]
        }
      ],
      order: [
        [SignosVitales, 'fecha_hora', 'DESC'],
        [HistorialMedico, 'fecha', 'DESC'],
        [CuidadosEnfermeria, 'fecha', 'DESC'],
        [Tratamiento, 'fecha_indicacion', 'DESC'],
        [{ model: AdministracionTratamiento, as: 'AdministracionesTratamiento' }, 'fecha_hora', 'DESC']
      ]
    });

    if (!internacion) {
      return res.status(404).json({ error: 'Internación no encontrada.' });
    }

    const [catalogoAlergias, enfermeros, idEnfermeroActivo] = await Promise.all([
      Alergia.findAll({ order: [['nombre', 'ASC']] }),
      Enfermero.findAll(),
      resolverIdEnfermeroSesion(req, res)
    ]);

    const mapaEnfermeros = {};
    enfermeros.forEach((e) => {
      mapaEnfermeros[e.id_enfermero] = `${e.nombre} ${e.apellido}`;
    });

    res.render('enfermeria/detalle_evaluacion', { 
      internacion,
      catalogoAlergias,
      mapaEnfermeros,
      idEnfermeroActivo
    });
  } catch (error) {
    console.error('Error al obtener detalle:', error);
    res.status(500).json({ error: 'Error al cargar el detalle' });
  }
};

// Registrar ejecución / administración de una indicación médica
exports.registrarAdministracionTratamiento = async (req, res) => {
  try {
    const { id_tratamiento, id_internacion, estado, observaciones } = req.body;
    const idEnfermeroReal = await resolverIdEnfermero(req, res);

    if (!id_tratamiento || !id_internacion || !idEnfermeroReal) {
      return res.status(400).json({ error: 'Faltan datos obligatorios para registrar la administración.' });
    }

    const internacion = await Internacion.findByPk(id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'La internación ya no se encuentra activa.' });
    }

    const tratamiento = await Tratamiento.findByPk(id_tratamiento);
    if (!tratamiento) {
      return res.status(404).json({ error: 'La indicación médica no existe.' });
    }

    const estadosPermitidos = ['Administrado', 'Rechazado por paciente', 'Suspendido / No aplicado'];
    const estadoFinal = estadosPermitidos.includes(estado) ? estado : 'Administrado';

    const registro = await AdministracionTratamiento.create({
      id_tratamiento,
      id_internacion,
      id_enfermero: idEnfermeroReal,
      fecha_hora: new Date(),
      estado: estadoFinal,
      observaciones: observaciones && observaciones.trim() ? observaciones.trim() : null
    });

    return res.status(200).json({
      mensaje: `Tarea registrada como "${estadoFinal}" correctamente.`,
      administracion: registro
    });
  } catch (error) {
    console.error('Error al registrar administración de tratamiento:', error);
    return res.status(500).json({ error: 'Error interno al registrar la administración.' });
  }
};

// Eliminar registro de administración cargado por error (solo el autor o admin)
exports.eliminarAdministracionTratamiento = async (req, res) => {
  try {
    const { id } = req.params;
    const registro = await AdministracionTratamiento.findByPk(id);

    if (!registro) {
      return res.status(404).json({ error: 'El registro de administración no existe o ya fue eliminado.' });
    }

    const internacion = await Internacion.findByPk(registro.id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'No se pueden eliminar registros de una internación finalizada o inactiva.' });
    }

    const autorizado = await puedeEliminarRegistro(req, res, registro.id_enfermero);
    if (!autorizado) {
      return res.status(403).json({
        error: 'Acceso denegado: solo el enfermero/a que registró esta administración puede eliminarla.'
      });
    }

    await registro.destroy();

    return res.status(200).json({
      mensaje: 'Registro de administración eliminado correctamente.'
    });
  } catch (error) {
    console.error('Error al eliminar administración de tratamiento:', error);
    return res.status(500).json({ error: 'Error interno al eliminar el registro.' });
  }
};

// Registrar o actualizar Alergia del Paciente 
exports.guardarAlergiaPaciente = async (req, res) => {
  try {
    const { id_paciente, id_alergia, severidad, observaciones } = req.body;

    if (!id_paciente || !id_alergia) {
      return res.status(400).json({ error: 'Debe seleccionar una alergia válida.' });
    }

    const existente = await PacienteAlergia.findOne({
      where: { id_paciente, id_alergia }
    });

    if (existente) {
      await existente.update({
        severidad: severidad || 'Moderada',
        observaciones: observaciones || null,
        fecha_registro: new Date()
      });
    } else {
      await PacienteAlergia.create({
        id_paciente,
        id_alergia,
        severidad: severidad || 'Moderada',
        observaciones: observaciones || null,
        fecha_registro: new Date()
      });
    }

    res.status(200).json({ mensaje: 'Alergia registrada correctamente en la ficha del paciente.' });
  } catch (error) {
    console.error('Error al guardar alergia del paciente:', error);
    res.status(500).json({ error: 'Error al registrar la alergia.' });
  }
};

// Eliminar Alergia cargada por error
exports.eliminarAlergiaPaciente = async (req, res) => {
  try {
    const { id_paciente, id_alergia } = req.params;

    const registro = await PacienteAlergia.findOne({
      where: { id_paciente, id_alergia }
    });

    if (!registro) {
      return res.status(404).json({ error: 'El registro de alergia no existe o ya fue eliminado.' });
    }

    await registro.destroy();

    return res.status(200).json({
      mensaje: 'Alergia eliminada correctamente de la ficha del paciente.'
    });
  } catch (error) {
    console.error('Error al eliminar alergia del paciente:', error);
    return res.status(500).json({ error: 'Error interno al eliminar la alergia.' });
  }
};

// Historial Médico / Evaluación de Enfermería
exports.guardarHistorial = async (req, res) => {
  try {
    const { 
      id_internacion, id_paciente, enfermedades_previas, 
      cirugias, alergias, medicamentos_actuales, antecedentes_familiares,
      motivo_internacion, sintomas_principales
    } = req.body;
    const idEnfermeroReal = await resolverIdEnfermero(req, res);

    if (!id_internacion || !id_paciente || !idEnfermeroReal) {
      return res.status(400).json({ error: 'Faltan datos obligatorios.' });
    }

    const internacion = await Internacion.findByPk(id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'La internación ya no se encuentra activa.' });
    }

    const nuevoHistorial = await HistorialMedico.create({
      id_internacion,
      id_paciente, 
      id_enfermero: idEnfermeroReal,
      enfermedades_previas,
      cirugias,
      alergias,
      medicamentos_actuales,
      antecedentes_familiares,
      motivo_internacion,
      sintomas_principales,
      fecha: new Date(), 
      diagnostico: null,  
      id_medico: null     
    });

    res.status(200).json({ 
      mensaje: 'Evaluación e historial de enfermería registrados correctamente.',
      historial: nuevoHistorial
    });
  } catch (error) {
    console.error('Error al guardar historial:', error);
    res.status(500).json({ error: 'Error al registrar el historial médico' });
  }
};

// Editar Historial Médico / Evaluación de Enfermería cargada por error (solo el autor o admin)
exports.editarHistorial = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      motivo_internacion,
      sintomas_principales,
      enfermedades_previas,
      medicamentos_actuales,
      cirugias,
      antecedentes_familiares
    } = req.body;

    if (!motivo_internacion || !motivo_internacion.trim() || !sintomas_principales || !sintomas_principales.trim()) {
      return res.status(400).json({ error: 'El motivo y los síntomas principales son obligatorios.' });
    }

    const historial = await HistorialMedico.findByPk(id);
    if (!historial) {
      return res.status(404).json({ error: 'El registro de evaluación no existe o ya fue eliminado.' });
    }

    const internacion = await Internacion.findByPk(historial.id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'No se pueden editar registros de una internación finalizada o inactiva.' });
    }

    const autorizado = await puedeEliminarRegistro(req, res, historial.id_enfermero);
    if (!autorizado) {
      return res.status(403).json({
        error: 'Acceso denegado: solo el enfermero/a que cargó esta valoración puede editarla.'
      });
    }

    await historial.update({
      motivo_internacion: motivo_internacion.trim(),
      sintomas_principales: sintomas_principales.trim(),
      enfermedades_previas: enfermedades_previas ? enfermedades_previas.trim() : '',
      medicamentos_actuales: medicamentos_actuales ? medicamentos_actuales.trim() : '',
      cirugias: cirugias ? cirugias.trim() : '',
      antecedentes_familiares: antecedentes_familiares ? antecedentes_familiares.trim() : ''
    });

    return res.status(200).json({
      mensaje: 'Evaluación de enfermería actualizada correctamente.',
      historial
    });
  } catch (error) {
    console.error('Error al editar historial médico:', error);
    return res.status(500).json({ error: 'Error interno al editar la evaluación.' });
  }
};

// Eliminar Historial Médico cargado por error (solo el autor o admin)
exports.eliminarHistorial = async (req, res) => {
  try {
    const { id } = req.params;
    const historial = await HistorialMedico.findByPk(id);

    if (!historial) {
      return res.status(404).json({ error: 'El registro de evaluación no existe o ya fue eliminado.' });
    }

    const internacion = await Internacion.findByPk(historial.id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'No se pueden eliminar registros de una internación finalizada o inactiva.' });
    }

    const autorizado = await puedeEliminarRegistro(req, res, historial.id_enfermero);
    if (!autorizado) {
      return res.status(403).json({
        error: 'Acceso denegado: solo el enfermero/a que cargó esta valoración puede eliminarla.'
      });
    }

    await historial.destroy();

    return res.status(200).json({
      mensaje: 'Evaluación eliminada correctamente.'
    });
  } catch (error) {
    console.error('Error al eliminar historial médico:', error);
    return res.status(500).json({ error: 'Error interno al eliminar el registro.' });
  }
};

// Control de Signos Vitales
exports.guardarSignosVitales = async (req, res) => {
  try {
    const { 
      id_internacion, id_paciente, presion_arterial, 
      frecuencia_cardiaca, frecuencia_respiratoria, temperatura, 
      aspecto_general 
    } = req.body;
    const idEnfermeroReal = await resolverIdEnfermero(req, res);

    if (!id_internacion || !idEnfermeroReal) {
      return res.status(400).json({ error: 'Faltan datos obligatorios.' });
    }

    const internacion = await Internacion.findByPk(id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'La internación ya no se encuentra activa.' });
    }

    const regexPresion = /^\d{2,3}\/\d{2,3}$/;
    if (!presion_arterial || !regexPresion.test(presion_arterial.trim())) {
      return res.status(400).json({ error: 'La presión arterial debe tener formato Ej: 120/80.' });
    }

    const temp = parseFloat(temperatura);
    const fc = parseInt(frecuencia_cardiaca, 10);
    const fr = parseInt(frecuencia_respiratoria, 10);

    if (isNaN(temp) || temp < 30 || temp > 45) {
      return res.status(400).json({ error: 'La temperatura debe estar entre 30 °C y 45 °C.' });
    }
    if (isNaN(fc) || fc < 20 || fc > 250) {
      return res.status(400).json({ error: 'La frecuencia cardíaca debe estar entre 20 y 250 lpm.' });
    }
    if (isNaN(fr) || fr < 5 || fr > 80) {
      return res.status(400).json({ error: 'La frecuencia respiratoria debe estar entre 5 y 80 rpm.' });
    }

    const nuevosSignos = await SignosVitales.create({
      id_internacion,
      id_paciente, 
      id_enfermero: idEnfermeroReal,
      presion_arterial: presion_arterial.trim(),
      frecuencia_cardiaca: fc,
      frecuencia_respiratoria: fr,
      temperatura: temp,
      aspecto_general,
      fecha_hora: new Date() 
    });

    res.status(200).json({ 
      mensaje: 'Control de signos vitales registrado correctamente.',
      signos: nuevosSignos
    });
  } catch (error) {
    console.error('Error al guardar signos vitales:', error);
    res.status(500).json({ error: 'Error al registrar los signos vitales' });
  }
};

// Eliminar Signos Vitales cargados por error (solo el autor o admin)
exports.eliminarSignosVitales = async (req, res) => {
  try {
    const { id } = req.params;
    const signos = await SignosVitales.findByPk(id);

    if (!signos) {
      return res.status(404).json({ error: 'El registro de signos vitales no existe o ya fue eliminado.' });
    }

    const internacion = await Internacion.findByPk(signos.id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'No se pueden eliminar registros de una internación finalizada o inactiva.' });
    }

    const autorizado = await puedeEliminarRegistro(req, res, signos.id_enfermero);
    if (!autorizado) {
      return res.status(403).json({
        error: 'Acceso denegado: solo el enfermero/a que registró estos signos vitales puede eliminarlos.'
      });
    }

    await signos.destroy();

    return res.status(200).json({
      mensaje: 'Control de signos vitales eliminado correctamente.'
    });
  } catch (error) {
    console.error('Error al eliminar signos vitales:', error);
    return res.status(500).json({ error: 'Error interno al eliminar los signos vitales.' });
  }
};

// Plan de Cuidados Clinicos
exports.guardarPlanCuidados = async (req, res) => {
  try {
    const { 
      id_internacion, id_paciente, plan_cuidados, 
      intervenciones, medicamentos_administrados, observaciones 
    } = req.body;
    const idEnfermeroReal = await resolverIdEnfermero(req, res);

    if (!id_internacion || !id_paciente || !idEnfermeroReal || !plan_cuidados || !plan_cuidados.trim()) {
      return res.status(400).json({ error: 'Faltan datos obligatorios.' });
    }

    const internacion = await Internacion.findByPk(id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'La internación ya no se encuentra activa.' });
    }

    const nuevoCuidado = await CuidadosEnfermeria.create({
      id_internacion,
      id_paciente,
      id_enfermero: idEnfermeroReal,
      plan_cuidados: plan_cuidados.trim(),
      intervenciones,
      medicamentos_administrados,
      observaciones,
      fecha: new Date()
    });

    res.status(200).json({ 
      mensaje: 'Plan de cuidados registrado exitosamente.',
      cuidado: nuevoCuidado
    });
  } catch (error) {
    console.error('Error al guardar plan de cuidados:', error);
    res.status(500).json({ error: 'Error al registrar el plan de cuidados' });
  }
};

// Eliminar Plan de Cuidados cargado por error (solo el autor o admin)
exports.eliminarPlanCuidados = async (req, res) => {
  try {
    const { id } = req.params;
    const cuidado = await CuidadosEnfermeria.findByPk(id);

    if (!cuidado) {
      return res.status(404).json({ error: 'El registro de cuidados no existe o ya fue eliminado.' });
    }

    const internacion = await Internacion.findByPk(cuidado.id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'No se pueden eliminar registros de una internación finalizada o inactiva.' });
    }

    const autorizado = await puedeEliminarRegistro(req, res, cuidado.id_enfermero);
    if (!autorizado) {
      return res.status(403).json({
        error: 'Acceso denegado: solo el enfermero/a que registró este cuidado puede eliminarlo.'
      });
    }

    await cuidado.destroy();

    return res.status(200).json({
      mensaje: 'Registro de cuidados eliminado correctamente.'
    });
  } catch (error) {
    console.error('Error al eliminar plan de cuidados:', error);
    return res.status(500).json({ error: 'Error interno al eliminar el cuidado de enfermería.' });
  }
};

// Helper interno para obtener enfermeros junto con su usuario de acceso asociado id rol 3
const obtenerDatosGestionEnfermero = async () => {
  const [enfermerosRaw, usuariosEnfermeros] = await Promise.all([
    Enfermero.findAll({ order: [['id_enfermero', 'DESC']] }),
    Usuario.findAll({ where: { id_rol: 3 } })
  ]);

  const enfermeros = enfermerosRaw.map((e) => {
    const nombreEsperado = `enf. ${e.nombre.trim()} ${e.apellido.trim()}`.toLowerCase();
    const usuarioAsociado = usuariosEnfermeros.find(
      (u) => u.nombre && u.nombre.trim().toLowerCase() === nombreEsperado
    );

    return {
      ...e.dataValues,
      id_usuario: usuarioAsociado ? usuarioAsociado.id_usuario : null,
      email: usuarioAsociado ? usuarioAsociado.email : ''
    };
  });

  return enfermeros;
};

// Helper interno para recargar la vista con mensaje de error
const renderizarConError = async (res, errorMsg) => {
  const enfermeros = await obtenerDatosGestionEnfermero();
  return res.render('enfermeria/gestionEnfermero', { enfermeros, errorMsg });
};

// Renderizar panel principal del Admin
exports.getGestionEnfermero = async (req, res) => {
  try {
    const enfermeros = await obtenerDatosGestionEnfermero();

    res.render('enfermeria/gestionEnfermero', { 
      enfermeros,
      success: req.query.success === '1'
    });
  } catch (error) {
    console.error('Error al obtener la gestión de enfermeros:', error);
    res.status(500).send('Error al cargar el panel de administración de enfermeros.');
  }
};

// Procesar la creación de un nuevo Enfermero y su Usuario de acceso
exports.crearEnfermero = async (req, res) => {
  const t = await sequelize.transaction();

  try {
    const { nombre, apellido, dni, nro_matricula, email, password } = req.body;

    if (!nombre || !apellido || !dni || !nro_matricula || !email || !password) {
      await t.rollback();
      return renderizarConError(res, 'Todos los campos profesionales y credenciales de acceso son obligatorios.');
    }

    const emailLimpio = email.trim().toLowerCase();
    const dniLimpio = dni.trim();
    const matriculaLimpia = nro_matricula.trim();

    const [existeMatricula, existeDni, existeEmail] = await Promise.all([
      Enfermero.findOne({ where: { nro_matricula: matriculaLimpia }, transaction: t }),
      Enfermero.findOne({ where: { dni: dniLimpio }, transaction: t }),
      Usuario.findOne({ where: { email: emailLimpio }, transaction: t })
    ]);

    if (existeMatricula) {
      await t.rollback();
      return renderizarConError(res, `La matrícula '${matriculaLimpia}' ya está registrada por otro enfermero.`);
    }

    if (existeDni) {
      await t.rollback();
      return renderizarConError(res, `El DNI '${dniLimpio}' ya pertenece a un enfermero del sistema.`);
    }

    if (existeEmail) {
      await t.rollback();
      return renderizarConError(res, `El correo '${emailLimpio}' ya está registrado por otro usuario.`);
    }

    // Crear registro profesional en tabla enfermero
    await Enfermero.create({
      nombre: nombre.trim(),
      apellido: apellido.trim(),
      dni: dniLimpio, 
      nro_matricula: matriculaLimpia,
      estado: 'Activo'
    }, { transaction: t });

    // Buscar rol enfermero encriptar contraseña
    const rolEnfermero = await Rol.findOne({ where: { nombre: 'enfermero' }, transaction: t });
    const passwordHash = await bcrypt.hash(password.trim(), 10);

    // Crear usuario de acceso en tabla usuarios
    await Usuario.create({
      nombre: `Enf. ${nombre.trim()} ${apellido.trim()}`,
      email: emailLimpio,
      password: passwordHash,
      id_rol: rolEnfermero ? rolEnfermero.id_rol : 3
    }, { transaction: t });

    await t.commit();
    res.redirect('/enfermeria/GestionEnfermero?success=1');
  } catch (error) {
    await t.rollback();
    console.error('Error al guardar el nuevo enfermero y usuario:', error);
    res.status(500).send('Error interno del servidor al crear el enfermero.');
  }
};

// Procesar la edición de un Enfermero existente y sus credenciales de acceso
exports.editarEnfermero = async (req, res) => {
  const t = await sequelize.transaction();

  try {
    const {
      id_enfermero, id_usuario, nombre, apellido,
      dni, nro_matricula, email, password
    } = req.body;

    const dniLimpio = dni.trim();
    const matriculaLimpia = nro_matricula.trim();
    const emailLimpio = email ? email.trim().toLowerCase() : '';
    const passwordLimpia = password ? password.trim() : '';

    const [dniRepetido, matriculaRepetida] = await Promise.all([
      Enfermero.findOne({ where: { dni: dniLimpio, id_enfermero: { [Op.ne]: id_enfermero } }, transaction: t }),
      Enfermero.findOne({ where: { nro_matricula: matriculaLimpia, id_enfermero: { [Op.ne]: id_enfermero } }, transaction: t })
    ]);

    if (dniRepetido) {
      await t.rollback();
      return renderizarConError(res, `El DNI '${dniLimpio}' ya está registrado por otro enfermero.`);
    }

    if (matriculaRepetida) {
      await t.rollback();
      return renderizarConError(res, `La matrícula '${matriculaLimpia}' ya pertenece a otro enfermero.`);
    }

    // Validar que el correo no este en uso por otro usuario
    if (emailLimpio) {
      const filtroEmail = id_usuario
        ? { email: emailLimpio, id_usuario: { [Op.ne]: id_usuario } }
        : { email: emailLimpio };

      const emailRepetido = await Usuario.findOne({ where: filtroEmail, transaction: t });
      if (emailRepetido) {
        await t.rollback();
        return renderizarConError(res, `El correo '${emailLimpio}' ya está en uso por otro usuario.`);
      }
    }

    await Enfermero.update({
      nombre: nombre.trim(),
      apellido: apellido.trim(),
      dni: dniLimpio,
      nro_matricula: matriculaLimpia
    }, {
      where: { id_enfermero },
      transaction: t
    });

    // Actualizar usuario existente o crearlo si el enfermero antiguo aun no tenia cuenta
    if (id_usuario) {
      const datosUsuario = {
        nombre: `Enf. ${nombre.trim()} ${apellido.trim()}`,
        ...(emailLimpio && { email: emailLimpio })
      };

      if (passwordLimpia) {
        if (passwordLimpia.length < 6) {
          await t.rollback();
          return renderizarConError(res, 'La nueva contraseña debe tener al menos 6 caracteres.');
        }
        datosUsuario.password = await bcrypt.hash(passwordLimpia, 10);
      }

      await Usuario.update(datosUsuario, { where: { id_usuario }, transaction: t });
    } else if (emailLimpio) {
      if (passwordLimpia.length < 6) {
        await t.rollback();
        return renderizarConError(res, 'Para habilitar el acceso a un enfermero existente debés ingresar una contraseña de al menos 6 caracteres.');
      }

      const rolEnfermero = await Rol.findOne({ where: { nombre: 'enfermero' }, transaction: t });
      const passwordHash = await bcrypt.hash(passwordLimpia, 10);

      await Usuario.create({
        nombre: `Enf. ${nombre.trim()} ${apellido.trim()}`,
        email: emailLimpio,
        password: passwordHash,
        id_rol: rolEnfermero ? rolEnfermero.id_rol : 3
      }, { transaction: t });
    }

    await t.commit();
    res.redirect('/enfermeria/GestionEnfermero?success=1');
  } catch (error) {
    await t.rollback();
    console.error('Error al actualizar enfermero y credenciales:', error);
    res.status(500).send('Error interno al editar el enfermero.');
  }
};

// Cambiar el estado 
exports.cambiarEstadoEnfermero = async (req, res) => {
  try {
    const { id_enfermero, nuevo_estado } = req.body;

    if (!['Activo', 'Inactivo'].includes(nuevo_estado)) {
      return res.status(400).send('Estado no válido.');
    }

    await Enfermero.update(
      { estado: nuevo_estado },
      { where: { id_enfermero } }
    );

    res.redirect('/enfermeria/GestionEnfermero?success=1');
  } catch (error) {
    console.error('Error al cambiar estado del enfermero:', error);
    res.status(500).send('Error interno al procesar el estado del profesional.');
  }
};