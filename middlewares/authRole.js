const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "secreto_super_seguro_hospital_ulp_2026";
const getTimeoutMinutes = () => parseInt(process.env.SESSION_TIMEOUT_MINUTES, 10) || 10;

function responderNoAutenticado(req, res, mensaje = "Tu sesión expiró por inactividad. Iniciá sesión nuevamente.") {
  res.clearCookie("jwt");
  const esAjax = req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"));
  if (esAjax) {
    return res.status(401).json({ error: mensaje });
  }
  return res.redirect("/login");
}

function checkRole(requiredRoles) {
  return (req, res, next) => {
    try {
      // Extraer el token de la cookie 'jwt' o del Header de autorización
      const token = req.cookies?.jwt || req.headers.authorization?.split(" ")[1];

      if (!token) {
        return responderNoAutenticado(req, res, "No hay una sesión activa.");
      }

      // Verificar si el token es válido y no expiró
      const decoded = jwt.verify(token, JWT_SECRET);

      const rolesArray = Array.isArray(requiredRoles) ? requiredRoles : [requiredRoles];

      // Control de accesos por rol
      if (!rolesArray.includes(decoded.rol)) {
        return res.status(403).send(
          "<h3>Acceso Denegado</h3><p>Tu rol de usuario no tiene permisos para acceder a este módulo médico.</p><a href='/inicio'>Volver al Inicio</a>"
        );
      }

      // Renovar el token y la cookie por otros N minutos si hubo actividad
      const timeoutMinutos = getTimeoutMinutes();
      const nuevoToken = jwt.sign(
        {
          id_usuario: decoded.id_usuario,
          nombre: decoded.nombre,
          rol: decoded.rol
        },
        JWT_SECRET,
        { expiresIn: `${timeoutMinutos}m` }
      );

      res.cookie("jwt", nuevoToken, {
        httpOnly: true,
        secure: false,
        maxAge: timeoutMinutos * 60 * 1000
      });

      req.user = decoded;
      res.locals.user = decoded;

      next();

    } catch (error) {
      console.error("Error en middleware de autenticación:", error.message);
      return responderNoAutenticado(req, res);
    }
  };
}

module.exports = checkRole;