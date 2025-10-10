
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const twilio = require('twilio');
const { Ticket, Queue, User } = require('../models');
const { authenticateToken, authorizeRole } = require('../middleware/auth');
const { validate, ticketValidation } = require('../middleware/validation');
const upload = require('../middleware/upload');
const { generateTicketNumber } = require('../utils/ticketUtils');
const { createNotification } = require('../utils/notificationUtils');
const { emitToQueue, emitToUser } = require('../config/socket');

const router = express.Router();

// Create ticket (with optional attachments)
router.post('/', authenticateToken, upload.array('attachments', 5), async (req, res, next) => {
  const {
    subject, description, priority, queueId, name, phone, country,
    city, store, email, service
  } = req.body;
  
  // Basic validation since we're bypassing the middleware for file uploads
  if (!subject || !description) {
    return res.status(400).json({ message: 'Subject and description are required' });
  }
  
  try {
    // Ensure userId is present
    const userId = req.user.id || req.user.uid;
    if (!userId) {
      return res.status(400).json({ message: 'User ID is required to create a ticket.' });
    }

    const queue = await Queue.findOne({ id: queueId });
    if (!queue) return res.status(404).json({ message: 'Queue not found' });

    const createdAt = new Date();
    const dueDate = new Date(createdAt.getTime() + queue.sla.resolutionTimeHours * 60 * 60 * 1000);
    const ticketNumber = await generateTicketNumber();

    const customerInfo = { name, phone, country, city, store, email, service };

    // Process attachments if any
    const attachments = [];
    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        attachments.push({
          id: uuidv4(),
          filename: file.filename,
          originalName: file.originalname,
          path: file.path,
          size: file.size,
          mimeType: file.mimetype,
          uploadedBy: userId
        });
      }
    }

    // Twilio integration for SMS
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const client = twilio(accountSid, authToken);

    if (phone) {
      try {
        await client.messages.create({
          body: `Your ticket with number ${ticketNumber} has been created successfully. Our team will get back to you shortly.`,
          from: '+16893199475',
          to: phone
        });
      } catch (err) {
        if (err.code === 21608) {
          return res.status(400).json({ message: 'Cannot send SMS to unverified number with Twilio trial account.' });
        }
        console.error('SMS error:', err);
      }
    }

    // Create activity log
    const activityLog = [{ type: 'created', description: 'Ticket created', timestamp: new Date() }];
    if (attachments.length > 0) {
      activityLog.push({
        type: 'attachment',
        description: `${attachments.length} file(s) attached during creation`,
        timestamp: new Date()
      });
    }

    const ticket = new Ticket({
      id: uuidv4(),
      ticketNumber,
      userId,
      queueId,
      subject,
      description,
      priority: priority || 'Medium',
      status: 'active',
      createdAt,
      dueDate,
      customerInfo: Object.values(customerInfo).some(v => v) ? customerInfo : undefined,
      attachments,
      activityLog,
    });

    // Send in-app notification to customer (after ticket is initialized)
    await createNotification(
      userId,
      'Ticket Created',
      `Your ticket #${ticketNumber} has been created successfully.`,
      'ticket_created',
      ticket.id
    );
    await ticket.save();

    // Notify agents in the queue
    emitToQueue(queueId, 'ticket_created', ticket);

    res.status(201).json({
      ...ticket.toObject(),
      attachmentsCount: attachments.length
    });
  } catch (err) {
    next(err);
  }
});

// Get tickets
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    let query = {};
    const { role, id, uid, email } = req.user;

    if (role === 'customer') {
      // Try to match by userId, Firebase UID, or email for robust filtering
      query.$or = [
        { userId: id },
        { userId: uid },
        { 'customerInfo.email': email }
      ];
    } else if (role === 'agent') {
      // Agents can see all tickets or modify this logic as needed
    }

    const tickets = await Ticket.find(query).sort({ createdAt: -1 });
    
    // Populate agent name for each ticket
    const agentIds = [...new Set(tickets.map(t => t.assigneeId).filter(Boolean))];
    let agentMap = {};
    if (agentIds.length > 0) {
      const agents = await User.find({ id: { $in: agentIds } }, { id: 1, name: 1 });
      agentMap = agents.reduce((acc, agent) => {
        acc[agent.id] = agent.name;
        return acc;
      }, {});
    }
    
    const ticketsWithAgentName = tickets.map(ticket => ({
      ...ticket.toObject(),
      assigneeName: ticket.assigneeId ? agentMap[ticket.assigneeId] || null : null
    }));
    
    res.json(ticketsWithAgentName);
  } catch (err) {
    next(err);
  }
});

