const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  id: { type: String, unique: true, required: true },
  name: String,
  firstName: String,
  lastName: String,
  username: String,
  email: { type: String, unique: true, required: true },
  // password: { type: String, required: true }, // Passwords are now managed by Firebase
  phone: String,
  addresses: [{
    label: String,
    name: String,
    line1: String,
    line2: String,
    city: String,
    state: String,
    postalCode: String,
    country: String,
    phone: String,
    email: String,
    default: { type: Boolean, default: false }
  }],
  role: {
    type: String,
    enum: ['customer', 'agent', 'supervisor', 'admin'],
    default: 'customer',
  },
  assignedQueues: [{ type: String }], // Array of queue IDs
  availability: { type: Boolean, default: true },
  presence: {
    type: String,
    enum: ['available', 'busy', 'dnd', 'brb', 'away', 'offline'],
    default: 'available'
  },
  status: {
    type: String,
    enum: ['online', 'away', 'offline'],
    default: 'offline'
  },
  avatarUrl: String,
  lastSeen: { type: Date, default: Date.now },
  statistics: {
    ticketsServed: { type: Number, default: 0 },
    avgServiceTime: { type: Number, default: 0 }, // in minutes
    totalServiceTime: { type: Number, default: 0 }, // in minutes
    currentWorkload: { type: Number, default: 0 }
  },
  settings: {
    notifications: {
      email: { type: Boolean, default: true },
      whatsapp: { type: Boolean, default: false },
      sms: { type: Boolean, default: false },
      phoneCall: { type: Boolean, default: false },
      inApp: { type: Boolean, default: true }
    }
  }
});

const User = mongoose.model('User', userSchema);

module.exports = User;