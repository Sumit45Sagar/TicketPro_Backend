const express = require('express');
const bcrypt = require('bcrypt');
const { User, Queue } = require('../models');
const { authenticateToken, authorizeRole } = require('../middleware/auth');
const { SALT_ROUNDS } = require('../config/environment');
const upload = require('../middleware/upload');

const router = express.Router();

// Get agents with their status and statistics
router.get('/', authenticateToken, authorizeRole('admin', 'supervisor', 'agent'), async (req, res, next) => {
  try {
    const agents = await User.find({ role: 'agent' }).select('-password');
    res.json(agents);
  } catch (err) {
    next(err);
  }
});

// Get agent profile (current agent)
router.get('/profile', authenticateToken, authorizeRole('agent'), async (req, res, next) => {
  try {
    const agent = await User.findOne({ id: req.user.id, role: 'agent' }).select('-password');
    if (!agent) return res.status(404).json({ message: 'Agent not found' });

    // Get queue details for assigned queues
    let queueDetails = [];
    if (agent.assignedQueues && agent.assignedQueues.length > 0) {
      const queues = await Queue.find({ id: { $in: agent.assignedQueues } }).select('id name');
      queueDetails = queues.map(q => ({
        id: q.id,
        name: q.name,
        service: 'General Inquiry' // Default service - you can enhance this later
      }));
    }

    // Format the response to match frontend expectations
    const profile = {
      firstName: agent.firstName || agent.name?.split(' ')[0] || '',
      lastName: agent.lastName || agent.name?.split(' ').slice(1).join(' ') || '',
      email: agent.email,
      phone: agent.phone || '',
      username: agent.username || agent.email.split('@')[0],
      availability: agent.availability !== undefined ? agent.availability : true,
      presence: agent.presence || 'available',
      notifications: agent.settings?.notifications || {
        email: true,
        whatsapp: false,
        sms: false,
        phoneCall: false,
        inApp: true
      },
      queues: queueDetails,
      avatarUrl: agent.avatarUrl || ''
    };

    res.json(profile);
  } catch (err) {
    next(err);
  }
});

// Update agent profile
router.put('/profile', authenticateToken, authorizeRole('agent'), async (req, res, next) => {
  try {
    const { firstName, lastName, email, phone, username, availability, presence, notifications, avatarUrl } = req.body;
    
    const updateFields = {};
    if (firstName !== undefined) updateFields.firstName = firstName;
    if (lastName !== undefined) updateFields.lastName = lastName;
    if (email !== undefined) updateFields.email = email;
    if (phone !== undefined) updateFields.phone = phone;
    if (username !== undefined) updateFields.username = username;
    if (availability !== undefined) updateFields.availability = availability;
    if (presence !== undefined && ['available', 'busy', 'dnd', 'brb', 'away', 'offline'].includes(presence)) {
      updateFields.presence = presence;
    }
    if (avatarUrl !== undefined) updateFields.avatarUrl = avatarUrl;
    
    // Update notifications settings
    if (notifications && typeof notifications === 'object') {
      const allowedNotificationFields = ['email', 'whatsapp', 'sms', 'phoneCall', 'inApp'];
      const filteredNotifications = {};
      for (const key of allowedNotificationFields) {
        if (notifications.hasOwnProperty(key)) {
          filteredNotifications[key] = notifications[key];
        }
      }
      if (Object.keys(filteredNotifications).length > 0) {
        updateFields['settings.notifications'] = filteredNotifications;
      }
    }

    const updatedAgent = await User.findOneAndUpdate(
      { id: req.user.id, role: 'agent' },
      { $set: updateFields },
      { new: true }
    ).select('-password');

    if (!updatedAgent) return res.status(404).json({ message: 'Agent not found' });
    
    res.json({ 
      message: 'Profile updated successfully',
      agent: updatedAgent 
    });
  } catch (err) {
    next(err);
  }
});

// Upload agent avatar
router.post('/avatar', authenticateToken, authorizeRole('agent'), upload.single('avatar'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No avatar file uploaded' });
    }

    // Generate avatar URL (assuming files are served from /uploads)
    const avatarUrl = `/uploads/${req.file.filename}`;

    // Update agent's avatar URL in database
    const updatedAgent = await User.findOneAndUpdate(
      { id: req.user.id, role: 'agent' },
      { $set: { avatarUrl } },
      { new: true }
    ).select('-password');

    if (!updatedAgent) {
      return res.status(404).json({ message: 'Agent not found' });
    }

    res.json({
      message: 'Avatar uploaded successfully',
      avatarUrl,
      filename: req.file.filename
    });
  } catch (err) {
    next(err);
  }
});

// Update agent password
router.put('/password', authenticateToken, authorizeRole('agent'), async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;
  
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ message: 'Current password and new password are required' });
  }
  
  if (newPassword.length < 6) {
    return res.status(400).json({ message: 'New password must be at least 6 characters long' });
  }

  try {
    const agent = await User.findOne({ id: req.user.id, role: 'agent' });
    if (!agent) return res.status(404).json({ message: 'Agent not found' });

    // Verify current password
    const isMatch = await bcrypt.compare(currentPassword, agent.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }

    // Hash and update new password
    const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);
    agent.password = hashedPassword;
    await agent.save();

    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
});

// Update agent status
router.put('/:agentId/status', authenticateToken, async (req, res, next) => {
  const { status } = req.body;
  const { agentId } = req.params;

  if (req.user.role === 'agent' && req.user.id !== agentId) {
    return res.status(403).json({ message: 'Agents can only update their own status' });
  }

  if (!['online', 'away', 'offline'].includes(status)) {
    return res.status(400).json({ message: 'Invalid status' });
  }

  try {
    const agent = await User.findOneAndUpdate(
      { id: agentId, role: 'agent' },
      { $set: { status, lastSeen: new Date() } },
      { new: true }
    ).select('-password');

    if (!agent) return res.status(404).json({ message: 'Agent not found' });
    res.json(agent);
  } catch (err) {
    next(err);
  }
});

module.exports = router;