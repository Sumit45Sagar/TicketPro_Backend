const express = require('express');
const cors = require('cors');
const http = require('http');
const path = require('path');

// Import configurations
const { validateEnvironment, PORT, CLIENT_URL } = require('./config/environment');
const connectDB = require('./config/database');
const { initializeSocket } = require('./config/socket');

// Import middleware
const errorHandler = require('./middleware/errorHandler');
const handleSocketConnections = require('./middleware/socketHandler');

// Import utilities
const { syncTicketCounter } = require('./utils/startupUtils');

// Import routes
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const agentRoutes = require('./routes/agents');
const ticketRoutes = require('./routes/tickets');
const queueRoutes = require('./routes/queues');
const notificationRoutes = require('./routes/notifications');
const analyticsRoutes = require('./routes/analytics');
const slaRuleRoutes = require('./routes/slaRules');

// Validate environment variables
validateEnvironment();

// Initialize Express app
const app = express();
const server = http.createServer(app);

// Initialize Socket.IO
const io = initializeSocket(server, CLIENT_URL);

// Handle Socket.IO connections
handleSocketConnections(io);

// Middleware
app.use(cors());
app.use(express.json());

// Serve static files from the 'uploads' directory
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
app.use('/auth', authRoutes);
app.use('/users', userRoutes);
app.use('/agents', agentRoutes);
app.use('/tickets', ticketRoutes);
app.use('/queues', queueRoutes);
app.use('/notifications', notificationRoutes);
app.use('/analytics', analyticsRoutes);
app.use('/sla-rules', slaRuleRoutes);

// Root endpoint
app.get('/', (req, res) => {
  res.send('Ticketing System API is running...');
});

// Error handling middleware (must be last)
app.use(errorHandler);

// Start server
const startServer = async () => {
  try {
    // Connect to database
    await connectDB();
    
    // Sync ticket counter
    await syncTicketCounter();
    
    // Start listening
    server.listen(PORT, () => {
      console.log(`API running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();