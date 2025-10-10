const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  id: { type: String, required: true },
  content: String,
  senderId: String,
  senderRole: String,
  timestamp: { type: Date, default: Date.now },
});

const bpfStageSchema = new mongoose.Schema({
  id: { type: String, required: true },
  name: String,
  status: String,
  completedAt: Date,
}, { _id: false });

const ticketSchema = new mongoose.Schema({
  id: { type: String, unique: true, required: true },
  ticketNumber: { type: String, unique: true },
  userId: { type: String, required: true },
  queueId: { type: String, required: true },
  assigneeId: { type: String, default: null },
  subject: String,
  description: String,
  status: {
    type: String,
    enum: ['waiting', 'active', 'assigned', 'in_progress', 'resolved', 'closed', 'cancelled'],
    default: 'active'
  },
  priority: String,
  createdAt: { type: Date, default: Date.now },
  closedAt: { type: Date, default: null },
  dueDate: Date,
  slaBreached: { type: Boolean, default: false },
  messages: [messageSchema],
  activityLog: [Object],
  bpfStages: [bpfStageSchema],
  customerInfo: {
    name: String,
    phone: String,
    country: String,
    city: String,
    store: String,
    email: String,
    service: String
  },
  attachments: [{
    id: String,
    filename: String,
    originalName: String,
    path: String,
    size: Number,
    mimeType: String,
    uploadedAt: { type: Date, default: Date.now },
    uploadedBy: String
  }],
  tags: [String],
  estimatedResolutionTime: Number,
  actualResolutionTime: Number,
  customerSatisfactionRating: Number,
  internalNotes: [messageSchema],
});

const Ticket = mongoose.model('Ticket', ticketSchema);

module.exports = Ticket;