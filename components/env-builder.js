const crypto = require('crypto');
const fs = require('fs-extra');
const path = require('path');

async function generateEnvFiles(projectPath, config) {
  await fs.writeFile(path.join(projectPath, 'app', '.env'), buildAppEnv(config));
  await fs.writeFile(path.join(projectPath, 'server', '.env'), buildServerEnv(config));
}

function buildAppEnv(config) {
  return [
    `API_URL=${config.apiUrl}`,
    `PORT=${config.appPort}`,
  ].join('\n') + '\n';
}

function buildServerEnv(config) {
  const dbLines = [];

  if (config.dbType === 'mongodb') {
    dbLines.push(`DB_URI=${config.mongoUri}`);
  } else {
    dbLines.push(`DB_URI=${config.dbUri}`);
    if (config.setupReplica && config.dbReplicaUri) {
      dbLines.push(`DB_REPLICA_URIS=${config.dbReplicaUri}`);
    }
  }

  return [
    ...dbLines,
    `REDIS_URI=${config.redisUri}`,
    'DEFAULT_TTL=5',
    'REDIS_RUNTIME_CACHE=false',
    'REDIS_USER_CACHE_LIMIT_MB=30',
    'REDIS_USER_CACHE_MAX_VALUE_BYTES=0',
    `NODE_NAME=${toNodeName(config.projectName)}`,
    `PORT=${config.serverPort}`,
    `SECRET_KEY=${crypto.randomBytes(32).toString('hex')}`,
    'SALT_ROUNDS=10',
    'ACCESS_TOKEN_EXP=15m',
    'REFRESH_TOKEN_NO_REMEMBER_EXP=1d',
    'REFRESH_TOKEN_REMEMBER_EXP=7d',
    `ADMIN_EMAIL=${config.adminEmail}`,
    `ADMIN_PASSWORD=${config.adminPassword}`,
    'NODE_ENV=development',
    'BOOTSTRAP_VERBOSE=0',
  ].join('\n') + '\n';
}

function toNodeName(projectName) {
  return projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'enfyra';
}

module.exports = {
  generateEnvFiles,
  buildAppEnv,
  buildServerEnv,
};
