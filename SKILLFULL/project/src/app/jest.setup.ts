// Shared jest setup for @gym/app component tests.
// SafeAreaProvider renders nothing until native insets arrive; use the library's mock.
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
// NetInfo has a native module; use the library's jest mock (T-012).
jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'));
