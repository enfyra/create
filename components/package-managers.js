const { execSync } = require('child_process');

function detectPackageManagers() {
  const managers = [];

  for (const name of ['npm', 'yarn', 'pnpm']) {
    try {
      const version = execSync(`${name} --version`, {
        encoding: 'utf8',
        stdio: 'pipe',
        shell: true,
      }).trim();
      managers.push({ name, value: name, version });
    } catch {}
  }

  return managers;
}

function getWorkspaceRunCommand(packageManager, workspace, script) {
  const runCommand = packageManager === 'yarn' ? `yarn ${script}` : `${packageManager} run ${script}`;
  return `(cd ${workspace} && ${runCommand})`;
}

function getPackageRunCommand(packageManager, script) {
  if (packageManager === 'yarn') return `yarn ${script}`;
  if (packageManager === 'pnpm') return `pnpm run ${script}`;
  return `npm run ${script}`;
}

function getPackageExecCommand(packageManager, binary, args = []) {
  const suffix = [binary, ...args].join(' ');
  if (packageManager === 'yarn') return `yarn exec ${suffix}`;
  if (packageManager === 'pnpm') return `pnpm exec ${suffix}`;
  return `npx ${suffix}`;
}

function getInstallCommand(packageManager) {
  if (packageManager === 'yarn') return { command: 'yarn', args: ['install'] };
  if (packageManager === 'pnpm') return { command: 'pnpm', args: ['install'] };
  return { command: 'npm', args: ['install', '--legacy-peer-deps'] };
}

module.exports = {
  detectPackageManagers,
  getWorkspaceRunCommand,
  getPackageRunCommand,
  getPackageExecCommand,
  getInstallCommand,
};
