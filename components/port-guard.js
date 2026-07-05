const { execFileSync } = require('child_process');
const inquirer = require('inquirer');
const chalk = require('chalk');
const net = require('net');

async function ensureServerPortAvailable(port) {
  if (await isPortAvailable(port)) return;

  const pids = getPortPids(port);
  const pidText = pids.length ? ` PID(s): ${pids.join(', ')}` : '';
  console.log(chalk.yellow(`Port ${port} is already in use.${pidText}`));

  const { killPort } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'killPort',
      message: `Kill the process using port ${port} and continue?`,
      default: false,
    },
  ]);

  if (!killPort) {
    console.log(chalk.yellow(`Setup cancelled. Free port ${port} and run the command again.`));
    process.exit(0);
  }

  if (!pids.length) {
    console.log(chalk.red(`Could not identify the process using port ${port}.`));
    process.exit(1);
  }

  for (const pid of pids) {
    try {
      process.kill(Number(pid), 'SIGTERM');
    } catch {}
  }

  await wait(1200);

  if (!(await isPortAvailable(port))) {
    for (const pid of pids) {
      try {
        process.kill(Number(pid), 'SIGKILL');
      } catch {}
    }
    await wait(800);
  }

  if (!(await isPortAvailable(port))) {
    console.log(chalk.red(`Port ${port} is still busy. Please free it and try again.`));
    process.exit(1);
  }

  console.log(chalk.green(`Port ${port} is available.`));
}

function isPortAvailable(port) {
  const server = net.createServer();

  return new Promise((resolve) => {
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, '0.0.0.0');
  });
}

function getPortPids(port) {
  try {
    const output = execFileSync('lsof', ['-ti', `tcp:${port}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return output.split('\n').map((line) => line.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
  ensureServerPortAvailable,
  isPortAvailable,
  getPortPids,
};
