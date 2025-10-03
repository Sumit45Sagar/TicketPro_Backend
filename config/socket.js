const socketIo = require('socket.io');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('./environment');

let io;

// Socket authentication middleware
const authenticateSocket = (socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) {
    return next(new Error('Authentication error'));
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return next(new Error('Authentication error'));
    socket.user = user;
    next();
  });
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