/**
 * Connectivity source for AutoSync (NFR-12): NetInfo on device and web. Injectable for tests.
 */
import NetInfo from '@react-native-community/netinfo';

/** Subscribes to online/offline changes; returns an unsubscribe function. */
export type ConnectivitySource = (listener: (online: boolean) => void) => () => void;

export const netInfoConnectivity: ConnectivitySource = (listener) => {
  try {
    return NetInfo.addEventListener((state) => {
      // isInternetReachable is null while unknown: treat unknown as online and let a failing request decide.
      listener(state.isConnected !== false && state.isInternetReachable !== false);
    });
  } catch {
    return () => {};
  }
};
