const express = require('express');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const { User } = require('../models');
const { SALT_ROUNDS } = require('../config/environment');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

const router = express.Router();

// Get all users (admin/supervisor only)
router.get('/', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  try {
    const users = await User.find().select('-password');
    res.json(users);
  } catch (err) {
    next(err);
  }
});

// Create user (admin only)
router.post('/', authenticateToken, authorizeRole('admin'), async (req, res) => {
  const { name, email, password, phone, role } = req.body;
  if (!name || !email || !password || !role) {
    return res.status(400).json({ message: 'Name, email, password, and role are required' });
  }

  try {
    // Check if email already exists
    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({ message: 'Email already registered' });
    }

    // Validate role
    const validRoles = ['customer', 'agent', 'supervisor', 'admin'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ message: 'Invalid role specified' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    // Create new user
    const user = new User({
      id: uuidv4(),
      name,
      email,
      password: hashedPassword,
      phone,
      role
    });

    await user.save();

    // Return user without password
    const userObj = user.toObject();
    delete userObj.password;
    res.status(201).json(userObj);
  } catch (err) {
    res.status(500).json({ message: 'Error creating user', error: err.message });
  }
});

// Update user
router.put('/:userId', authenticateToken, async (req, res, next) => {
  const { userId } = req.params;
  // Only admin or the user themselves can update
  if (req.user.role !== 'admin' && req.user.id !== userId) {
    return res.status(403).json({ message: 'Access denied for this role' });
  }
  const { name, phone, role, addresses } = req.body;
  // Only admin can update role
  const updateFields = {};
  if (name !== undefined) updateFields.name = name;
  if (phone !== undefined) updateFields.phone = phone;
  if (role !== undefined && req.user.role === 'admin') updateFields.role = role;
  if (addresses !== undefined) {
    // Enforce only one default address
    let foundDefault = false;
    const processedAddresses = addresses.map(addr => {
      if (addr.default && !foundDefault) {
        foundDefault = true;
        return { ...addr, default: true };
      }
      return { ...addr, default: false };
    });
    updateFields.addresses = processedAddresses;
  }
  try {
    const updatedUser = await User.findOneAndUpdate(
      { id: userId },
      { $set: updateFields },
      { new: true }
    ).select('-password');
    if (!updatedUser) return res.status(404).json({ message: 'User not found' });
    res.json(updatedUser);
  } catch (err) {
    next(err);
  }
});

// Delete user
router.delete('/:userId', authenticateToken, authorizeRole('admin'), async (req, res) => {
  try {
    const result = await User.deleteOne({ id: req.params.userId });
    if (result.deletedCount === 0) return res.status(404).json({ message: 'User not found' });
    res.status(200).json({ message: 'User deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Error deleting user', error: err.message });
  }
});

// Update user password
router.put('/:userId/password', authenticateToken, async (req, res, next) => {
  const { userId } = req.params;
  const { oldPassword, newPassword } = req.body;
  // Only admin or the user themselves can change password
  if (req.user.role !== 'admin' && req.user.id !== userId) {
    return res.status(403).json({ message: 'Access denied for this role' });
  }
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ message: 'New password must be at least 6 characters long' });
  }
  try {
    const user = await User.findOne({ id: userId });
    if (!user) return res.status(404).json({ message: 'User not found' });
    // If not admin, require old password for verification
    if (req.user.role !== 'admin') {
      if (!oldPassword) {
        return res.status(400).json({ message: 'Old password is required' });
      }
      const isMatch = await bcrypt.compare(oldPassword, user.password);
      if (!isMatch) {
        return res.status(401).json({ message: 'Old password is incorrect' });
      }
    }
    const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);
    user.password = hashedPassword;
    await user.save();
    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
});

// Get user settings
router.get('/:userId/settings', authenticateToken, async (req, res, next) => {
  const { userId } = req.params;

  if (req.user.id !== userId && !['admin', 'supervisor'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Access denied' });
  }

  try {
    const user = await User.findOne({ id: userId }).select('-password -settings._id');
    if (!user) return res.status(404).json({ message: 'User not found' });

    res.json({ settings: user.settings });
  } catch (err) {
    next(err);
  }
});

// Update user settings
router.put('/:userId/settings', authenticateToken, async (req, res, next) => {
  const { userId } = req.params;
  // Only the user themselves, admin, or supervisor can update settings
  if (req.user.id !== userId && !['admin', 'supervisor', 'customer'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Access denied' });
  }
  const { notifications } = req.body;
  if (!notifications || typeof notifications !== 'object') {
    return res.status(400).json({ message: 'Notifications settings are required' });
  }
  // Only allow the specific notification fields
  const allowedFields = ['email', 'whatsapp', 'sms', 'phoneCall', 'inApp'];
  const filteredNotifications = {};
  for (const key of allowedFields) {
    if (notifications.hasOwnProperty(key)) {
      filteredNotifications[key] = notifications[key];
    }
  }
  try {
    const user = await User.findOne({ id: userId });
    if (!user) return res.status(404).json({ message: 'User not found' });
    user.settings = user.settings || {};
    user.settings.notifications = {
      ...user.settings.notifications,
      ...filteredNotifications
    };
    await user.save();
    res.json({ message: 'Settings updated successfully', settings: user.settings });
  } catch (err) {
    next(err);
  }
});

module.exports = router;