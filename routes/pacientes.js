const express = require('express');
const router = express.Router();
const PacienteController = require('../controllers/pacienteController');
const checkRole = require('../middlewares/authRole');

// Ruta para actualizar un paciente (PUT con override)
router.put('/:id', checkRole(['admin', 'recepcion']), PacienteController.actualizarPaciente);

// Ruta para mostrar el formulario de edición
router.get('/:id/editar', checkRole(['admin', 'recepcion']), PacienteController.mostrarFormularioEditar);

// Ruta para cambiar estado activo/inactivo
router.post('/:id/toggle-estado', checkRole(['admin', 'recepcion']), PacienteController.toggleEstado);

// Ruta para crear paciente
router.post('/', checkRole(['admin', 'recepcion']), PacienteController.crearPaciente);

// Ruta para listar (Admin, Recepción y consulta para Médico)
router.get('/', checkRole(['admin', 'recepcion', 'medico']), PacienteController.verActivos);

// Ruta para buscar datos completos de un paciente por DNI 
router.get('/buscar-dni/:dni', checkRole(['admin', 'recepcion', 'medico']), PacienteController.buscarPorDNI);

// Ruta para validar si el DNI ya existe
router.get('/validar-dni/:dni', checkRole(['admin', 'recepcion', 'medico']), PacienteController.validarDNI);

// Ruta para procesar la identificacion desde el modal del listado de internaciones
router.post('/identificar/:id', checkRole(['admin', 'recepcion']), PacienteController.procesarIdentificacionNN);

module.exports = router;