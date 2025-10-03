const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { User } = require('../models');
const { JWT_SECRET, SALT_ROUNDS } = require('../config/environment');
const { validate, registerValidation } = require('../middleware/validation');

const router = express.Router();

// Register
router.post('/register', registerValidation, validate, async (req, res, next) => {
  const { name, email, password, phone, addresses } = req.body;
  try {
    const existing = await User.findOne({ email });
    if (existing) return res.status(409).json({ message: 'Email already registered' });


    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

    // Enforce only one default address if addresses are provided
    let processedAddresses = Array.isArray(addresses) ? addresses.map(addr => ({ ...addr })) : [];
    if (processedAddresses.length > 0) {
      const defaultCount = processedAddresses.filter(a => a.default === true).length;
      if (defaultCount > 1) {
        // If more than one default, set only the first as default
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

    const user = new User({ id: uuidv4(), name, email, password: hashedPassword, phone, addresses: processedAddresses });
    await user.save();

    const userObj = user.toObject();
    delete userObj.password;
    res.status(201).json(userObj);
  } catch (err) {
    next(err);
  }
});

// Login
router.post('/login', async (req, res, next) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });

  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ message: 'Invalid credentials' });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ message: 'Invalid credentials' });

    const payload = { id: user.id, email: user.email, role: user.role, name: user.name };
    const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: '1d' });

    const userDetails = {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      phone: user.phone,
      addresses: user.addresses,
    };

    res.json({ accessToken, user: userDetails });
  } catch (err) {
    next(err);
  }
});

module.exports = router;