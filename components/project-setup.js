const fs = require('fs-extra');
const path = require('path');
const { spawn } = require('child_process');
const chalk = require('chalk');
const ora = require('ora');
const { downloadTemplate } = require('giget');
const { generateEnvFiles } = require('./env-builder');
const {
  getInstallCommand,
  getPackageRunCommand,
  getWorkspaceRunCommand,
} = require('./package-managers');

async function createProject(config, projectPath) {
  const spinner = ora();

  try {
    spinner.start(chalk.blue('Creating workspace...'));
    await fs.ensureDir(projectPath);
    spinner.succeed(chalk.green('Workspace created'));

    spinner.start(chalk.blue('Downloading Enfyra app...'));
    await downloadTemplate('github:enfyra/app', {
      dir: path.join(projectPath, 'app'),
      force: true,
      provider: 'github',
    });
    spinner.succeed(chalk.green('App downloaded'));

    spinner.start(chalk.blue('Downloading Enfyra server...'));
    await downloadTemplate('github:enfyra/server', {
      dir: path.join(projectPath, 'server'),
      force: true,
      provider: 'github',
    });
    spinner.succeed(chalk.green('Server downloaded'));

    spinner.start(chalk.blue(`Preparing ${config.packageManager} project...`));
    await removeTemplateFiles(projectPath);
    await cleanPackageManagerRestrictions(projectPath);
    await updateAppPackageJson(path.join(projectPath, 'app'), config);
    await updateServerPackageJson(path.join(projectPath, 'server'), config);
    await updateWorkspacePackageJson(projectPath, config);
    await writePackageManagerConfig(projectPath, config);
    await writeRootScripts(projectPath, config);
    spinner.succeed(chalk.green(`${config.packageManager} project prepared`));

    spinner.start(chalk.blue('Generating environment files...'));
    await generateEnvFiles(projectPath, config);
    spinner.succeed(chalk.green('Environment files created'));

    spinner.start(chalk.blue(`Installing dependencies with ${config.packageManager}...`));
    await installDependencies(projectPath, config.packageManager);
    spinner.succeed(chalk.green('Dependencies installed'));
  } catch (error) {
    spinner.fail(chalk.red('Setup failed'));

    if (fs.existsSync(projectPath)) {
      await fs.remove(projectPath);
    }

    throw error;
  }
}

async function updateWorkspacePackageJson(projectPath, config) {
  const packageName = toPackageName(config.projectName);
  const packageManager = config.packageManager;
  const packageJson = {
    name: packageName,
    version: '0.1.0',
    private: true,
    scripts: {
      dev: 'node scripts/run-both.js dev',
      'dev:app': getWorkspaceRunCommand(packageManager, 'app', 'dev'),
      'dev:server': getWorkspaceRunCommand(packageManager, 'server', 'dev'),
      build: `${getWorkspaceRunCommand(packageManager, 'server', 'build')} && ${getWorkspaceRunCommand(packageManager, 'app', 'build')}`,
      'build:app': getWorkspaceRunCommand(packageManager, 'app', 'build'),
      'build:server': getWorkspaceRunCommand(packageManager, 'server', 'build'),
      start: 'node scripts/run-both.js start',
      'start:app': getWorkspaceRunCommand(packageManager, 'app', 'start'),
      'start:server': getWorkspaceRunCommand(packageManager, 'server', 'start'),
      serve: getPackageRunCommand(packageManager, 'start'),
      'preview:app': getWorkspaceRunCommand(packageManager, 'app', 'preview'),
    },
  };

  if (config.packageManagerVersion) {
    packageJson.packageManager = `${packageManager}@${config.packageManagerVersion}`;
  }

  await fs.writeJson(path.join(projectPath, 'package.json'), packageJson, { spaces: 2 });
  await fs.writeFile(path.join(projectPath, '.gitignore'), buildGitignore());
  await ensureWorkspaceGitignores(projectPath);
}

async function writePackageManagerConfig(projectPath, config) {
  if (config.packageManager === 'pnpm') {
    for (const workspace of ['app', 'server']) {
      await fs.writeFile(
        path.join(projectPath, workspace, 'pnpm-workspace.yaml'),
        buildPnpmProjectConfig(config.packageManagerVersion),
      );
    }
    return;
  }

  if (config.packageManager !== 'yarn') return;

  await fs.writeFile(path.join(projectPath, '.yarnrc.yml'), buildYarnConfig());
  await fs.writeFile(path.join(projectPath, 'yarn.lock'), buildRootYarnLock(toPackageName(config.projectName)));

  for (const workspace of ['app', 'server']) {
    await fs.writeFile(path.join(projectPath, workspace, '.yarnrc.yml'), buildYarnConfig());
    await fs.ensureFile(path.join(projectPath, workspace, 'yarn.lock'));
  }
}

