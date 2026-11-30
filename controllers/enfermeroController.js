const { 
  Internacion, Paciente, SignosVitales, HistorialMedico, 
  CuidadosEnfermeria, Cama, Habitacion, Enfermero,
  Tratamiento, Medico, Alergia, PacienteAlergia
} = require('../models');
const { Op } = require('sequelize');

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
        { model: SignosVitales },
        { model: CuidadosEnfermeria },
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
      id_internacion, id_paciente, id_enfermero, enfermedades_previas, 
      cirugias, alergias, medicamentos_actuales, antecedentes_familiares,
      motivo_internacion, sintomas_principales
    } = req.body;

    if (!id_internacion || !id_paciente || !id_enfermero) {
      return res.status(400).json({ error: 'Faltan datos obligatorios.' });
    }

    const internacion = await Internacion.findByPk(id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'La internación ya no se encuentra activa.' });
    }

    const nuevoHistorial = await HistorialMedico.create({
      id_internacion,
      id_paciente, 
      id_enfermero,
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
      id_internacion, id_paciente, id_enfermero, presion_arterial, 
      frecuencia_cardiaca, frecuencia_respiratoria, temperatura, 
      aspecto_general 
    } = req.body;

    if (!id_internacion || !id_enfermero) {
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
      id_enfermero,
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

// Plan de Cuidados Clínicos
exports.guardarPlanCuidados = async (req, res) => {
  try {
    const { 
      id_internacion, id_paciente, id_enfermero, plan_cuidados, 
      intervenciones, medicamentos_administrados, observaciones 
    } = req.body;

    if (!id_internacion || !id_paciente || !id_enfermero || !plan_cuidados || !plan_cuidados.trim()) {
      return res.status(400).json({ error: 'Faltan datos obligatorios.' });
    }

    const internacion = await Internacion.findByPk(id_internacion);
    if (!internacion || internacion.estado !== 'Activa') {
      return res.status(400).json({ error: 'La internación ya no se encuentra activa.' });
    }

    const nuevoCuidado = await CuidadosEnfermeria.create({
      id_internacion,
      id_paciente,
      id_enfermero,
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

// Renderizar panel principal del Admin
exports.getGestionEnfermero = async (req, res) => {
  try {
    const enfermeros = await Enfermero.findAll({
      order: [['id_enfermero', 'DESC']]
    });

    res.render('enfermeria/gestionEnfermero', { 
      enfermeros,
      success: req.query.success === '1'
    });
  } catch (error) {
    console.error('Error al obtener la gestión de enfermeros:', error);
    res.status(500).send('Error al cargar el panel de administración de enfermeros.');
  }
};

// Procesar la creación de un nuevo Enfermero 
exports.crearEnfermero = async (req, res) => {
  try {
    const { nombre, apellido, dni, nro_matricula } = req.body;

    const existeMatricula = await Enfermero.findOne({ where: { nro_matricula } });
    if (existeMatricula) {
      const enfermeros = await Enfermero.findAll({ order: [['id_enfermero', 'DESC']] });
      return res.render('enfermeria/gestionEnfermero', {
        enfermeros,
        errorMsg: `La matrícula '${nro_matricula}' ya está registrada por otro enfermero.`
      });
    }

    const existeDni = await Enfermero.findOne({ where: { dni } });
    if (existeDni) {
      const enfermeros = await Enfermero.findAll({ order: [['id_enfermero', 'DESC']] });
      return res.render('enfermeria/gestionEnfermero', {
        enfermeros,
        errorMsg: `El DNI '${dni}' ya pertenece a un enfermero del sistema.`
      });
    }

    await Enfermero.create({
      nombre,
      apellido,
      dni, 
      nro_matricula,
      estado: 'Activo'
    });

    res.redirect('/enfermeria/GestionEnfermero?success=1');
  } catch (error) {
    console.error('Error al guardar el nuevo enfermero:', error);
    res.status(500).send('Error interno del servidor al crear el enfermero.');
  }
};

// Hacer la edición de un Enfermero existente
exports.editarEnfermero = async (req, res) => {
  try {
    const { id_enfermero, nombre, apellido, dni, nro_matricula } = req.body;

    const dniRepetido = await Enfermero.findOne({ 
      where: { dni, id_enfermero: { [Op.ne]: id_enfermero } } 
    });
    if (dniRepetido) {
      const enfermeros = await Enfermero.findAll({ order: [['id_enfermero', 'DESC']] });
      return res.render('enfermeria/gestionEnfermero', {
        enfermeros,
        errorMsg: `El DNI '${dni}' ya está registrado por otro enfermero.`
      });
    }

    const matriculaRepetida = await Enfermero.findOne({ 
      where: { nro_matricula, id_enfermero: { [Op.ne]: id_enfermero } } 
    });
    if (matriculaRepetida) {
      const enfermeros = await Enfermero.findAll({ order: [['id_enfermero', 'DESC']] });
      return res.render('enfermeria/gestionEnfermero', {
        enfermeros,
        errorMsg: `La matrícula '${nro_matricula}' ya pertenece a otro enfermero.`
      });
    }

    await Enfermero.update({
      nombre,
      apellido,
      dni,
      nro_matricula
    }, {
      where: { id_enfermero }
    });

    res.redirect('/enfermeria/GestionEnfermero?success=1');
  } catch (error) {
    console.error('Error al actualizar enfermero:', error);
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