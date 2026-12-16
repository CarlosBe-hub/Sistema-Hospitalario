const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { Usuario, Rol } = require('../models'); 

const JWT_SECRET = process.env.JWT_SECRET || "secreto_super_seguro_hospital_ulp_2026";
const getTimeoutMinutes = () => parseInt(process.env.SESSION_TIMEOUT_MINUTES, 10) || 10;

module.exports = {
  // Mostrar la vista del formulario de Login
  mostrarLogin(req, res) {
    res.render('login', { error: null });
  },

  async procesarLogin(req, res) {
    try {
      const emailLimpio = req.body.email ? req.body.email.trim().toLowerCase() : '';
      const password = req.body.password || '';

      if (!emailLimpio || !password) {
        return res.render('login', { error: 'Debe ingresar correo electrónico y contraseña.' });
      }

      const usuario = await Usuario.findOne({ 
        where: { email: emailLimpio }, 
        include: [{ model: Rol, as: 'rol' }] 
      });

      if (!usuario) {
        return res.render('login', { error: 'El correo electrónico o la contraseña son incorrectos.' });
      }

      const passwordCorrecto = await bcrypt.compare(password, usuario.password);

      if (!passwordCorrecto) {
        return res.render('login', { error: 'El correo electrónico o la contraseña son incorrectos.' });
      }

      const timeoutMinutos = getTimeoutMinutes();

      const token = jwt.sign(
        { 
          id_usuario: usuario.id_usuario, 
          nombre: usuario.nombre, 
          rol: usuario.rol.nombre.toLowerCase()
        },
        JWT_SECRET,
        { expiresIn: `${timeoutMinutos}m` } 
      );

      res.cookie('jwt', token, {
        httpOnly: true, 
        secure: false,  
        maxAge: timeoutMinutos * 60 * 1000 
      });

      return res.redirect('/inicio?bienvenido=1');

    } catch (error) {
      console.error('Error crítico en el proceso de Login:', error);
      return res.render('login', { error: 'Ocurrió un error interno en el servidor. Intente de nuevo.' });
    }
  },

  logout(req, res) {
    res.clearCookie('jwt');
    return res.redirect('/login');
  }
};