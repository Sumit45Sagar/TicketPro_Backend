const { Counter } = require('../models');

// Race-condition-safe utility function to generate ticket numbers
const generateTicketNumber = async () => {
  const counter = await Counter.findByIdAndUpdate(
    { _id: 'ticketNumber' },
    { $inc: { sequence_value: 1 } },
    { new: true, upsert: true }
  );
  return `TKT-${String(counter.sequence_value).padStart(4, '0')}`;
};

module.exports = {
  generateTicketNumber
};