async function writeRootScripts(projectPath, config) {
  const scriptsPath = path.join(projectPath, 'scripts');
  await fs.ensureDir(scriptsPath);
  await fs.writeFile(
    path.join(scriptsPath, 'run-both.js'),
    buildRunBothScript(config.packageManager, config.serverPort),
  );
}

async function updateAppPackageJson(appPath, config) {
  const packageJsonPath = path.join(appPath, 'package.json');
  const packageJson = await fs.readJson(packageJsonPath);

  packageJson.name = `${toPackageName(config.projectName)}-app`;
  packageJson.version = '0.1.0';
  delete packageJson.packageManager;
  delete packageJson.repository;
  delete packageJson.bugs;
  delete packageJson.homepage;
  if (config.packageManager === 'pnpm') delete packageJson.resolutions;

  if (packageJson.engines) {
    delete packageJson.engines.npm;
    delete packageJson.engines.yarn;
    delete packageJson.engines.pnpm;
    if (Object.keys(packageJson.engines).length === 0) delete packageJson.engines;
  }

  ensureAppDirectDependencies(packageJson);

  await fs.writeJson(packageJsonPath, packageJson, { spaces: 2 });
}

async function updateServerPackageJson(serverPath, config) {
  const packageJsonPath = path.join(serverPath, 'package.json');
  const packageJson = await fs.readJson(packageJsonPath);

  packageJson.name = `${toPackageName(config.projectName)}-server`;
  packageJson.version = '0.1.0';
  delete packageJson.packageManager;
  delete packageJson.repository;
  delete packageJson.bugs;
  delete packageJson.homepage;
  if (config.packageManager === 'pnpm') delete packageJson.resolutions;

  if (packageJson.engines) {
    delete packageJson.engines.npm;
    delete packageJson.engines.yarn;
    delete packageJson.engines.pnpm;
    if (Object.keys(packageJson.engines).length === 0) delete packageJson.engines;
  }

  rewritePackageManagerScripts(packageJson, config.packageManager);

  await fs.writeJson(packageJsonPath, packageJson, { spaces: 2 });
}

async function removeTemplateFiles(projectPath) {
  const paths = [
    '.github',
    path.join('app', '.github'),
    path.join('server', '.github'),
  ];

  for (const relativePath of paths) {
    const fullPath = path.join(projectPath, relativePath);
    if (fs.existsSync(fullPath)) await fs.remove(fullPath);
  }
}

async function cleanPackageManagerRestrictions(projectPath) {
  const files = [
    '.npmrc',
    '.yarnrc',
    '.yarnrc.yml',
    'pnpm-workspace.yaml',
    'package-lock.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    '.pnp.cjs',
    '.pnp.loader.mjs',
  ];
  const directories = [
    '.yarn',
  ];

  for (const workspace of ['', 'app', 'server']) {
    for (const file of files) {
      const filePath = path.join(projectPath, workspace, file);
      if (fs.existsSync(filePath)) await fs.remove(filePath);
    }
    for (const directory of directories) {
      const directoryPath = path.join(projectPath, workspace, directory);
      if (fs.existsSync(directoryPath)) await fs.remove(directoryPath);
    }
  }
}

function rewritePackageManagerScripts(packageJson, packageManager = 'npm') {
  if (!packageJson.scripts) return;

  const runCommand = packageManager === 'yarn' ? 'yarn' : `${packageManager} run`;
  for (const [name, script] of Object.entries(packageJson.scripts)) {
    if (typeof script !== 'string') continue;
    packageJson.scripts[name] = script.replace(/\byarn\s+([A-Za-z0-9:_-]+)/g, `${runCommand} $1`);
  }
}

function ensureAppDirectDependencies(packageJson) {
  packageJson.dependencies ||= {};
  const tiptapVersion = packageJson.dependencies['@tiptap/core'] || packageJson.dependencies['@tiptap/starter-kit'] || '3.15.3';

  for (const dependency of [
    '@tiptap/extension-link',
    '@tiptap/extension-placeholder',
    '@tiptap/extension-underline',
    '@tiptap/extensions',
  ]) {
    packageJson.dependencies[dependency] ||= tiptapVersion;
  }
}

async function installDependencies(projectPath, packageManager) {
  await installWorkspaceDependencies(path.join(projectPath, 'server'), packageManager);
  await installWorkspaceDependencies(path.join(projectPath, 'app'), packageManager);
}

function installWorkspaceDependencies(workspacePath, packageManager) {
  return new Promise((resolve, reject) => {
    const { command, args } = getInstallCommand(packageManager);
    const install = spawn(command, args, {
      cwd: workspacePath,
      stdio: 'pipe',
    });

    let stdout = '';
    let stderr = '';

    install.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    install.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    install.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(stderr || stdout || `${command} install failed with code ${code}`));
    });

    install.on('error', (error) => {
      reject(new Error(`${command} spawn error: ${error.message}`));
    });
  });
}

