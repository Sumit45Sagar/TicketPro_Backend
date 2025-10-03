const { Ticket, Counter } = require('../models');

// Sync ticket counter on startup
const syncTicketCounter = async () => {
  try {
    // Find the highest ticketNumber in the tickets collection
    const latestTicket = await Ticket.findOne({ ticketNumber: { $exists: true } })
      .sort({ ticketNumber: -1 });
    
    if (latestTicket && latestTicket.ticketNumber) {
      // Extract the numeric part
      const match = latestTicket.ticketNumber.match(/TKT-(\d+)/);
      if (match) {
        const highest = parseInt(match[1], 10);
        // Update the counter if needed
        await Counter.findByIdAndUpdate(
          { _id: 'ticketNumber' },
          { $set: { sequence_value: highest } },
          { upsert: true }
        );
        console.log(`Ticket counter synced to ${highest}`);
      }
    }
  } catch (err) {
    console.error('Error syncing ticket counter:', err);
  }
};

module.exports = {
  syncTicketCounter
};