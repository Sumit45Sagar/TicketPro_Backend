const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { SLARule } = require('../models');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

const router = express.Router();

// Get all SLA rules
router.get('/', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  try {
    const rules = await SLARule.find();
    res.json(rules);
  } catch (err) {
    next(err);
  }
});

// Create SLA rule
router.post('/', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  const { queue_id, target_wait_m, target_service_m, warn_after_m, escalate_after_m, active } = req.body;
  if (!queue_id || !target_wait_m || !target_service_m || !warn_after_m || !escalate_after_m) {
    return res.status(400).json({ message: 'Missing required fields' });
  }
  try {
    const rule = new SLARule({
      id: uuidv4(),
      queue_id,
      target_wait_m,
      target_service_m,
      warn_after_m,
      escalate_after_m,
      active: active !== undefined ? active : true
    });
    await rule.save();
    res.status(201).json(rule);
  } catch (err) {
    next(err);
  }
});

// Get single SLA rule
router.get('/:ruleId', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  try {
    const rule = await SLARule.findOne({ id: req.params.ruleId });
    if (!rule) return res.status(404).json({ message: 'SLA Rule not found' });
    res.json(rule);
  } catch (err) {
    next(err);
  }
});

// Update SLA rule
router.put('/:ruleId', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  try {
    const updateFields = { ...req.body };
    delete updateFields.id;
    const rule = await SLARule.findOneAndUpdate(
      { id: req.params.ruleId },
      { $set: updateFields },
      { new: true }
    );
    if (!rule) return res.status(404).json({ message: 'SLA Rule not found' });
    res.json(rule);
  } catch (err) {
    next(err);
  }
});

// Delete SLA rule
router.delete('/:ruleId', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  try {
    const result = await SLARule.deleteOne({ id: req.params.ruleId });
    if (result.deletedCount === 0) return res.status(404).json({ message: 'SLA Rule not found' });
    res.json({ message: 'SLA Rule deleted successfully' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;