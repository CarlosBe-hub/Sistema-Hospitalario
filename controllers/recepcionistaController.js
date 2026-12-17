const bcrypt = require('bcrypt');
const { sequelize, Recepcionista, Usuario, Rol } = require('../models');
const { Op } = require('sequelize');

const TURNOS_VALIDOS = ['Mañana', 'Tarde', 'Noche'];

// Helper para listar recepcionistas junto con su usuario de acceso
const obtenerDatosGestionRecepcionista = async () => {
  const recepcionistasRaw = await Recepcionista.findAll({
    include: [{
      model: Usuario,
      as: 'usuario',
      attributes: ['id_usuario', 'email', 'nombre']
    }],
    order: [['id_recepcionista', 'DESC']]
  });

  return recepcionistasRaw.map((r) => ({
    ...r.dataValues,
    id_usuario: r.id_usuario || (r.usuario ? r.usuario.id_usuario : null),
    email: r.usuario ? r.usuario.email : ''
  }));
};

// Helper para recargar la vista con mensaje de error
const renderizarConError = async (res, errorMsg) => {
  const recepcionistas = await obtenerDatosGestionRecepcionista();
  return res.render('recepcionista/gestionRecepcionista', { recepcionistas, errorMsg });
};

// Renderizar panel principal del Admin
exports.getGestionRecepcionista = async (req, res) => {
  try {
    const recepcionistas = await obtenerDatosGestionRecepcionista();

    res.render('recepcionista/gestionRecepcionista', {
      recepcionistas,
      success: req.query.success === '1'
    });
  } catch (error) {
    console.error('Error al obtener la gestión de recepcionistas:', error);
    res.status(500).send('Error al cargar el panel de administración de recepcionistas.');
  }
};

// Crear nuevo Recepcionista y su usuario de acceso 
exports.crearRecepcionista = async (req, res) => {
  const t = await sequelize.transaction();

  try {
    const { nombre, apellido, dni, turno, email, password } = req.body;

    if (!nombre || !apellido || !dni || !turno || !email || !password) {
      await t.rollback();
      return renderizarConError(res, 'Todos los campos y credenciales de acceso son obligatorios.');
    }

    const nombreLimpio = nombre.trim();
    const apellidoLimpio = apellido.trim();
    const dniLimpio = dni.trim();
    const emailLimpio = email.trim().toLowerCase();
    const passwordLimpia = password.trim();

    if (!/^[0-9]{7,9}$/.test(dniLimpio)) {
      await t.rollback();
      return renderizarConError(res, 'El DNI debe contener entre 7 y 9 dígitos numéricos sin puntos.');
    }

    if (!TURNOS_VALIDOS.includes(turno)) {
      await t.rollback();
      return renderizarConError(res, 'El turno seleccionado no es válido.');
    }

    if (passwordLimpia.length < 6) {
      await t.rollback();
      return renderizarConError(res, 'La contraseña debe tener al menos 6 caracteres.');
    }

    const [existeDni, existeEmail] = await Promise.all([
      Recepcionista.findOne({ where: { dni: dniLimpio }, transaction: t }),
      Usuario.findOne({ where: { email: emailLimpio }, transaction: t })
    ]);

    if (existeDni) {
      await t.rollback();
      return renderizarConError(res, `El DNI '${dniLimpio}' ya pertenece a un recepcionista del sistema.`);
    }

    if (existeEmail) {
      await t.rollback();
      return renderizarConError(res, `El correo '${emailLimpio}' ya está registrado por otro usuario.`);
    }

    // Buscar rol recepción y encriptar contraseña
    const rolRecepcion = await Rol.findOne({ where: { nombre: 'recepcion' }, transaction: t });
    const passwordHash = await bcrypt.hash(passwordLimpia, 10);

    // Crear usuario de acceso en tabla usuarios
    const nuevoUsuario = await Usuario.create({
      nombre: `Recep. ${nombreLimpio} ${apellidoLimpio}`,
      email: emailLimpio,
      password: passwordHash,
      id_rol: rolRecepcion ? rolRecepcion.id_rol : 4
    }, { transaction: t });

    // Crear registro en tabla recepcionista vinculado por FK id_usuario
    await Recepcionista.create({
      nombre: nombreLimpio,
      apellido: apellidoLimpio,
      dni: dniLimpio,
      turno,
      estado: 'Activo',
      id_usuario: nuevoUsuario.id_usuario
    }, { transaction: t });

    await t.commit();
    return res.redirect('/recepcionista/gestionRecepcionista?success=1');
  } catch (error) {
    await t.rollback();
    console.error('Error al crear recepcionista y usuario:', error);
    return res.status(500).send('Error interno del servidor al crear el recepcionista.');
  }
};

