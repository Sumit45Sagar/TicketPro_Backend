const { v4: uuidv4 } = require('uuid');
const { Notification } = require('../models');
const { emitToUser } = require('../config/socket');

// Create notification (internal use)
const createNotification = async (userId, title, message, type = 'system', relatedEntityId = null) => {
  try {
    const notification = new Notification({
      id: uuidv4(),
      userId,
      title,
      message,
      type,
      relatedEntityId
    });
    await notification.save();
    
    // Emit notification in real-time
    emitToUser(userId, 'new_notification', notification);
    return notification;
  } catch (err) {
    console.error('Error creating notification:', err);
  }
};

module.exports = {
  createNotification
};