const { body, validationResult } = require('express-validator');

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

const registerValidation = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('email').isEmail().normalizeEmail().withMessage('A valid email is required'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters long'),
  body('addresses').optional().isArray().withMessage('Addresses must be an array'),
  body('addresses.*.label').optional().isString().withMessage('Address label must be a string'),
  body('addresses.*.name').optional().isString().withMessage('Address name must be a string'),
  body('addresses.*.line1').optional().isString().withMessage('Address line1 must be a string'),
  body('addresses.*.line2').optional().isString().withMessage('Address line2 must be a string'),
  body('addresses.*.city').optional().isString().withMessage('Address city must be a string'),
  body('addresses.*.state').optional().isString().withMessage('Address state must be a string'),
  body('addresses.*.postalCode').optional().isString().withMessage('Address postalCode must be a string'),
  body('addresses.*.country').optional().isString().withMessage('Address country must be a string'),
  body('addresses.*.phone').optional().isString().withMessage('Address phone must be a string'),
  body('addresses.*.email').optional().isEmail().withMessage('Address email must be valid'),
  body('addresses.*.default').optional().isBoolean().withMessage('Address default must be a boolean'),
];

const ticketValidation = [
  body('subject').trim().notEmpty().withMessage('Subject is required'),
  body('description').trim().notEmpty().withMessage('Description is required'),
  body('email').optional().isEmail().normalizeEmail().withMessage('Invalid email format'),
];

module.exports = {
  validate,
  registerValidation,
  ticketValidation
};