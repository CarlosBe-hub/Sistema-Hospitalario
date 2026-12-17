const bcrypt = require('bcrypt');
const { 
  sequelize, Internacion, Paciente, Diagnostico, Tratamiento, 
  AltaMedica, SignosVitales, Cama, Habitacion, Medico, Enfermero,
  Especializacion, Guardia, Alergia, PacienteAlergia, Admision,
  HistorialMedico, CuidadosEnfermeria, Usuario, Rol
} = require('../models');
const { Op } = require('sequelize');

// Helper estricto devuelve el id_medico asociado a la sesión actual 
const resolverIdMedicoSesion = async (req, res) => {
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

  const nombreLimpio = nombreUsuario.replace(/^dr(a)?\.\s*/i, '').trim().toLowerCase();
  if (!nombreLimpio) return null;

  const medicos = await Medico.findAll();
  const medicoMatch = medicos.find(
    (m) => `${m.nombre.trim()} ${m.apellido.trim()}`.toLowerCase() === nombreLimpio
  );

  return medicoMatch ? medicoMatch.id_medico : null;
};

// Helper interno para altas clínicas 
const resolverIdMedico = async (req, res) => {
  const idSesion = await resolverIdMedicoSesion(req, res);
  if (idSesion) return idSesion;

  if (req.body.id_medico) {
    return parseInt(req.body.id_medico, 10);
  }

  const medicoDefault = await Medico.findOne({ order: [['id_medico', 'ASC']] });
  return medicoDefault ? medicoDefault.id_medico : 1;
};

// Valida si el usuario actual puede editar o eliminar un registro clínico médico
const puedeEliminarRegistroMedico = async (req, res, idMedicoRegistro) => {
  const userSession = res.locals.user || req.user;
  if (userSession && userSession.rol && userSession.rol.toLowerCase() === 'admin') {
    return true;
  }

  const idMedicoActivo = await resolverIdMedicoSesion(req, res);
  if (!idMedicoActivo || !idMedicoRegistro) {
    return false;
  }

  return Number(idMedicoRegistro) === Number(idMedicoActivo);
};

// Mostrar panel principal con pacientes internados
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
        { model: AltaMedica }
      ],
      order: [['id_internacion', 'DESC']]
    });

    const pacientesEnCama = internacionesActivas.filter(int => !int.AltaMedica);

    res.render('medico/panel_internados', { pacientes: pacientesEnCama });
  } catch (error) {
    console.error('Error al cargar panel médico:', error);
    res.status(500).json({ error: 'Error al cargar los pacientes internados' });
  }
};

// Ver la historia clínica detallada de la internación actual
exports.detallePaciente = async (req, res) => {
  try {
    const { id_internacion } = req.params;

    const [internacion, idMedicoActivo] = await Promise.all([
      Internacion.findByPk(id_internacion, {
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
          { model: SignosVitales, include: [{ model: Enfermero }] }, 
          { model: HistorialMedico },
          { model: CuidadosEnfermeria, include: [{ model: Enfermero }] },
          { model: Diagnostico, include: [{ model: Medico }] },
          { model: Tratamiento, include: [{ model: Medico }] },
          { 
            model: Cama, 
            as: 'Cama',
            include: [{ model: Habitacion, as: 'Habitacion' }]
          }
        ],
        order: [
          [SignosVitales, 'id_signos', 'DESC'],
          [CuidadosEnfermeria, 'fecha', 'DESC'],
          [Diagnostico, 'fecha', 'DESC'], 
          [Tratamiento, 'fecha_indicacion', 'DESC']
        ]
      }),
      resolverIdMedicoSesion(req, res)
    ]);

    if (!internacion) {
      return res.status(404).json({ error: 'Internación no encontrada.' });
    }

    res.render('medico/detalle_clinico', { internacion, idMedicoActivo });
  } catch (error) {
    console.error('Error al obtener detalle del paciente:', error);
    res.status(500).json({ error: 'Error al cargar el detalle clínico' });
  }
};