// Get single ticket
router.get('/:ticketId', authenticateToken, async (req, res, next) => {
  try {
    const ticket = await Ticket.findOne({ id: req.params.ticketId });
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });

    if (req.user.role === 'customer' && ticket.userId !== req.user.id) {
      return res.status(403).json({ message: 'Access denied' });
    }
    
    let assigneeName = null;
    if (ticket.assigneeId) {
      const agent = await User.findOne({ id: ticket.assigneeId }, { name: 1 });
      assigneeName = agent ? agent.name : null;
    }
    
    res.json({ ...ticket.toObject(), assigneeName });
  } catch (err) {
    next(err);
  }
});

// Update ticket
router.put('/:ticketId', authenticateToken, authorizeRole('agent', 'supervisor', 'admin'), async (req, res, next) => {
  const { status, priority, description } = req.body;
  try {
    const updateData = {};
    if (status && ['waiting', 'active', 'assigned', 'in_progress', 'resolved', 'closed', 'cancelled'].includes(status)) updateData.status = status;
    if (priority) updateData.priority = priority;
    if (description) updateData.description = description;

    updateData.$push = {
      activityLog: {
        type: 'updated',
        description: `Ticket updated by ${req.user.email}`,
        timestamp: new Date()
      }
    };

    const ticket = await Ticket.findOneAndUpdate(
      { id: req.params.ticketId },
      updateData,
      { new: true }
    );

    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
    // Send in-app notification to customer
    await createNotification(
      ticket.userId,
      'Ticket Updated',
      `Your ticket #${ticket.ticketNumber} status is now ${ticket.status}.`,
      'ticket_updated',
      ticket.id
    );
    res.json(ticket);
  } catch (err) {
    next(err);
  }
});

// Add message to ticket
router.post('/:ticketId/messages', authenticateToken, async (req, res) => {
  const { content } = req.body;
  if (!content) return res.status(400).json({ message: 'Message content cannot be empty' });

  try {
    const ticket = await Ticket.findOne({ id: req.params.ticketId });
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
    if (req.user.role === 'customer' && ticket.userId !== req.user.id) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const message = {
      id: uuidv4(),
      content,
      senderId: req.user.id,
      senderRole: req.user.role,
    };
    ticket.messages.push(message);
    ticket.activityLog.push({ type: 'message', description: `New message from ${req.user.role}`, timestamp: new Date() });

    await ticket.save();
    // Send in-app notification to customer
    await createNotification(
      ticket.userId,
      'New Message',
      `You have a new message on ticket #${ticket.ticketNumber}.`,
      'new_message',
      ticket.id
    );
    res.status(201).json(message);
  } catch (err) {
    res.status(500).json({ message: 'Error adding message', error: err.message });
  }
});

// Assign ticket to agent (supervisor/admin/agent)
router.put('/:ticketId/assign', authenticateToken, authorizeRole('agent', 'supervisor', 'admin'), async (req, res, next) => {
  const { agentId } = req.body;
  const ticketId = req.params.ticketId;
  const assigneeId = (req.user.role === 'agent') ? req.user.id : agentId;
  if (!assigneeId) {
    return res.status(400).json({ message: 'Agent ID is required for assignment.' });
  }
  try {
    const ticket = await Ticket.findOne({ id: ticketId });
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
    if (['closed', 'cancelled', 'resolved'].includes(ticket.status)) return res.status(400).json({ message: 'Cannot assign a closed, cancelled, or resolved ticket.' });
    const oldAssigneeId = ticket.assigneeId;
    ticket.assigneeId = assigneeId;
    ticket.status = 'assigned';
    ticket.activityLog.push({
      type: 'assignment',
      description: `Ticket assigned to agent ID ${assigneeId}`,
      timestamp: new Date(),
    });
    await ticket.save();
    await User.updateOne({ id: assigneeId }, { $inc: { 'statistics.currentWorkload': 1 } });
    if (oldAssigneeId && oldAssigneeId !== assigneeId) {
      await User.updateOne({ id: oldAssigneeId }, { $inc: { 'statistics.currentWorkload': -1 } });
    }
    await createNotification(
      ticket.userId, 'Ticket Updated', `Your ticket ${ticket.ticketNumber} is now being worked on.`,
      'ticket_updated', ticket.id
    );
    res.json(ticket);
  } catch (err) {
    next(err);
  }
});

// Agent calls a ticket (starts working)
router.put('/:ticketId/call', authenticateToken, authorizeRole('agent'), async (req, res, next) => {
  const ticketId = req.params.ticketId;
  try {
    const ticket = await Ticket.findOne({ id: ticketId });
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
    if (['closed', 'cancelled', 'resolved'].includes(ticket.status)) return res.status(400).json({ message: 'Cannot call a closed, cancelled, or resolved ticket.' });
    ticket.assigneeId = req.user.id;
    ticket.status = 'in_progress';
    ticket.activityLog.push({
      type: 'call',
      description: `Agent ${req.user.id} called the ticket`,
      timestamp: new Date(),
    });
    await ticket.save();
    await createNotification(
      ticket.userId, 'Ticket In Progress', `Your ticket ${ticket.ticketNumber} is now being worked on by agent.`,
      'ticket_in_progress', ticket.id
    );
    res.json(ticket);
  } catch (err) {
    next(err);
  }
});

