import { ADMIN, BR, VIEWER_ALL, adminApi, managerOf } from './live';

// Create the stable QA accounts once, serially: concurrent first dev-logins for the same email race on the unique index.
export default async function globalSetup() {
  for (const login of [ADMIN, VIEWER_ALL, await managerOf(BR.jongno)]) await (await adminApi(login)).dispose();
}
