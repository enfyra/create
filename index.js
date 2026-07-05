#!/usr/bin/env node

const { Command } = require('commander');
const chalk = require('chalk');
const fs = require('fs-extra');
const path = require('path');
const inquirer = require('inquirer');
const packageJson = require('./package.json');
const { validateProjectName, checkNodeVersion } = require('./components/validators');
const { getPrompts, getConfirmationPrompt } = require('./components/prompts');
const { ensureServerPortAvailable } = require('./components/port-guard');
const { validateAllConnections } = require('./components/connection-validator');
const { createProject } = require('./components/project-setup');
const { detectPackageManagers, getWorkspaceRunCommand, getPackageRunCommand } = require('./components/package-managers');

const SERVER_PORT = 1105;
const BANNER_WIDTH = 42;

function renderBanner() {
  const border = chalk.cyan.bold(`+${'-'.repeat(BANNER_WIDTH)}+`);
  return [
    '',
    border,
    renderBannerLine('Create Enfyra', chalk.white.bold),
    renderBannerLine('App + Server in one workspace', chalk.gray),
    border,
    '',
  ].join('\n');
}

function renderBannerLine(text, format = (value) => value) {
  const padding = Math.max(0, BANNER_WIDTH - text.length - 2);
  return `${chalk.cyan.bold('|')} ${format(text)}${' '.repeat(padding)} ${chalk.cyan.bold('|')}`;
}

async function main() {
  const program = new Command();

  program
    .name('create')
    .description('Create a complete Enfyra app and server workspace')
    .version(packageJson.version)
    .argument('[project-name]', 'Name of the project to create')
    .option('--skip-connection-check', 'Skip database and Redis connection checks')
    .parse();

  console.log(renderBanner());
  checkNodeVersion();
  const packageManagers = detectPackageManagers();
  if (packageManagers.length === 0) {
    console.log(chalk.red('No compatible package manager found.'));
    console.log(chalk.yellow('Please install npm, yarn, or pnpm.'));
    process.exit(1);
  }
  console.log(chalk.gray('Detected package managers:'));
  for (const manager of packageManagers) {
    console.log(chalk.gray(`  • ${manager.name} v${manager.version}`));
  }
  console.log('');

  let projectName = program.args[0];
  if (projectName) {
    const validation = validateProjectName(projectName);
    if (validation !== true) {
      console.log(chalk.red(`Invalid project name: ${validation}`));
      projectName = null;
    }
  }

  const answers = await inquirer.prompt(getPrompts(projectName, { packageManagers }));
  const selectedPackageManager = packageManagers.find((pm) => pm.value === answers.packageManager);
  const config = {
    ...answers,
    projectName: projectName || answers.projectName,
    packageManager: answers.packageManager,
    packageManagerVersion: selectedPackageManager?.version,
    appPort: 3000,
    serverPort: SERVER_PORT,
    apiUrl: `http://localhost:${SERVER_PORT}`,
  };

  const projectPath = path.resolve(config.projectName);
  if (fs.existsSync(projectPath)) {
    console.log(chalk.red(`Directory ${chalk.bold(config.projectName)} already exists.`));
    process.exit(1);
  }

  await ensureServerPortAvailable(SERVER_PORT);

  if (!program.opts().skipConnectionCheck) {
    let connectionsValid = false;
    while (!connectionsValid) {
      connectionsValid = await validateAllConnections(config);

      if (!connectionsValid) {
        const { retry } = await inquirer.prompt([
          {
            type: 'list',
            name: 'retry',
            message: 'What would you like to do?',
            choices: [
              { name: 'Re-enter connection details', value: 'retry' },
              { name: 'Continue anyway and create the project', value: 'continue' },
              { name: 'Exit setup', value: 'exit' },
            ],
          },
        ]);

        if (retry === 'continue') {
          console.log(chalk.yellow('\nContinuing without verified database/Redis connections.'));
          break;
        }

        if (retry === 'exit') {
          console.log(chalk.yellow('\nSetup cancelled. Fix your connections and try again later.'));
          process.exit(0);
        }

        const connectionConfig = await inquirer.prompt(
          getPrompts(config.projectName, { connectionOnly: true }),
        );
        Object.assign(config, connectionConfig);
      }
    }
  }

  const { confirm } = await inquirer.prompt([getConfirmationPrompt()]);
  if (!confirm) {
    console.log(chalk.yellow('\nInstallation cancelled.'));
    process.exit(0);
  }

  try {
    await createProject(config, projectPath);

    console.log(chalk.green.bold('\nProject created successfully.'));
    console.log(chalk.cyan('\nNext steps:'));
    console.log(chalk.gray(`  cd ${config.projectName}`));
    console.log(chalk.gray(`  ${getPackageRunCommand(config.packageManager, 'dev')}`));
    console.log(chalk.gray('\nIndividual workspaces:'));
    console.log(chalk.gray(`  ${getWorkspaceRunCommand(config.packageManager, 'server', 'dev')}`));
    console.log(chalk.gray(`  ${getWorkspaceRunCommand(config.packageManager, 'app', 'dev')}`));
    console.log(chalk.yellow('\nKeep server/.env SECRET_KEY stable and backed up.'));
  } catch (error) {
    console.error(chalk.red.bold('\nSetup failed:'));
    console.error(chalk.red(error.message));
    process.exit(1);
  }
}

process.on('unhandledRejection', (error) => {
  console.error(chalk.red(`\nUnexpected error: ${error.message}`));
  process.exit(1);
});

main();
