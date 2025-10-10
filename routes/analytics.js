const express = require('express');
const { Ticket, User, Queue } = require('../models');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

const router = express.Router();

// Dashboard analytics for supervisors/admins
router.get('/dashboard', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res, next) => {
  try {
    const { timeframe = '24h', queueId, agentId, serviceType } = req.query;
    let dateFilter = {};
    
    switch (timeframe) {
      case '24h':
        dateFilter = { createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } };
        break;
      case '7d':
        dateFilter = { createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } };
        break;
      case '30d':
        dateFilter = { createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } };
        break;
    }
    
    if (queueId) dateFilter.queueId = queueId;
    if (agentId) dateFilter.assigneeId = agentId;
    if (serviceType) dateFilter['customerInfo.service'] = serviceType;

    // Basic stats by status
    const statusList = ['waiting', 'active', 'assigned', 'in_progress', 'resolved', 'closed', 'cancelled'];
    const statusCounts = Object.fromEntries(await Promise.all(
      statusList.map(async s => [s, await Ticket.countDocuments({ ...dateFilter, status: s })])
    ));
    const totalTickets = await Ticket.countDocuments(dateFilter);
    const slaBreachedTickets = await Ticket.countDocuments({ ...dateFilter, slaBreached: true });

    // Trend data (previous period)
    let prevDateFilter = {};
    if (dateFilter.createdAt) {
      const now = new Date();
      const diff = now - dateFilter.createdAt.$gte;
      prevDateFilter = { ...dateFilter, createdAt: { $gte: new Date(dateFilter.createdAt.$gte - diff), $lt: dateFilter.createdAt.$gte } };
    }
    const prevTotalTickets = prevDateFilter.createdAt ? await Ticket.countDocuments(prevDateFilter) : null;

    // Agent stats
    const agentStats = await User.aggregate([
      { $match: { role: 'agent' } },
      {
        $project: {
          id: 1,
          name: 1,
          email: 1,
          assignedQueues: 1,
          status: 1,
          'statistics.ticketsServed': 1,
          'statistics.avgServiceTime': 1,
          'statistics.currentWorkload': 1
        }
      }
    ]);

    // Top agents by tickets served
    const topAgents = [...agentStats].sort((a, b) => (b.statistics?.ticketsServed || 0) - (a.statistics?.ticketsServed || 0)).slice(0, 5);

    // Tickets by priority
    const priorityStats = await Ticket.aggregate([
      { $match: dateFilter },
      { $group: { _id: '$priority', count: { $sum: 1 } } }
    ]);

    // Tickets by queue
    const queueStats = await Ticket.aggregate([
      { $match: dateFilter },
      {
        $lookup: {
          from: 'queues',
          localField: 'queueId',
          foreignField: 'id',
          as: 'queue'
        }
      },
      { $unwind: '$queue' },
      { $group: { _id: { name: '$queue.name', id: '$queue.id' }, count: { $sum: 1 } } }
    ]);

    // Hourly ticket creation
    const hourlyStats = await Ticket.aggregate([
      { $match: dateFilter },
      {
        $group: {
          _id: { $hour: '$createdAt' },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id': 1 } }
    ]);

    // Average resolution time
    const avgResolution = await Ticket.aggregate([
      { $match: { ...dateFilter, actualResolutionTime: { $exists: true } } },
      { $group: { _id: null, avg: { $avg: '$actualResolutionTime' } } }
    ]);
    const avgResolutionTime = avgResolution[0]?.avg || 0;

    // Average first response time
    const avgFirstResponse = await Ticket.aggregate([
      { $match: { ...dateFilter, activityLog: { $exists: true, $ne: [] } } },
      {
        $project: {
          firstResponse: {
            $arrayElemAt: [
              {
                $filter: {
                  input: '$activityLog',
                  as: 'log',
                  cond: { $eq: ['$$log.type', 'message'] }
                }
              },
              0
            ]
          },
          createdAt: 1
        }
      },
      {
        $project: {
          diff: {
            $cond: [
              { $ifNull: ['$firstResponse', false] },
              { $divide: [{ $subtract: ['$firstResponse.timestamp', '$createdAt'] }, 1000 * 60] },
              null
            ]
          }
        }
      },
      { $group: { _id: null, avg: { $avg: '$diff' } } }
    ]);
    const avgFirstResponseTime = avgFirstResponse[0]?.avg || 0;

    // SLA compliance rate
    const slaCompliantTickets = await Ticket.countDocuments({ ...dateFilter, slaBreached: false, status: { $in: ['resolved', 'closed'] } });
    const slaComplianceRate = totalTickets > 0 ? ((slaCompliantTickets / totalTickets) * 100).toFixed(1) : 0;

    // Customer satisfaction
    const avgSatisfaction = await Ticket.aggregate([
      { $match: { ...dateFilter, customerSatisfactionRating: { $exists: true, $ne: null } } },
      { $group: { _id: null, avg: { $avg: '$customerSatisfactionRating' } } }
    ]);
    const avgCustomerSatisfaction = avgSatisfaction[0]?.avg || null;

    // Recent tickets
    const recentTickets = await Ticket.find(dateFilter).sort({ createdAt: -1 }).limit(10).select('id ticketNumber subject status priority createdAt assigneeId');

    res.json({
      overview: {
        totalTickets,
        ...statusCounts,
        slaBreachedTickets,
        resolutionRate: totalTickets > 0 ? ((statusCounts.closed / totalTickets) * 100).toFixed(1) : 0,
        prevTotalTickets,
        avgResolutionTime,
        avgFirstResponseTime,
        slaComplianceRate,
        avgCustomerSatisfaction
      },
      agents: agentStats,
      topAgents,
      priority: priorityStats,
      queues: queueStats,
      hourlyActivity: hourlyStats,
      recentTickets
    });
  } catch (err) {
    next(err);
  }
});

// Customer analytics
router.get('/customer', authenticateToken, async (req, res, next) => {
  try {

    const { id, uid, email } = req.user;
    const { timeframe = '30d' } = req.query;
    let baseFilter = {
      $or: [
        { userId: id },
        { userId: uid },
        { 'customerInfo.email': email }
      ]
    };
    if (timeframe === '30d') {
      baseFilter.createdAt = { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) };
    }

    const totalTickets = await Ticket.countDocuments(baseFilter);
    const openTickets = await Ticket.countDocuments({ ...baseFilter, status: { $in: ['active', 'assigned', 'in_progress'] } });
    const resolvedTickets = await Ticket.countDocuments({ ...baseFilter, status: { $in: ['resolved', 'closed'] } });

    const recentTickets = await Ticket.find(baseFilter)
      .sort({ createdAt: -1 })
      .limit(5)
      .select('id ticketNumber subject status priority createdAt');

    res.json({
      overview: {
        totalTickets,
        openTickets,
        resolvedTickets,
        pendingTickets: totalTickets - resolvedTickets
      },
      recentTickets
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;