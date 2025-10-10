const express = require('express');

const { v4: uuidv4 } = require('uuid');
const { User } = require('../models');
const admin = require('../config/firebase');
const { validate, registerValidation } = require('../middleware/validation');

const router = express.Router();

// Register (Firebase Auth)
router.post('/register', registerValidation, validate, async (req, res, next) => {
  const { idToken, name, phone, addresses } = req.body;
  if (!idToken) return res.status(400).json({ message: 'Firebase ID token is required' });
  try {
    // Verify Firebase ID token
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    const email = decodedToken.email;
    if (!email) return res.status(400).json({ message: 'Email not found in token' });

    let user = await User.findOne({ email });
    if (user) {
      // Return a structured user object if already exists
      const userObj = {
        id: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
        phone: user.phone,
        addresses: user.addresses,
        avatarUrl: user.avatarUrl,
        // add other fields as needed
      };
      return res.status(200).json({ user: userObj });
    }

    // Enforce only one default address if addresses are provided
    let processedAddresses = Array.isArray(addresses) ? addresses.map(addr => ({ ...addr })) : [];
    if (processedAddresses.length > 0) {
      const defaultCount = processedAddresses.filter(a => a.default === true).length;
      if (defaultCount > 1) {
        let found = false;
        processedAddresses = processedAddresses.map(addr => {
          if (addr.default && !found) {
            found = true;
            return { ...addr, default: true };
          }
          return { ...addr, default: false };
        });
      }
    }

    user = new User({ id: uuidv4(), name, email, phone, addresses: processedAddresses });
    await user.save();
    const userObj = {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      phone: user.phone,
      addresses: user.addresses,
      avatarUrl: user.avatarUrl,
      // add other fields as needed
    };
    res.status(201).json({ user: userObj });
  } catch (err) {
    next(err);
  }
});

// Login (Firebase Auth)
router.post('/login', async (req, res, next) => {
  const { idToken } = req.body;
  if (!idToken) return res.status(400).json({ message: 'Firebase ID token is required' });
  try {
    // Verify Firebase ID token
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    const email = decodedToken.email;
    if (!email) return res.status(400).json({ message: 'Email not found in token' });

    // Get Firebase user to check email verification
    const firebaseUser = await admin.auth().getUser(decodedToken.uid);
    if (!firebaseUser.emailVerified) {
      return res.status(403).json({ message: 'Please verify your email before logging in.' });
    }

    let user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: 'User not found. Please register.' });
    }
    // Return a structured user object
    const userObj = {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      phone: user.phone,
      addresses: user.addresses,
      avatarUrl: user.avatarUrl,
      // add other fields as needed
    };
    res.json({ user: userObj });
  } catch (err) {
    next(err);
  }
});

module.exports = router;