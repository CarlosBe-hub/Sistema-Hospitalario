const express = require('express');
const router = express.Router();
const recepcionistaController = require('../controllers/recepcionistaController');

router.get('/', (req, res) => res.redirect('/recepcionista/gestionRecepcionista'));
router.get('/gestionRecepcionista', recepcionistaController.getGestionRecepcionista);
router.post('/crear', recepcionistaController.crearRecepcionista);
router.post('/editar', recepcionistaController.editarRecepcionista);
router.patch('/cambiar-estado', recepcionistaController.cambiarEstadoRecepcionista);

module.exports = router;