// Close ticket
router.post('/:ticketId/close', authenticateToken, authorizeRole('agent', 'supervisor', 'admin'), async (req, res, next) => {
  try {
    const ticket = await Ticket.findOne({ id: req.params.ticketId });
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });

    // Agent can only close their own assigned tickets
    if (req.user.role === 'agent' && ticket.assigneeId !== req.user.id) {
      return res.status(403).json({ message: 'You can only close tickets assigned to you.' });
    }

    const closedAt = new Date();
    ticket.status = 'closed';
    ticket.closedAt = closedAt;
    ticket.actualResolutionTime = (closedAt.getTime() - ticket.createdAt.getTime()) / (1000 * 60); // in minutes
    ticket.activityLog.push({
      type: 'closed',
      description: `Ticket closed by ${req.user.email}`,
      timestamp: new Date()
    });
    // Clear assignment
    const prevAssignee = ticket.assigneeId;
    ticket.assigneeId = null;
    await ticket.save();
    // Decrement agent's workload if there was an assignee
    if (prevAssignee) {
      await User.updateOne(
        { id: prevAssignee },
        {
          $inc: {
            'statistics.currentWorkload': -1,
            'statistics.ticketsServed': 1,
            'statistics.totalServiceTime': ticket.actualResolutionTime
          }
        }
      );
    }

// Return/cancel ticket (clear assignment)
router.put('/:ticketId/return', authenticateToken, authorizeRole('agent', 'supervisor', 'admin'), async (req, res, next) => {
  try {
    console.log('Return ticket request:', req.params.ticketId);
    const ticket = await Ticket.findOne({ id: req.params.ticketId });
    console.log('Ticket found:', ticket);
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
    // Only assigned agent or supervisor/admin can return
    if (req.user.role === 'agent' && ticket.assigneeId !== req.user.id) {
      return res.status(403).json({ message: 'You can only return tickets assigned to you.' });
    }
    // Only allow return if not already closed/cancelled/resolved
    if (['closed', 'cancelled', 'resolved'].includes(ticket.status)) {
      return res.status(400).json({ message: 'Cannot return a closed, cancelled, or resolved ticket.' });
    }
    const prevAssignee = ticket.assigneeId;
    ticket.assigneeId = null;
    ticket.status = 'waiting';
    ticket.activityLog.push({
      type: 'returned',
      description: `Ticket returned by ${req.user.email}`,
      timestamp: new Date()
    });
    await ticket.save();
    // Decrement agent's workload
    if (prevAssignee) {
      await User.updateOne(
        { id: prevAssignee },
        { $inc: { 'statistics.currentWorkload': -1 } }
      );
    }
    res.json(ticket);
  } catch (err) {
    next(err);
  }
});

    await createNotification(
      ticket.userId, 'Ticket Resolved', `Your ticket ${ticket.ticketNumber} has been closed.`,
      'ticket_updated', ticket.id
    );

    res.json(ticket);
  } catch (err) {
    next(err);
  }
});

// Add file attachments to tickets
router.post('/:ticketId/attachments', authenticateToken, upload.single('file'), async (req, res, next) => {
  if (!req.file) {
    return res.status(400).json({ message: 'No file uploaded.' });
  }

  try {
    const ticket = await Ticket.findOne({ id: req.params.ticketId });
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });

    if (req.user.role === 'customer' && ticket.userId !== req.user.id) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const attachment = {
      id: uuidv4(),
      filename: req.file.filename,
      originalName: req.file.originalname,
      path: req.file.path,
      size: req.file.size,
      mimeType: req.file.mimetype,
      uploadedBy: req.user.id
    };

    ticket.attachments.push(attachment);
    ticket.activityLog.push({
      type: 'attachment',
      description: `File attached: ${attachment.originalName}`,
      timestamp: new Date()
    });

    await ticket.save();
    res.status(201).json(attachment);
  } catch (err) {
    next(err);
  }
});

// Add internal notes
router.post('/:ticketId/internal-notes', authenticateToken, authorizeRole('agent', 'supervisor', 'admin'), async (req, res, next) => {
  const { ticketId } = req.params;
  const { content } = req.body;
  if (!content) {
    return res.status(400).json({ message: 'Note content cannot be empty' });
  }
  try {
    const ticket = await Ticket.findOne({ id: ticketId });
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });

    const note = {
      id: uuidv4(),
      content,
      senderId: req.user.id,
      senderRole: req.user.role,
      timestamp: new Date()
    };
    ticket.internalNotes.push(note);
    ticket.activityLog.push({
      type: 'internal_note',
      description: `Internal note added by ${req.user.role}`,
      timestamp: new Date()
    });
    await ticket.save();
    res.status(201).json(note);
  } catch (err) {
    next(err);
  }
});

module.exports = router;