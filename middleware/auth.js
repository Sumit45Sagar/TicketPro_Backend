

const admin = require('../config/firebase');
const { User } = require('../models');


const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.sendStatus(401);

  try {
    const decodedToken = await admin.auth().verifyIdToken(token);
    // Fetch user from your DB using email from Firebase token
    const user = await User.findOne({ email: decodedToken.email });
    if (!user) return res.sendStatus(403);
    // Merge Firebase and DB user info
    req.user = {
      ...decodedToken,
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      // add other fields as needed
    };
    next();
  } catch (err) {
    return res.sendStatus(403);
  }
};

const authorizeRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Access denied for this role' });
    }
    next();
  };
};

module.exports = {
  authenticateToken,
  authorizeRole
};