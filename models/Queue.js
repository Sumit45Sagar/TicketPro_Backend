const mongoose = require('mongoose');

const queueSchema = new mongoose.Schema({
  id: { type: String, unique: true, required: true },
  name: { type: String, required: true },
  description: String,
  agents: [{ type: String }], // Array of agent user IDs assigned to this queue
  sla: {
    resolutionTimeHours: { type: Number, default: 24 }
  },
  status: {
    type: String,
    enum: ['enabled', 'disabled'],
    default: 'enabled'
  }
});

const Queue = mongoose.model('Queue', queueSchema);

module.exports = Queue;