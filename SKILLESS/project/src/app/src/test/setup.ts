// Jest setup: AsyncStorage's official in-memory mock.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Safe-area insets are not measured in Jest; use the library's official mock (fixed insets).
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
