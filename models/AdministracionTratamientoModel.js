const { Model, DataTypes } = require('sequelize');
const sequelize = require('../config/db');

class AdministracionTratamiento extends Model {}

AdministracionTratamiento.init({
  id_administracion: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  id_tratamiento: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  id_internacion: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  id_enfermero: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  fecha_hora: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW
  },
  estado: {
    type: DataTypes.ENUM('Administrado', 'Rechazado por paciente', 'Suspendido / No aplicado'),
    allowNull: false,
    defaultValue: 'Administrado'
  },
  observaciones: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  sequelize,
  modelName: 'AdministracionTratamiento',
  tableName: 'administracion_tratamiento',
  timestamps: false
});

module.exports = AdministracionTratamiento;