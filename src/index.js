// --- IMPORTS ---
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
require('dotenv').config(); // Loads variables from .env file



// --- INITIALIZATION & MIDDLEWARE ---
const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 4003;
const saltRounds = 10; // For bcrypt password hashing



// --- MONGODB CONNECTION ---
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected successfully.'))
  .catch((err) => console.error('MongoDB connection error:', err));

// --- MONGOOSE SCHEMAS ---

// New Schema for Service Queues
const queueSchema = new mongoose.Schema({
  id: { type: String, unique: true, required: true },
  name: { type: String, required: true },
  description: String,
  agents: [{ type: String }], // Array of agent user IDs assigned to this queue
  sla: {
    resolutionTimeHours: { type: Number, default: 24 }
  }
});

const userSchema = new mongoose.Schema({
  id: { type: String, unique: true, required: true },
  name: String,
  email: { type: String, unique: true, required: true },
  password: { type: String, required: true }, // Passwords will be hashed
  phone: String,
  role: {
    type: String,
    enum: ['customer', 'agent', 'supervisor', 'admin'],
    default: 'customer',
  },
  // New field to link agents/supervisors to queues they manage
  assignedQueues: [{ type: String }] // Array of queue IDs
});

const messageSchema = new mongoose.Schema({
  id: { type: String, required: true },
  content: String,
  senderId: String,
  senderRole: String,
  timestamp: { type: Date, default: Date.now },
});

const bpfStageSchema = new mongoose.Schema({
  id: { type: String, required: true },
  name: String,
  status: String, // e.g., 'active', 'completed', 'skipped'
  completedAt: Date,
}, { _id: false });

const ticketSchema = new mongoose.Schema({
  id: { type: String, unique: true, required: true },
  userId: { type: String, required: true }, // ID of the customer who created it
  queueId: { type: String, required: true }, // ID of the queue it belongs to
  assigneeId: { type: String, default: null }, // ID of the agent it's assigned to
  subject: String,
  description: String,
  status: { type: String, default: 'open' }, // e.g., 'open', 'in-progress', 'closed'
  priority: String,
  createdAt: { type: Date, default: Date.now },
  dueDate: Date, // SLA due date, calculated on creation
  slaBreached: { type: Boolean, default: false },
  messages: [messageSchema],
  activityLog: [Object],
  bpfStages: [bpfStageSchema],
});

// --- MODELS ---
const User = mongoose.model('User', userSchema);
const Ticket = mongoose.model('Ticket', ticketSchema);
const Queue = mongoose.model('Queue', queueSchema);

// --- AUTHENTICATION & AUTHORIZATION MIDDLEWARE ---
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (token == null) return res.sendStatus(401);

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) return res.sendStatus(403);
    req.user = user; // user payload from JWT
    next();
  });
};

const authorizeRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Access denied for this role' });
    }
    next();
  };
};

// --- AUTH ENDPOINTS ---
app.post('/auth/register', async (req, res) => {
  const { name, email, password, phone } = req.body;
  if (!name || !email || !password) return res.status(400).json({ message: 'Name, email, and password are required' });

  try {
    const existing = await User.findOne({ email });
    if (existing) return res.status(409).json({ message: 'Email already registered' });
    
    const hashedPassword = await bcrypt.hash(password, saltRounds);
    const user = new User({ id: uuidv4(), name, email, password: hashedPassword, phone });
    await user.save();
    
    const userObj = user.toObject();
    delete userObj.password;
    res.status(201).json(userObj);
  } catch (err) {
    res.status(500).json({ message: 'Registration error', error: err.message });
  }
});

app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });

  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ message: 'Invalid credentials' });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ message: 'Invalid credentials' });
    
    const payload = { id: user.id, email: user.email, role: user.role, name: user.name };
    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1d' });
    
    res.json({ accessToken });
  } catch (err) {
    res.status(500).json({ message: 'Login error', error: err.message });
  }
});

// --- USER MANAGEMENT ENDPOINTS (ADMIN) ---
app.get('/users', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res) => {
    try {
      const users = await User.find().select('-password');
      res.json(users);
    } catch (err) {
      res.status(500).json({ message: 'Error fetching users', error: err.message });
    }
});

