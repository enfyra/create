const validators = require('./validators');

function getPrompts(projectNameArg, options = {}) {
  const prompts = [];

  if (!projectNameArg && !options.connectionOnly) {
    prompts.push({
      type: 'input',
      name: 'projectName',
      message: 'Project name:',
      default: 'my-enfyra',
      validate: validators.validateProjectName,
    });
  }

  if (!options.connectionOnly) {
    prompts.push({
      type: 'list',
      name: 'packageManager',
      message: 'Package manager:',
      choices: options.packageManagers.map((pm) => ({
        name: `${getPackageManagerIcon(pm.name)} ${pm.name} (v${pm.version})`,
        value: pm.value,
        short: pm.name,
      })),
      default: options.packageManagers.find((pm) => pm.value === 'npm')?.value || options.packageManagers[0]?.value,
    });
  }

  prompts.push(
    {
      type: 'list',
      name: 'dbType',
      message: 'Database type:',
      choices: [
        { name: 'MySQL', value: 'mysql' },
        { name: 'PostgreSQL', value: 'postgres' },
        { name: 'MongoDB', value: 'mongodb' },
      ],
      default: 'mysql',
    },
    {
      type: 'input',
      name: 'dbUri',
      message: (answers) => {
        if (answers.dbType === 'postgres') return 'Database URI (postgresql://postgres:password@host:port/database):';
        return 'Database URI (mysql://user:password@host:port/database):';
      },
      default: (answers) => {
        if (answers.dbType === 'postgres') return 'postgresql://postgres:postgres@localhost:5432/enfyra';
        return 'mysql://root:1234@localhost:3306/enfyra';
      },
      when: (answers) => answers.dbType !== 'mongodb',
      validate: validators.dbUri,
    },
    {
      type: 'input',
      name: 'mongoUri',
      message: 'MongoDB URI:',
      default: 'mongodb://enfyra_admin:enfyra_password_123@localhost:27017/enfyra?authSource=admin',
      when: (answers) => answers.dbType === 'mongodb',
      validate: validators.mongoUri,
    },
    {
      type: 'confirm',
      name: 'setupReplica',
      message: 'Setup read replica?',
      default: false,
      when: (answers) => answers.dbType !== 'mongodb',
    },
    {
      type: 'input',
      name: 'dbReplicaUri',
      message: (answers) => {
        if (answers.dbType === 'postgres') return 'Replica URI (postgresql://postgres:password@host:port/database):';
        return 'Replica URI (mysql://user:password@host:port/database):';
      },
      default: (answers) => {
        if (answers.dbType === 'postgres') return 'postgresql://postgres:postgres@localhost:5433/enfyra';
        return 'mysql://root:1234@localhost:3307/enfyra';
      },
      when: (answers) => answers.setupReplica === true && answers.dbType !== 'mongodb',
      validate: validators.dbUri,
    },
    {
      type: 'input',
      name: 'redisUri',
      message: 'Redis URI:',
      default: 'redis://localhost:6379',
      validate: validators.redisUri,
    },
  );

  if (!options.connectionOnly) {
    prompts.push(
      {
        type: 'input',
        name: 'adminEmail',
        message: 'Admin email:',
        validate: validators.email,
      },
      {
        type: 'password',
        name: 'adminPassword',
        message: 'Admin password:',
        mask: '*',
        validate: validators.adminPassword,
      },
    );
  }

  return prompts;
}

function getConfirmationPrompt() {
  return {
    type: 'confirm',
    name: 'confirm',
    message: 'Create Enfyra workspace with app/ and server/?',
    default: true,
  };
}

function getPackageManagerIcon(name) {
  const icons = {
    npm: '📦',
    yarn: '🧶',
    pnpm: '⚡',
  };
  return icons[name] || '📦';
}

module.exports = {
  getPrompts,
  getConfirmationPrompt,
};
