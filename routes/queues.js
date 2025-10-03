const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { Queue, User, Ticket } = require('../models');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

const router = express.Router();

// Get all queues
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const queues = await Queue.find();
    res.json(queues);
  } catch (err) {
    next(err);
  }
});

// Create queue
router.post('/', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  const { name, description, slaHours, status } = req.body;
  if (!name) return res.status(400).json({ message: 'Queue name is required' });

  try {
    const queue = new Queue({
      id: uuidv4(),
      name,
      description,
      sla: { resolutionTimeHours: slaHours },
      status: status && ['enabled', 'disabled'].includes(status) ? status : 'enabled'
    });
    await queue.save();
    res.status(201).json(queue);
  } catch (err) {
    next(err);
  }
});

// Get single queue
router.get('/:queueId', authenticateToken, async (req, res, next) => {
  try {
    const queue = await Queue.findOne({ id: req.params.queueId });
    if (!queue) return res.status(404).json({ message: 'Queue not found' });
    res.json(queue);
  } catch (err) {
    next(err);
  }
});

// Update queue
router.put('/:queueId', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  const { name, description, sla, status } = req.body;
  try {
    const updateFields = {};
    if (name !== undefined) updateFields.name = name;
    if (description !== undefined) updateFields.description = description;
    if (sla !== undefined) updateFields.sla = sla;
    if (status !== undefined && ['enabled', 'disabled'].includes(status)) updateFields.status = status;

    // Prevent enabling a queue if another queue with the same name is already enabled
    if ((status === 'enabled' || (status === undefined && updateFields.status !== 'disabled')) && name) {
      const existingEnabled = await Queue.findOne({
        name: { $regex: `^${name}$`, $options: 'i' },
        status: 'enabled',
        id: { $ne: req.params.queueId }
      });
      if (existingEnabled) {
        return res.status(409).json({ message: 'Another enabled queue with the same name already exists.' });
      }
    }

    const queue = await Queue.findOneAndUpdate(
      { id: req.params.queueId },
      { $set: updateFields },
      { new: true }
    );
    if (!queue) return res.status(404).json({ message: 'Queue not found' });
    res.json(queue);
  } catch (err) {
    next(err);
  }
});

// Delete queue
router.delete('/:queueId', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  try {
    const result = await Queue.deleteOne({ id: req.params.queueId });
    if (result.deletedCount === 0) return res.status(404).json({ message: 'Queue not found' });
    res.json({ message: 'Queue deleted successfully' });
  } catch (err) {
    next(err);
  }
});

// Get unassigned tickets for a specific queue
router.get('/:queueId/tickets', authenticateToken, authorizeRole('agent', 'supervisor', 'admin'), async (req, res, next) => {
  try {
    const { queueId } = req.params;
    const tickets = await Ticket.find({
      queueId: queueId,
      assigneeId: null, // Only unassigned tickets
      status: { $in: ['waiting', 'active', 'assigned', 'in_progress'] }
    }).sort({ createdAt: 1 }); // Oldest first

    res.json(tickets);
  } catch (err) {
    next(err);
  }
});

// Assign agent to queue
router.post('/:queueId/assign-agent', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  const { agentId } = req.body;
  const { queueId } = req.params;
  if (!agentId) return res.status(400).json({ message: 'Agent ID is required' });

  try {
    const queueUpdate = await Queue.updateOne({ id: queueId }, { $addToSet: { agents: agentId } });
    const userUpdate = await User.updateOne({ id: agentId, role: 'agent' }, { $addToSet: { assignedQueues: queueId } });

    if (queueUpdate.modifiedCount === 0 && userUpdate.modifiedCount === 0) {
      // Check if they already exist to return a more accurate message
      const agentInQueue = await Queue.findOne({ id: queueId, agents: agentId });
      if (agentInQueue) {
        return res.status(200).json({ message: 'Agent was already assigned to this queue.' });
      }
      return res.status(404).json({ message: 'Queue or Agent not found.' });
    }
    res.json({ message: 'Agent assigned successfully' });
  } catch (err) {
    next(err);
  }
});

// Remove agent from queue
router.delete('/:queueId/remove-agent', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  const { agentId } = req.body;
  if (!agentId) return res.status(400).json({ message: 'Agent ID is required' });
  try {
    const queueUpdate = await Queue.updateOne(
      { id: req.params.queueId },
      { $pull: { agents: agentId } }
    );
    const userUpdate = await User.updateOne(
      { id: agentId, role: 'agent' },
      { $pull: { assignedQueues: req.params.queueId } }
    );
    if (queueUpdate.modifiedCount === 0 && userUpdate.modifiedCount === 0) {
      return res.status(404).json({ message: 'Queue or Agent not found or not assigned' });
    }
    res.json({ message: 'Agent removed from queue successfully' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;