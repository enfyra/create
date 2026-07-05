const mysql = require('mysql2/promise');
const { Client } = require('pg');
const { MongoClient } = require('mongodb');
const Redis = require('ioredis');
const chalk = require('chalk');

function parseDatabaseUri(uri) {
  const url = new URL(uri);
  const protocol = url.protocol.replace(':', '');
  const host = url.hostname;
  const port = url.port ? parseInt(url.port, 10) : (protocol === 'mysql' ? 3306 : 5432);
  const user = url.username || '';
  const password = url.password || '';
  const database = url.pathname ? url.pathname.replace(/^\//, '') : '';

  return { host, port, user, password, database };
}

async function validateDatabaseConnection(config) {
  const { dbType, dbUri, mongoUri, setupReplica, dbReplicaUri } = config;

  console.log(chalk.gray(`\nTesting ${dbType} connection...`));

  try {
    if (dbType === 'mysql') {
      await pingMysql(dbUri);
      if (setupReplica && dbReplicaUri) await pingMysql(dbReplicaUri);
    } else if (dbType === 'postgres') {
      await pingPostgres(dbUri);
      if (setupReplica && dbReplicaUri) await pingPostgres(dbReplicaUri);
    } else {
      await pingMongo(mongoUri);
    }

    console.log(chalk.green('Database connection successful'));
    return true;
  } catch (error) {
    console.log(chalk.red(`Database connection failed: ${error.message}`));
    return false;
  }
}

async function validateRedisConnection(redisUri) {
  console.log(chalk.gray('\nTesting Redis connection...'));

  const redis = new Redis(redisUri, {
    connectTimeout: 5000,
    lazyConnect: true,
    maxRetriesPerRequest: 1,
  });
  redis.on('error', () => {});

  try {
    await redis.connect();
    await redis.ping();
    console.log(chalk.green('Redis connection successful'));
    return true;
  } catch (error) {
    console.log(chalk.red(`Redis connection failed: ${error.message}`));
    return false;
  } finally {
    redis.disconnect();
  }
}

async function validateAllConnections(config) {
  console.log(chalk.cyan('\nValidating connections...'));

  const dbValid = await validateDatabaseConnection(config);
  const redisValid = await validateRedisConnection(config.redisUri);

  if (dbValid && redisValid) {
    console.log(chalk.green('\nAll connections validated successfully.\n'));
    return true;
  }

  console.log(chalk.red('\nConnection validation failed.\n'));
  return false;
}

async function pingMysql(uri) {
  const parsed = parseDatabaseUri(uri);
  const connection = await mysql.createConnection({
    host: parsed.host,
    port: parsed.port,
    user: parsed.user,
    password: parsed.password,
    connectTimeout: 5000,
  });
  await connection.ping();
  await connection.end();
}

async function pingPostgres(uri) {
  const parsed = parseDatabaseUri(uri);
  const client = new Client({
    host: parsed.host,
    port: parsed.port,
    user: parsed.user,
    password: parsed.password,
    database: parsed.database || 'postgres',
    connectionTimeoutMillis: 5000,
  });
  await client.connect();
  await client.query('SELECT 1');
  await client.end();
}

async function pingMongo(uri) {
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  });
  await client.connect();
  const dbName = uri.match(/\/([^/?]+)(\?|$)/)?.[1] || 'enfyra';
  await client.db(dbName).admin().ping();
  await client.close();
}

module.exports = {
  validateDatabaseConnection,
  validateRedisConnection,
  validateAllConnections,
};
