/**
 * Jest environment for the E2E test (T-013): plain Node environment that also keeps Node's real
 * `fetch` under `__nodeFetch`. Importing `expo` installs Expo's own fetch on the global (a stub in
 * Jest), so the E2E test passes this real fetch to its ApiClients explicitly.
 */
const { TestEnvironment } = require('jest-environment-node');

class NodeFetchEnvironment extends TestEnvironment {
  constructor(config, context) {
    super(config, context);
    this.global.__nodeFetch = globalThis.fetch.bind(globalThis);
  }
}

module.exports = NodeFetchEnvironment;