// Guardar Evaluación Médica y Diagnostico
exports.guardarDiagnostico = async (req, res) => {
  try {
    const { id_internacion, id_paciente, descripcion, pruebas_solicitadas } = req.body;
    const idMedicoReal = await resolverIdMedico(req, res);

    if (!id_internacion || !id_paciente || !idMedicoReal || !descripcion || !descripcion.trim()) {
      return res.status(400).json({ error: 'Faltan datos obligatorios para registrar el diagnóstico.' });
    }

    const internacion = await Internacion.findByPk(id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'La internación no existe o ya no se encuentra activa.' });
    }

    const nuevoDiagnostico = await Diagnostico.create({
      id_internacion,
      id_paciente, 
      id_medico: idMedicoReal,
      descripcion: descripcion.trim(),
      pruebas_solicitadas: pruebas_solicitadas && pruebas_solicitadas.trim() ? pruebas_solicitadas.trim() : 'Ninguna',
      fecha: new Date() 
    });

    res.status(200).json({ 
      mensaje: 'Evaluación médica y diagnóstico registrados correctamente.',
      diagnostico: nuevoDiagnostico
    });
  } catch (error) {
    console.error('Error al guardar diagnóstico:', error);
    res.status(500).json({ error: 'Error al registrar el diagnóstico' });
  }
};

// Editar Evaluación Médica / Diagnóstico cargado por error (solo el autor o admin)
exports.editarDiagnostico = async (req, res) => {
  try {
    const { id } = req.params;
    const { descripcion, pruebas_solicitadas } = req.body;

    if (!descripcion || !descripcion.trim()) {
      return res.status(400).json({ error: 'La descripción del diagnóstico no puede estar vacía.' });
    }

    const diagnostico = await Diagnostico.findByPk(id);
    if (!diagnostico) {
      return res.status(404).json({ error: 'El diagnóstico no existe o ya fue eliminado.' });
    }

    const internacion = await Internacion.findByPk(diagnostico.id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'No se pueden editar registros de una internación finalizada o inactiva.' });
    }

    const autorizado = await puedeEliminarRegistroMedico(req, res, diagnostico.id_medico);
    if (!autorizado) {
      return res.status(403).json({
        error: 'Acceso denegado: solo el médico/a que registró este diagnóstico puede editarlo.'
      });
    }

    await diagnostico.update({
      descripcion: descripcion.trim(),
      pruebas_solicitadas: pruebas_solicitadas && pruebas_solicitadas.trim() ? pruebas_solicitadas.trim() : 'Ninguna'
    });

    return res.status(200).json({
      mensaje: 'Evaluación médica actualizada correctamente.',
      diagnostico
    });
  } catch (error) {
    console.error('Error al editar diagnóstico:', error);
    return res.status(500).json({ error: 'Error interno al editar el diagnóstico.' });
  }
};

// Eliminar Evaluación Médica / Diagnóstico cargado por error (solo el autor o admin)
exports.eliminarDiagnostico = async (req, res) => {
  try {
    const { id } = req.params;
    const diagnostico = await Diagnostico.findByPk(id);

    if (!diagnostico) {
      return res.status(404).json({ error: 'El diagnóstico no existe o ya fue eliminado.' });
    }

    const internacion = await Internacion.findByPk(diagnostico.id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'No se pueden eliminar registros de una internación finalizada o inactiva.' });
    }

    const autorizado = await puedeEliminarRegistroMedico(req, res, diagnostico.id_medico);
    if (!autorizado) {
      return res.status(403).json({
        error: 'Acceso denegado: solo el médico/a que registró este diagnóstico puede eliminarlo.'
      });
    }

    await diagnostico.destroy();

    return res.status(200).json({
      mensaje: 'Evaluación médica eliminada correctamente.'
    });
  } catch (error) {
    console.error('Error al eliminar diagnóstico:', error);
    return res.status(500).json({ error: 'Error interno al eliminar el diagnóstico.' });
  }
};

// Guardar un nuevo Tratamiento 
exports.guardarTratamiento = async (req, res) => {
  try {
    const { 
      id_internacion, terapias_procedimientos, 
      medicamentos_dosis, control_dolor, observaciones_evolucion 
    } = req.body;
    const idMedicoReal = await resolverIdMedico(req, res);

    if (!id_internacion || !idMedicoReal) {
      return res.status(400).json({ error: 'Faltan datos obligatorios para indicar el tratamiento.' });
    }

    const internacion = await Internacion.findByPk(id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'La internación no existe o ya no se encuentra activa.' });
    }

    const nuevoTratamiento = await Tratamiento.create({
      id_internacion,
      id_medico: idMedicoReal,
      terapias_procedimientos: terapias_procedimientos || null,
      medicamentos_dosis: medicamentos_dosis || null,
      control_dolor: control_dolor || null,
      observaciones_evolucion: observaciones_evolucion || null,
      fecha_indicacion: new Date()
    });

    res.status(200).json({ 
      mensaje: 'Indicaciones médicas y tratamiento guardados correctamente.',
      treatment: nuevoTratamiento
    });
  } catch (error) {
    console.error('Error al guardar tratamiento:', error);
    res.status(500).json({ error: 'Error al registrar el tratamiento' });
  }
};

