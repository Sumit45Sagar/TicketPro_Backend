const { User } = require('../models');

// Socket.IO connection handling
const handleSocketConnections = (io) => {
  io.on('connection', (socket) => {
    console.log(`User ${socket.user.email} connected`);

    // Join user to their personal room
    socket.join(`user_${socket.user.id}`);

    // Join agents to their queue rooms
    if (socket.user.role === 'agent') {
      User.findOne({ id: socket.user.id }).then(agent => {
        if (agent && agent.assignedQueues) {
          agent.assignedQueues.forEach(queueId => {
            socket.join(`queue_${queueId}`);
          });
        }
      });
    }

    // Update agent status to online
    if (socket.user.role === 'agent') {
      User.updateOne(
        { id: socket.user.id },
        { $set: { status: 'online', lastSeen: new Date() } }
      ).catch(console.error);
    }

    socket.on('disconnect', () => {
      console.log(`User ${socket.user.email} disconnected`);

      // Update agent status to offline
      if (socket.user.role === 'agent') {
        User.updateOne(
          { id: socket.user.id },
          { $set: { status: 'offline', lastSeen: new Date() } }
        ).catch(console.error);
      }
    });

    // Handle agent status updates
    socket.on('update_status', async (status) => {
      if (socket.user.role === 'agent' && ['online', 'away', 'offline'].includes(status)) {
        try {
          await User.updateOne(
            { id: socket.user.id },
            { $set: { status, lastSeen: new Date() } }
          );

          // Broadcast status update to supervisors
          io.emit('agent_status_update', {
            agentId: socket.user.id,
            status,
            timestamp: new Date()
          });
        } catch (err) {
          console.error('Error updating agent status:', err);
        }
      }
    });
  });
};

module.exports = handleSocketConnections;