// NEW: Add user creation endpoint for admins
app.post('/users', authenticateToken, authorizeRole('admin'), async (req, res) => {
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
        const hashedPassword = await bcrypt.hash(password, saltRounds);
        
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

app.put('/users/:userId', authenticateToken, authorizeRole('admin'), async (req, res) => {
    // Note: Add validation for role and other fields
    const { name, phone, role } = req.body;
    try {
        const updatedUser = await User.findOneAndUpdate(
            { id: req.params.userId },
            { $set: { name, phone, role } },
            { new: true }
        ).select('-password');

        if (!updatedUser) return res.status(404).json({ message: 'User not found' });
        res.json(updatedUser);
    } catch (err) {
        res.status(500).json({ message: 'Error updating user', error: err.message });
    }
});

app.delete('/users/:userId', authenticateToken, authorizeRole('admin'), async (req, res) => {
    try {
        const result = await User.deleteOne({ id: req.params.userId });
        if (result.deletedCount === 0) return res.status(404).json({ message: 'User not found' });
        res.status(200).json({ message: 'User deleted successfully' });
    } catch (err) {
        res.status(500).json({ message: 'Error deleting user', error: err.message });
    }
});

// --- QUEUE MANAGEMENT ENDPOINTS (ADMIN/SUPERVISOR) ---
app.post('/queues', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res) => {
    const { name, description, slaHours } = req.body;
    if(!name) return res.status(400).json({ message: 'Queue name is required' });

    try {
        const queue = new Queue({ 
            id: uuidv4(), 
            name, 
            description, 
            sla: { resolutionTimeHours: slaHours } 
        });
        await queue.save();
        res.status(201).json(queue);
    } catch(err) {
        res.status(500).json({ message: 'Error creating queue', error: err.message });
    }
});

// FIXED: Remove role authorization so customers can access queues when creating tickets
app.get('/queues', authenticateToken, async (req, res) => {
    try {
        const queues = await Queue.find();
        res.json(queues);
    } catch(err) {
        res.status(500).json({ message: 'Error fetching queues', error: err.message });
    }
});

app.post('/queues/:queueId/assign-agent', authenticateToken, authorizeRole('admin', 'supervisor'), async (req, res) => {
    const { agentId } = req.body;
    const { queueId } = req.params;
    if (!agentId) return res.status(400).json({ message: 'Agent ID is required' });

    try {
        // Add agent to queue
        const queueUpdate = await Queue.updateOne({ id: queueId }, { $addToSet: { agents: agentId } });
        // Add queue to agent's profile
        const userUpdate = await User.updateOne({ id: agentId, role: 'agent' }, { $addToSet: { assignedQueues: queueId } });

        if(queueUpdate.nModified === 0 && userUpdate.nModified === 0) {
            return res.status(404).json({ message: 'Queue or Agent not found, or agent already assigned.' });
        }
        res.json({ message: 'Agent assigned successfully' });
    } catch(err) {
        res.status(500).json({ message: 'Error assigning agent', error: err.message });
    }
});

// --- TICKET ENDPOINTS ---
app.post('/tickets', authenticateToken, async (req, res) => {
  const { subject, description, priority, queueId } = req.body;
  if (!subject || !description || !queueId) return res.status(400).json({ message: 'Subject, description, and queueId are required' });

  try {
    const queue = await Queue.findOne({ id: queueId });
    if (!queue) return res.status(404).json({ message: 'Queue not found' });
    
    const createdAt = new Date();
    const dueDate = new Date(createdAt.getTime() + queue.sla.resolutionTimeHours * 60 * 60 * 1000);

    const ticket = new Ticket({
      id: uuidv4(),
      userId: req.user.id,
      queueId,
      subject,
      description,
      priority: priority || 'medium',
      createdAt,
      dueDate,
      activityLog: [{ type: 'created', description: 'Ticket created', timestamp: new Date() }],
    });

    await ticket.save();
    res.status(201).json(ticket);
  } catch (err) {
    res.status(500).json({ message: 'Error creating ticket', error: err.message });
  }
});

app.get('/tickets', authenticateToken, async (req, res) => {
    try {
        let query = {};
        const { role, id } = req.user;

        if (role === 'customer') {
            query.userId = id;
        } else if (role === 'agent') {
            const agent = await User.findOne({ id });
            query.queueId = { $in: agent.assignedQueues };
        } // For admin/supervisor, query is empty {}, fetching all tickets.

        const tickets = await Ticket.find(query).sort({ createdAt: -1 });
        res.json(tickets);
    } catch(err) {
        res.status(500).json({ message: 'Error fetching tickets', error: err.message });
    }
});

app.get('/tickets/:ticketId', authenticateToken, async (req, res) => {
    try {
        const ticket = await Ticket.findOne({ id: req.params.ticketId });
        if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
        
        // Security check: Customer can only see their own tickets
        if (req.user.role === 'customer' && ticket.userId !== req.user.id) {
            return res.status(403).json({ message: 'Access denied' });
        }
        res.json(ticket);
    } catch (err) {
        res.status(500).json({ message: 'Error fetching ticket', error: err.message });
    }
});

app.put('/tickets/:ticketId', authenticateToken, async (req, res) => {
    // Agent/Admin can update status, priority, etc. Customer can't.
    // NOTE: Add more granular role-based logic here for what fields can be updated.
    const { status, priority, description } = req.body;
    try {
        const ticket = await Ticket.findOne({ id: req.params.ticketId });
        if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
        
        if(req.user.role === 'customer') {
            return res.status(403).json({ message: 'Customers cannot modify ticket properties.' });
        }
        
        if (status) ticket.status = status;
        if (priority) ticket.priority = priority;
        if (description) ticket.description = description;

        ticket.activityLog.push({ 
            type: 'updated', 
            description: `Ticket updated by ${req.user.email}`, 
            timestamp: new Date()
        });

        await ticket.save();
        res.json(ticket);
    } catch (err) {
        res.status(500).json({ message: 'Error updating ticket', error: err.message });
    }
});

app.post('/tickets/:ticketId/messages', authenticateToken, async (req, res) => {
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
    res.status(201).json(message);
  } catch (err) {
    res.status(500).json({ message: 'Error adding message', error: err.message });
  }
});

app.post('/tickets/:ticketId/assign', authenticateToken, authorizeRole('agent', 'supervisor', 'admin'), async (req, res) => {
    try {
        const ticket = await Ticket.findOne({ id: req.params.ticketId });
        if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
        
        ticket.assigneeId = req.user.id;
        ticket.status = 'in-progress';
        ticket.activityLog.push({
            type: 'assignment',
            description: `Ticket assigned to ${req.user.email}`,
            timestamp: new Date(),
        });
        
        await ticket.save();
        res.json(ticket);
    } catch (err) {
        res.status(500).json({ message: 'Error assigning ticket', error: err.message });
    }
});

// --- ROOT & SERVER LISTENER ---
app.get('/', (req, res) => {
  res.send('Ticketing System API is running...');
});

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});

