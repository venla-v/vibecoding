/** Jest config: jest-expo preset; `@workout/core` is mapped to its TypeScript source (transformed by babel). */
const path = require('path');

module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/src'],
  // Files compiled from ../core resolve their babel helpers etc. from the app's node_modules.
  modulePaths: ['<rootDir>/node_modules'],
  setupFiles: ['<rootDir>/src/test/setup.ts'],
  moduleNameMapper: {
    '^@workout/core$': path.resolve(__dirname, '../core/src/index.ts'),
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|@workout))',
    '/node_modules/react-native-reanimated/plugin/',
    '/node_modules/@react-native/babel-preset/',
  ],
  testPathIgnorePatterns: ['/node_modules/', '/dist-web/'],
};