// Editar Recepcionista existente y sus credenciales de acceso
exports.editarRecepcionista = async (req, res) => {
  const t = await sequelize.transaction();

  try {
    const { id_recepcionista, id_usuario, nombre, apellido, dni, turno, email, password } = req.body;

    if (!id_recepcionista || !nombre || !apellido || !dni || !turno) {
      await t.rollback();
      return renderizarConError(res, 'Faltan campos obligatorios para actualizar el recepcionista.');
    }

    const nombreLimpio = nombre.trim();
    const apellidoLimpio = apellido.trim();
    const dniLimpio = dni.trim();
    const emailLimpio = email ? email.trim().toLowerCase() : '';
    const passwordLimpia = password ? password.trim() : '';

    if (!/^[0-9]{7,9}$/.test(dniLimpio)) {
      await t.rollback();
      return renderizarConError(res, 'El DNI debe contener entre 7 y 9 dígitos numéricos sin puntos.');
    }

    if (!TURNOS_VALIDOS.includes(turno)) {
      await t.rollback();
      return renderizarConError(res, 'El turno seleccionado no es válido.');
    }

    const recepcionistaActual = await Recepcionista.findByPk(id_recepcionista, { transaction: t });
    if (!recepcionistaActual) {
      await t.rollback();
      return renderizarConError(res, 'El recepcionista seleccionado no existe.');
    }

    const dniRepetido = await Recepcionista.findOne({
      where: { dni: dniLimpio, id_recepcionista: { [Op.ne]: id_recepcionista } },
      transaction: t
    });

    if (dniRepetido) {
      await t.rollback();
      return renderizarConError(res, `El DNI '${dniLimpio}' ya está registrado por otro recepcionista.`);
    }

    let idUsuarioFinal = recepcionistaActual.id_usuario || (id_usuario ? parseInt(id_usuario, 10) : null);

    if (emailLimpio) {
      const filtroEmail = idUsuarioFinal
        ? { email: emailLimpio, id_usuario: { [Op.ne]: idUsuarioFinal } }
        : { email: emailLimpio };

      const emailRepetido = await Usuario.findOne({ where: filtroEmail, transaction: t });
      if (emailRepetido) {
        await t.rollback();
        return renderizarConError(res, `El correo '${emailLimpio}' ya está en uso por otro usuario.`);
      }
    }

    // Actualizar usuario existente o crearlo si todavía no tenía cuenta vinculada
    if (idUsuarioFinal) {
      const datosUsuario = {
        nombre: `Recep. ${nombreLimpio} ${apellidoLimpio}`,
        ...(emailLimpio && { email: emailLimpio })
      };

      if (passwordLimpia) {
        if (passwordLimpia.length < 6) {
          await t.rollback();
          return renderizarConError(res, 'La nueva contraseña debe tener al menos 6 caracteres.');
        }
        datosUsuario.password = await bcrypt.hash(passwordLimpia, 10);
      }

      await Usuario.update(datosUsuario, { where: { id_usuario: idUsuarioFinal }, transaction: t });
    } else if (emailLimpio) {
      if (passwordLimpia.length < 6) {
        await t.rollback();
        return renderizarConError(res, 'Para habilitar el acceso debés ingresar una contraseña de al menos 6 caracteres.');
      }

      const rolRecepcion = await Rol.findOne({ where: { nombre: 'recepcion' }, transaction: t });
      const passwordHash = await bcrypt.hash(passwordLimpia, 10);

      const nuevoUsuario = await Usuario.create({
        nombre: `Recep. ${nombreLimpio} ${apellidoLimpio}`,
        email: emailLimpio,
        password: passwordHash,
        id_rol: rolRecepcion ? rolRecepcion.id_rol : 4
      }, { transaction: t });

      idUsuarioFinal = nuevoUsuario.id_usuario;
    }

    await Recepcionista.update({
      nombre: nombreLimpio,
      apellido: apellidoLimpio,
      dni: dniLimpio,
      turno,
      id_usuario: idUsuarioFinal
    }, {
      where: { id_recepcionista },
      transaction: t
    });

    await t.commit();
    return res.redirect('/recepcionista/gestionRecepcionista?success=1');
  } catch (error) {
    await t.rollback();
    console.error('Error al actualizar recepcionista y credenciales:', error);
    return res.status(500).send('Error interno al editar el recepcionista.');
  }
};

// Baja logica
exports.cambiarEstadoRecepcionista = async (req, res) => {
  try {
    const { id_recepcionista, nuevo_estado } = req.body;

    if (!['Activo', 'Inactivo'].includes(nuevo_estado)) {
      return res.status(400).send('Estado no válido.');
    }

    await Recepcionista.update(
      { estado: nuevo_estado },
      { where: { id_recepcionista } }
    );

    return res.redirect('/recepcionista/gestionRecepcionista?success=1');
  } catch (error) {
    console.error('Error al cambiar estado del recepcionista:', error);
    return res.status(500).send('Error interno al procesar el estado del recepcionista.');
  }
};