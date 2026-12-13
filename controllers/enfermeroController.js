const bcrypt = require('bcrypt');
const { 
  sequelize, Internacion, Paciente, SignosVitales, HistorialMedico, 
  CuidadosEnfermeria, Cama, Habitacion, Enfermero,
  Tratamiento, Medico, Alergia, PacienteAlergia, Usuario, Rol
} = require('../models');
const { Op } = require('sequelize');

// Helper interno para resolver el id_enfermero real desde la sesión activa
const resolverIdEnfermero = async (req, res) => {
  const userSession = res.locals.user || req.user;
  if (userSession) {
    const idUsuario = userSession.id_usuario || userSession.id;
    let nombreUsuario = userSession.nombre || '';

    if (idUsuario) {
      const usuarioDb = await Usuario.findByPk(idUsuario);
      if (usuarioDb && usuarioDb.nombre) {
        nombreUsuario = usuarioDb.nombre;
      }
    }

    const nombreLimpio = nombreUsuario.replace(/^enf\.\s*/i, '').trim().toLowerCase();
    if (nombreLimpio) {
      const enfermeros = await Enfermero.findAll();
      const enfermeroMatch = enfermeros.find(
        (e) => `${e.nombre.trim()} ${e.apellido.trim()}`.toLowerCase() === nombreLimpio
      );
      if (enfermeroMatch) {
        return enfermeroMatch.id_enfermero;
      }
    }
  }

  if (req.body.id_enfermero) {
    return parseInt(req.body.id_enfermero, 10);
  }

  const enfermeroDefault = await Enfermero.findOne({ order: [['id_enfermero', 'ASC']] });
  return enfermeroDefault ? enfermeroDefault.id_enfermero : 1;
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
          include: [{ model: Medico }]
        }
      ]
    });

    if (!internacion) {
      return res.status(404).json({ error: 'Internación no encontrada.' });
    }

    const catalogoAlergias = await Alergia.findAll({
      order: [['nombre', 'ASC']]
    });

    res.render('enfermeria/detalle_evaluacion', { 
      internacion,
      catalogoAlergias
    });
  } catch (error) {
    console.error('Error al obtener detalle:', error);
    res.status(500).json({ error: 'Error al cargar el detalle' });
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

// Historial Médico Inicial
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
      mensaje: 'Historial médico inicial registrado correctamente.',
      historial: nuevoHistorial
    });
  } catch (error) {
    console.error('Error al guardar historial:', error);
    res.status(500).json({ error: 'Error al registrar el historial médico' });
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
      mensaje: 'Signos vitales registrados correctamente.',
      signos: nuevosSignos
    });
  } catch (error) {
    console.error('Error al guardar signos vitales:', error);
    res.status(500).json({ error: 'Error al registrar los signos vitales' });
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

    res.redirect('/enfermeria/GestionEnfermero');
  } catch (error) {
    console.error('Error al cambiar estado del enfermero:', error);
    res.status(500).send('Error interno al procesar el estado del profesional.');
  }
};