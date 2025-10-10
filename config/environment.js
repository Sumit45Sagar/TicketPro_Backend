require('dotenv').config();

// Environment Variable Check
const validateEnvironment = () => {
  const requiredEnvVars = ['MONGO_URI', 'JWT_SECRET', 'CLIENT_URL'];
  
  for (const varName of requiredEnvVars) {
    if (!process.env[varName]) {
      console.error(`FATAL ERROR: Environment variable "${varName}" is not defined.`);
      process.exit(1);
    }
  }
  
  console.log('Environment variables validated successfully.');
};

module.exports = {
  validateEnvironment,
  PORT: process.env.PORT || 4003,
  CLIENT_URL: process.env.CLIENT_URL || "http://localhost:3000",
  JWT_SECRET: process.env.JWT_SECRET,
  MONGO_URI: process.env.MONGO_URI,
  SALT_ROUNDS: 10
};