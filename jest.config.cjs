module.exports = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.js$': 'babel-jest',
  },
  moduleNameMapper: {
    '^phaser$': '<rootDir>/__mocks__/phaser.js',
    '\\.css$': '<rootDir>/__mocks__/style.js',
    '^(.*)/assets/envBase\\.js$': '<rootDir>/__mocks__/envBase.js',
    '^@$': '<rootDir>/src/index.js',
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@Engine(.*)$': '<rootDir>/src/engine$1',
    '^@Phases(.*)$': '<rootDir>/src/engine/phases$1',
    '^@Scenes(.*)$': '<rootDir>/src/scenes$1',
    '^@UI(.*)$': '<rootDir>/src/scenes/ui$1',
  },
  // Transform all files including ESM node_modules (@spriteworld/pokemon-data).
  transformIgnorePatterns: [],
  roots: ['<rootDir>/src'],
  // Test helpers (*.testUtil.js) are not shipped code: leave them out of the coverage report.
  coveragePathIgnorePatterns: ['/node_modules/', '\\.testUtil\\.js$'],
};