// Eliminar Tratamiento / Indicación Médica cargada por error (solo el autor o admin)
exports.eliminarTratamiento = async (req, res) => {
  try {
    const { id } = req.params;
    const tratamiento = await Tratamiento.findByPk(id);

    if (!tratamiento) {
      return res.status(404).json({ error: 'El tratamiento no existe o ya fue eliminado.' });
    }

    const internacion = await Internacion.findByPk(tratamiento.id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'No se pueden eliminar registros de una internación finalizada o inactiva.' });
    }

    const autorizado = await puedeEliminarRegistroMedico(req, res, tratamiento.id_medico);
    if (!autorizado) {
      return res.status(403).json({
        error: 'Acceso denegado: solo el médico/a que indicó este tratamiento puede eliminarlo.'
      });
    }

    await tratamiento.destroy();

    return res.status(200).json({
      mensaje: 'Tratamiento eliminado correctamente.'
    });
  } catch (error) {
    if (error.name === 'SequelizeForeignKeyConstraintError') {
      return res.status(400).json({
        error: 'No se puede eliminar este tratamiento porque enfermería ya registró administraciones sobre él.'
      });
    }
    console.error('Error al eliminar tratamiento:', error);
    return res.status(500).json({ error: 'Error interno al eliminar el tratamiento.' });
  }
};

// Dar el Alta Hospitalaria
exports.darAlta = async (req, res) => {
  try {
    const { 
      id_internacion, instrucciones_cuidado, 
      recetas_medicas, recomendaciones_seguimiento 
    } = req.body;
    const idMedicoReal = await resolverIdMedico(req, res);

    if (!id_internacion || !idMedicoReal) {
      return res.status(400).json({ error: 'Faltan datos obligatorios para proceder con el alta.' });
    }

    const internacion = await Internacion.findByPk(id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'La internación no existe o ya fue finalizada previamente.' });
    }

    const todasLasInstrucciones = `
      Cuidados: ${instrucciones_cuidado || 'Sin indicaciones particulares'}. 
      Recetas: ${recetas_medicas || 'Ninguna'}. 
      Seguimiento: ${recomendaciones_seguimiento || 'Control por consultorio externo'}.
    `.trim();

    const nuevaAlta = await AltaMedica.create({
      id_internacion,
      id_medico: idMedicoReal,              
      fecha_salida: new Date(), 
      estado: 'Finalizado',     
      instrucciones_cuidados: todasLasInstrucciones
    });

    await internacion.update({
      estado: 'Finalizada',
      fecha_salida: new Date()
    });

    if (internacion.id_cama) {
      const cama = await Cama.findByPk(internacion.id_cama);
      if (cama) {
        await cama.update({ estado: 'para_limpieza' }); 
      }
    }

    const admisionActiva = await Admision.findOne({
      where: {
        id_paciente: internacion.id_paciente,
        estado: { [Op.in]: ['activo', 'Activo'] }
      }
    });
    if (admisionActiva) {
      await admisionActiva.update({ estado: 'Inactivo' });
    }

    res.status(200).json({ 
      mensaje: 'Alta hospitalaria procesada exitosamente. La cama ahora debe ser higienizada.',
      alta: nuevaAlta
    });
  } catch (error) {
    console.error('Error al dar de alta:', error);
    res.status(500).json({ error: 'Error al procesar el alta médica' });
  }
};

// Mostrar listado de internaciones finalizadas
exports.vistaHistorial = async (req, res) => {
  try {
    const historiales = await Internacion.findAll({
      where: { estado: 'Finalizada' },
      include: [
        { model: Paciente, as: 'Paciente' },
        { model: AltaMedica }
      ],
      order: [['fecha_salida', 'DESC']]
    });

    res.render('medico/historial_listado', { historiales });
  } catch (error) {
    console.error('Error al cargar el historial médico:', error);
    res.status(500).send('Error interno al cargar el historial.');
  }
};

// Ver el reporte clinico cerrado y completo de una internacion pasada
exports.detalleHistorial = async (req, res) => {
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
        { 
          model: AltaMedica,
          include: [{ model: Medico }]
        },
        { model: SignosVitales, include: [{ model: Enfermero }] },
        { model: HistorialMedico },
        { model: CuidadosEnfermeria, include: [{ model: Enfermero }] },
        { model: Diagnostico, include: [{ model: Medico }] },
        { model: Tratamiento, include: [{ model: Medico }] },
        { 
          model: Cama, as: 'Cama',
          include: [{ model: Habitacion, as: 'Habitacion' }]
        }
      ],
      order: [
        [SignosVitales, 'fecha_hora', 'ASC'], 
        [CuidadosEnfermeria, 'fecha', 'ASC'],
        [Diagnostico, 'fecha', 'ASC'],
        [Tratamiento, 'fecha_indicacion', 'ASC']
      ]
    });

    if (!internacion) {
      return res.status(404).send('Historial clínico no encontrado.');
    }

    res.render('medico/historial_detalle', { internacion });
  } catch (error) {
    console.error('Error al obtener el detalle del historial:', error);
    res.status(500).send('Error al cargar la historia clínica retrospectiva.');
  }
};

