const { Model, DataTypes } = require('sequelize');
const sequelize = require('../config/db');

class Recepcionista extends Model {}

Recepcionista.init({
  id_recepcionista: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  nombre: {
    type: DataTypes.STRING(100),
    allowNull: false
  },
  apellido: {
    type: DataTypes.STRING(100),
    allowNull: false
  },
  dni: {
    type: DataTypes.STRING(20),
    allowNull: false,
    unique: true
  },
  turno: {
    type: DataTypes.ENUM('Mañana', 'Tarde', 'Noche'),
    allowNull: false,
    defaultValue: 'Mañana'
  },
  estado: {
    type: DataTypes.ENUM('Activo', 'Inactivo'),
    allowNull: false,
    defaultValue: 'Activo'
  },
  id_usuario: {
    type: DataTypes.INTEGER,
    allowNull: true,
    unique: true
  }
}, {
  sequelize,
  modelName: 'Recepcionista',
  tableName: 'recepcionista',
  timestamps: false
});

module.exports = Recepcionista;