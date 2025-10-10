# Ticketing System Backend - Refactored

This project has been refactored from a monolithic `index.js` file into a well-organized, modular structure.

## Project Structure

```
backend/
├── app.js                    # Main application entry point
├── package.json              # Project dependencies and scripts
├── config/                   # Configuration files
│   ├── database.js          # MongoDB connection
│   ├── environment.js       # Environment variables validation
│   └── socket.js            # Socket.IO configuration
├── middleware/               # Express middleware
│   ├── auth.js              # Authentication & authorization
│   ├── errorHandler.js      # Global error handling
│   ├── socketHandler.js     # Socket.IO connection handling
│   ├── upload.js            # File upload configuration
│   └── validation.js        # Input validation
├── models/                   # Mongoose schemas
│   ├── index.js             # Model exports
│   ├── Counter.js           # Ticket number counter
│   ├── Notification.js      # User notifications
│   ├── Queue.js             # Service queues
│   ├── SLARule.js          # SLA rules
│   ├── Ticket.js           # Support tickets
│   └── User.js             # User accounts
├── routes/                   # API routes
│   ├── agents.js            # Agent management
│   ├── analytics.js         # Dashboard analytics
│   ├── auth.js              # Authentication
│   ├── notifications.js     # User notifications
│   ├── queues.js            # Queue management
│   ├── slaRules.js          # SLA rule management
│   ├── tickets.js           # Ticket operations
│   └── users.js             # User management
├── utils/                    # Utility functions
│   ├── notificationUtils.js # Notification helpers
│   ├── startupUtils.js      # Application startup
│   └── ticketUtils.js       # Ticket number generation
└── uploads/                  # File uploads directory
```

## Features

### Modular Architecture
- **Separation of Concerns**: Each module has a specific responsibility
- **Maintainability**: Easy to locate and modify specific functionality
- **Scalability**: Simple to add new features without affecting existing code
- **Testability**: Individual modules can be tested in isolation

### Configuration Management
- Environment variable validation on startup
- Database connection management
- Socket.IO configuration with CORS support

### Authentication & Authorization
- JWT-based authentication
- Role-based authorization (customer, agent, supervisor, admin)
- Protected routes with middleware

### API Routes
- **Authentication**: `/auth` - Login and registration
- **Users**: `/users` - User management and settings
- **Agents**: `/agents` - Agent status and management
- **Tickets**: `/tickets` - Ticket CRUD operations
- **Queues**: `/queues` - Service queue management
- **Notifications**: `/notifications` - User notifications
- **Analytics**: `/analytics` - Dashboard and reporting
- **SLA Rules**: `/sla-rules` - Service level agreements

### Real-time Features
- Socket.IO integration for live updates
- Agent status tracking
- Real-time ticket notifications
- Queue-based agent notifications

### File Management
- Multer-based file uploads
- Attachment support for tickets
- Static file serving

### Error Handling
- Centralized error handling middleware
- Consistent error responses
- Logging for debugging

## Getting Started

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Environment Setup**
   Create a `.env` file with required variables:
   ```
   MONGO_URI=mongodb://localhost:27017/ticketing
   JWT_SECRET=your-secret-key
   CLIENT_URL=http://localhost:3000
   PORT=4003
   ```

3. **Run the Application**
   ```bash
   # Development mode with auto-restart
   npm run dev
   
   # Production mode
   npm start
   ```

## API Documentation

The API maintains the same endpoints as the original monolithic version:

- `POST /auth/register` - User registration
- `POST /auth/login` - User login
- `GET /tickets` - Get tickets (filtered by user role)
- `POST /tickets` - Create new ticket
- `GET /users` - Get all users (admin/supervisor only)
- `GET /analytics/dashboard` - Dashboard analytics
- And many more...

## Benefits of Refactoring

1. **Code Organization**: Clear separation of concerns makes the codebase easier to navigate
2. **Maintainability**: Changes to specific features are isolated to their respective modules
3. **Collaboration**: Multiple developers can work on different modules simultaneously
4. **Testing**: Individual components can be unit tested more easily
5. **Reusability**: Utility functions and middleware can be reused across different routes
6. **Performance**: Better code splitting and potential for lazy loading
7. **Documentation**: Each module can be documented independently

## Migration Notes

- All original functionality has been preserved
- API endpoints remain unchanged
- Database schemas are identical
- Environment variables work the same way
- Socket.IO functionality is maintained

The refactored code maintains 100% backward compatibility while providing a much cleaner and more maintainable architecture.