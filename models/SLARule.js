const mongoose = require('mongoose');

const slaRuleSchema = new mongoose.Schema({
  id: { type: String, unique: true, required: true },
  queue_id: { type: String, default: null }, // optional
  target_wait_m: { type: Number, required: true },
  target_service_m: { type: Number, required: true },
  warn_after_m: { type: Number, required: true },
  escalate_after_m: { type: Number, required: true },
  active: { type: Boolean, default: true }
});

const SLARule = mongoose.model('SLARule', slaRuleSchema);

module.exports = SLARule;