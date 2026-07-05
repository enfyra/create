const fs = require('fs-extra');
const path = require('path');
const chalk = require('chalk');

function validateProjectName(input) {
  if (!input || !input.trim()) return 'Project name is required';
  if (!/^[a-zA-Z0-9-_]+$/.test(input)) return 'Only letters, numbers, - and _ allowed';
  if (fs.existsSync(path.join(process.cwd(), input))) return `Directory ${input} already exists`;
  return true;
}

function checkNodeVersion() {
  const nodeVersion = process.versions.node;
  const major = parseInt(nodeVersion.split('.')[0], 10);
  if (major !== 24) {
    console.log(chalk.red(`Node.js version ${nodeVersion} is not supported.`));
    console.log(chalk.yellow('Enfyra Server requires Node.js 24.x.'));
    process.exit(1);
  }
}

function dbUri(input) {
  if (!input.trim()) return 'Database URI is required';
  if (!input.startsWith('mysql://') && !input.startsWith('postgresql://') && !input.startsWith('postgres://')) {
    return 'Must start with mysql://, postgresql://, or postgres://';
  }
  try {
    const url = new URL(input);
    if (!url.hostname) return 'Invalid URI: hostname is required';
    if (!url.pathname || url.pathname === '/') return 'Invalid URI: database name is required';
    return true;
  } catch {
    return 'Invalid URI format';
  }
}

function mongoUri(input) {
  if (!input.trim()) return 'MongoDB URI is required';
  if (!input.startsWith('mongodb://') && !input.startsWith('mongodb+srv://')) {
    return 'Must start with mongodb:// or mongodb+srv://';
  }
  try {
    const url = new URL(input);
    if (!url.hostname) return 'Invalid URI: hostname is required';
    return true;
  } catch {
    return 'Invalid URI format';
  }
}

function redisUri(input) {
  if (!input.trim()) return 'Redis is required for Enfyra';
  if (!input.startsWith('redis://')) return 'Must start with redis://';
  return true;
}

function email(input) {
  if (!input.trim()) return 'Email is required';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) return 'Invalid email format';
  return true;
}

function adminPassword(input) {
  if (!input || input.length < 4) return 'Password must be at least 4 characters';
  return true;
}

module.exports = {
  validateProjectName,
  checkNodeVersion,
  dbUri,
  mongoUri,
  redisUri,
  email,
  adminPassword,
};
