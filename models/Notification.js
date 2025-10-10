const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  id: { type: String, unique: true, required: true },
  userId: { type: String, required: true }, // recipient
  title: String,
  message: String,
  type: {
    type: String,
    enum: [
      'ticket_created',
      'ticket_assigned',
      'ticket_updated',
      'new_message',
      'system',
      'sla_breach',
      'ticket_returned'
    ],
    default: 'system'
  },
  read: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
  relatedEntityId: String, // ticket ID, user ID, etc.
});

const Notification = mongoose.model('Notification', notificationSchema);

module.exports = Notification;