// Helper interno para obtener medicos 
const obtenerDatosGestionMedico = async () => {
  const [medicosRaw, especializaciones, guardias, usuariosMedicos] = await Promise.all([
    Medico.findAll({
      include: [{ model: Guardia, as: 'guardia' }],
      order: [['id_medico', 'DESC']]
    }),
    Especializacion.findAll({ order: [['nombre', 'ASC']] }),
    Guardia.findAll({ order: [['nombre_guardia', 'ASC']] }),
    Usuario.findAll({ where: { id_rol: 2 } })
  ]);

  const medicos = medicosRaw.map((m) => {
    const nombreEsperado = `dr. ${m.nombre.trim()} ${m.apellido.trim()}`.toLowerCase();
    const usuarioAsociado = usuariosMedicos.find(
      (u) => u.nombre && u.nombre.trim().toLowerCase() === nombreEsperado
    );

    return {
      ...m.dataValues,
      guardia: m.guardia,
      id_usuario: usuarioAsociado ? usuarioAsociado.id_usuario : null,
      email: usuarioAsociado ? usuarioAsociado.email : ''
    };
  });

  return { medicos, especializaciones, guardias };
};

// Helper interno para recargar la vista con mensaje de error
const renderizarConError = async (res, errorMsg) => {
  const { medicos, especializaciones, guardias } = await obtenerDatosGestionMedico();
  return res.render('medico/gestionMedico', { medicos, especializaciones, guardias, errorMsg });
};

exports.getGestionMedico = async (req, res) => {
  try {
    const { medicos, especializaciones, guardias } = await obtenerDatosGestionMedico();

    res.render('medico/gestionMedico', { 
      medicos, 
      especializaciones,
      guardias, 
      success: req.query.success === '1'
    });
  } catch (error) {
    console.error("Error al cargar la gestión de médicos:", error);
    res.status(500).send("Error del servidor");
  }
};

// Procesar la creacion de un nuevo medico y su usuario de acceso
exports.crearMedico = async (req, res) => {
  const t = await sequelize.transaction();

  try {
    const {
      nombre, apellido, dni, nro_matricula,
      id_especializacion, id_guardia, email, password
    } = req.body;

    if (!nombre || !apellido || !dni || !nro_matricula || !email || !password) {
      await t.rollback();
      return renderizarConError(res, 'Todos los campos profesionales y credenciales de acceso son obligatorios.');
    }

    const emailLimpio = email.trim().toLowerCase();
    const dniLimpio = dni.trim();
    const matriculaLimpia = nro_matricula.trim();

    const [existeMatricula, existeDni, existeEmail] = await Promise.all([
      Medico.findOne({ where: { nro_matricula: matriculaLimpia }, transaction: t }),
      Medico.findOne({ where: { dni: dniLimpio }, transaction: t }),
      Usuario.findOne({ where: { email: emailLimpio }, transaction: t })
    ]);

    if (existeMatricula) {
      await t.rollback();
      return renderizarConError(res, `La matrícula '${matriculaLimpia}' ya está registrada por otro médico.`);
    }

    if (existeDni) {
      await t.rollback();
      return renderizarConError(res, `El DNI '${dniLimpio}' ya pertenece a un médico del sistema.`);
    }

    if (existeEmail) {
      await t.rollback();
      return renderizarConError(res, `El correo '${emailLimpio}' ya está registrado por otro usuario.`);
    }

    // Obtener el nombre textual de la especialización seleccionada
    let nombreEspecialidad = req.body.especializacion || 'General';
    if (id_especializacion) {
      const espObj = await Especializacion.findByPk(parseInt(id_especializacion, 10), { transaction: t });
      if (espObj) nombreEspecialidad = espObj.nombre;
    }

    // Crear registro profesional en tabla medico
    await Medico.create({
      nombre: nombre.trim(),
      apellido: apellido.trim(),
      dni: dniLimpio, 
      nro_matricula: matriculaLimpia,
      especializacion: nombreEspecialidad,
      id_especializacion: id_especializacion ? parseInt(id_especializacion, 10) : null,
      id_guardia: id_guardia ? parseInt(id_guardia, 10) : null,
      estado: 'Activo'
    }, { transaction: t });

    // Buscar rol medico y encriptar contraseña
    const rolMedico = await Rol.findOne({ where: { nombre: 'medico' }, transaction: t });
    const passwordHash = await bcrypt.hash(password.trim(), 10);

    // Crear usuario de acceso en tabla usuarios
    await Usuario.create({
      nombre: `Dr. ${nombre.trim()} ${apellido.trim()}`,
      email: emailLimpio,
      password: passwordHash,
      id_rol: rolMedico ? rolMedico.id_rol : 2
    }, { transaction: t });

    await t.commit();
    res.redirect('/medico/GestionMedico?success=1');
  } catch (error) {
    await t.rollback();
    console.error('Error al guardar el nuevo médico y usuario:', error);
    res.status(500).send('Error interno del servidor al crear el médico.');
  }
};

