// Centralized Error Handler
const errorHandler = (err, req, res, next) => {
  console.error(err.stack); // Log error for debugging
  res.status(500).json({ message: 'An unexpected error occurred on the server.' });
};

module.exports = errorHandler;