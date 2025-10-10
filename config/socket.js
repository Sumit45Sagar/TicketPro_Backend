const socketIo = require('socket.io');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('./environment');

let io;

// Socket authentication middleware
const admin = require('../config/firebase');
const authenticateSocket = async (socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) {
    return next(new Error('Authentication error'));
  }
  try {
    const decoded = await admin.auth().verifyIdToken(token);
    socket.user = decoded;
    next();
  } catch (err) {
    next(new Error('Authentication error'));
  }
};

// Initialize Socket.IO
const initializeSocket = (server, CLIENT_URL) => {
  io = socketIo(server, {
    cors: {
      origin: CLIENT_URL,
      methods: ["GET", "POST"]
    }
  });

  io.use(authenticateSocket);
  return io;
};

// Helper functions to emit real-time updates
const emitToUser = (userId, event, data) => {
  if (io) {
    io.to(`user_${userId}`).emit(event, data);
  }
};

const emitToQueue = (queueId, event, data) => {
  if (io) {
    io.to(`queue_${queueId}`).emit(event, data);
  }
};

const getIO = () => io;

module.exports = {
  initializeSocket,
  emitToUser,
  emitToQueue,
  getIO
};