function buildYarnConfig() {
  return [
    'approvedGitRepositories:',
    '  - "**"',
    '',
    'enableScripts: true',
    '',
    'nodeLinker: node-modules',
    '',
    'npmMinimalAgeGate: 0',
    '',
  ].join('\n');
}

function buildRootYarnLock(packageName) {
  return [
    '# This file is generated by @enfyra/create for root scripts.',
    '',
    '__metadata:',
    '  version: 10',
    '  cacheKey: 10c0',
    '',
    `"${packageName}@workspace:.":`,
    '  version: 0.0.0-use.local',
    `  resolution: "${packageName}@workspace:."`,
    '  languageName: unknown',
    '  linkType: soft',
    '',
  ].join('\n');
}

function buildRunBothScript(packageManager, serverPort) {
  const escapedPackageManager = JSON.stringify(packageManager);
  const escapedServerPort = JSON.stringify(serverPort);

  return `const net = require('net');
const path = require('path');
const { spawn } = require('child_process');

const packageManager = ${escapedPackageManager};
const serverPort = ${escapedServerPort};
const script = process.argv[2] || 'dev';
const root = path.resolve(__dirname, '..');
const children = new Set();
let shuttingDown = false;

function runArgs(name) {
  if (packageManager === 'yarn') return [name];
  return ['run', name];
}

function spawnWorkspace(label, workspace, name) {
  const child = spawn(packageManager, runArgs(name), {
    cwd: path.join(root, workspace),
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  children.add(child);
  child.on('exit', (code, signal) => {
    children.delete(child);
    if (!shuttingDown && (code || signal)) {
      console.error(\`\\n\${label} exited\${signal ? \` with signal \${signal}\` : \` with code \${code}\`}.\`);
      shutdown(code || 1);
    }
  });

  return child;
}

function waitForPort(port, host = '127.0.0.1', timeoutMs = 120000) {
  const startedAt = Date.now();

  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.createConnection({ port, host });

      socket.once('connect', () => {
        socket.destroy();
        resolve();
      });

      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - startedAt >= timeoutMs) {
          reject(new Error(\`Timed out waiting for server on port \${port}\`));
          return;
        }
        setTimeout(attempt, 500);
      });
    };

    attempt();
  });
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }

  setTimeout(() => process.exit(code), 250);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

(async () => {
  spawnWorkspace('server', 'server', script);
  await waitForPort(serverPort);
  spawnWorkspace('app', 'app', script);
})().catch((error) => {
  console.error(error.message);
  shutdown(1);
});
`;
}

function buildGitignore() {
  return [
    'node_modules',
    '.env',
    '.env.*',
    '!.env.example',
    '.nuxt',
    '.output',
    'dist',
    'logs',
    '*.log',
    '.DS_Store',
  ].join('\n') + '\n';
}

async function ensureWorkspaceGitignores(projectPath) {
  for (const workspace of ['app', 'server']) {
    const gitignorePath = path.join(projectPath, workspace, '.gitignore');
    const existing = fs.existsSync(gitignorePath) ? await fs.readFile(gitignorePath, 'utf8') : '';
    const next = mergeGitignoreEntries(existing, ['.env', '.env.*', '!.env.example']);
    await fs.writeFile(gitignorePath, next);
  }
}

function mergeGitignoreEntries(content, entries) {
  const lines = content.split(/\r?\n/);
  const existing = new Set(lines.map((line) => line.trim()));

  for (const entry of entries) {
    if (!existing.has(entry)) lines.push(entry);
  }

  return `${lines.join('\n').replace(/\n+$/, '')}\n`;
}

function buildPnpmProjectConfig(pnpmVersion) {
  const allowedBuildDependencies = [
    '@parcel/watcher',
    'esbuild',
    'isolated-vm',
    'msgpackr-extract',
    'sharp',
    'vue-demi',
  ];
  const lines = [];

  if (getMajorVersion(pnpmVersion) >= 11) {
    lines.push('allowBuilds:');
    for (const dependency of allowedBuildDependencies) {
      lines.push(`  ${yamlQuote(dependency)}: true`);
    }
  } else {
    lines.push('onlyBuiltDependencies:');
    for (const dependency of allowedBuildDependencies) {
      lines.push(`  - ${yamlQuote(dependency)}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

function yamlQuote(value) {
  return JSON.stringify(String(value));
}

function getMajorVersion(version) {
  const major = Number(String(version || '').split('.')[0]);
  return Number.isFinite(major) && major > 0 ? major : 11;
}

function toPackageName(projectName) {
  return projectName
    .toLowerCase()
    .replace(/_/g, '-')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'enfyra';
}

module.exports = {
  createProject,
  cleanPackageManagerRestrictions,
  rewritePackageManagerScripts,
  toPackageName,
  mergeGitignoreEntries,
  ensureAppDirectDependencies,
  buildPnpmProjectConfig,
  buildRunBothScript,
  buildRootYarnLock,
};
