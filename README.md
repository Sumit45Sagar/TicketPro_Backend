# Customer Service Hub Backend

A simple Node.js + Express backend for the CustomerServiceHub_Frontend project.

## Features
- User authentication (login/register, demo only)
- Ticket CRUD (create, read, update, list by user)
- Message posting to tickets
- Activity logs
- In-memory data store (easy to migrate to a real DB)

## Getting Started

1. Install dependencies:
   ```
   npm install
   ```
2. Start the server:
   ```
   npm run dev
   ```
   The API will run on http://localhost:4003 by default.

## API Endpoints
- POST   /auth/register
- POST   /auth/login
- GET    /tickets?userId=...
- POST   /tickets
- PUT    /tickets/:ticketId
- POST   /tickets/:ticketId/messages

## Environment Variables
Create a `.env` file in the backend root:
```
PORT=4003
JWT_SECRET=your_secret_key
```

## Notes
- This backend uses in-memory storage for demo purposes. All data resets on server restart.
- For production, replace with a real database and proper authentication.