// Procesar la edicion de un Medico existente y sus credenciales de acceso
exports.editarMedico = async (req, res) => {
  const t = await sequelize.transaction();

  try {
    const {
      id_medico, id_usuario, nombre, apellido, dni,
      nro_matricula, id_especializacion, id_guardia, email, password
    } = req.body;

    const dniLimpio = dni.trim();
    const matriculaLimpia = nro_matricula.trim();
    const emailLimpio = email ? email.trim().toLowerCase() : '';
    const passwordLimpia = password ? password.trim() : '';

    const [dniRepetido, matriculaRepetida] = await Promise.all([
      Medico.findOne({ where: { dni: dniLimpio, id_medico: { [Op.ne]: id_medico } }, transaction: t }),
      Medico.findOne({ where: { nro_matricula: matriculaLimpia, id_medico: { [Op.ne]: id_medico } }, transaction: t })
    ]);

    if (dniRepetido) {
      await t.rollback();
      return renderizarConError(res, `El DNI '${dniLimpio}' ya está registrado por otro médico.`);
    }

    if (matriculaRepetida) {
      await t.rollback();
      return renderizarConError(res, `La matrícula '${matriculaLimpia}' ya pertenece a otro médico.`);
    }

    // Validar que el correo no este usado por otro usuario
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

    let nombreEspecialidad = undefined;
    if (id_especializacion) {
      const espObj = await Especializacion.findByPk(parseInt(id_especializacion, 10), { transaction: t });
      if (espObj) nombreEspecialidad = espObj.nombre;
    }

    await Medico.update({
      nombre: nombre.trim(),
      apellido: apellido.trim(),
      dni: dniLimpio,
      nro_matricula: matriculaLimpia,
      ...(nombreEspecialidad && { especializacion: nombreEspecialidad }),
      id_especializacion: id_especializacion ? parseInt(id_especializacion, 10) : null,
      id_guardia: id_guardia ? parseInt(id_guardia, 10) : null
    }, {
      where: { id_medico },
      transaction: t
    });

    // Actualizar usuario existente 
    if (id_usuario) {
      const datosUsuario = {
        nombre: `Dr. ${nombre.trim()} ${apellido.trim()}`,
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
        return renderizarConError(res, 'Para habilitar el acceso a un médico existente debés ingresar una contraseña de al menos 6 caracteres.');
      }

      const rolMedico = await Rol.findOne({ where: { nombre: 'medico' }, transaction: t });
      const passwordHash = await bcrypt.hash(passwordLimpia, 10);

      await Usuario.create({
        nombre: `Dr. ${nombre.trim()} ${apellido.trim()}`,
        email: emailLimpio,
        password: passwordHash,
        id_rol: rolMedico ? rolMedico.id_rol : 2
      }, { transaction: t });
    }

    await t.commit();
    res.redirect('/medico/GestionMedico?success=1');
  } catch (error) {
    await t.rollback();
    console.error('Error al actualizar médico y credenciales:', error);
    res.status(500).send('Error interno al editar el médico.');
  }
};

// Cambiar el estado 
exports.cambiarEstadoMedico = async (req, res) => {
  try {
    const { id_medico, nuevo_estado } = req.body;

    if (!['Activo', 'Inactivo'].includes(nuevo_estado)) {
      return res.status(400).send('Estado no válido.');
    }

    await Medico.update(
      { estado: nuevo_estado },
      { where: { id_medico } }
    );

    res.redirect('/medico/GestionMedico?success=1');
  } catch (error) {
    console.error('Error al cambiar estado del médico:', error);
    res.status(500).send('Error interno al procesar la baja/restauración del profesional.');
  }
};