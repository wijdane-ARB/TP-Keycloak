/* Newman for the existing local demo realm; no credentials are serialized. */
const path = require('node:path');
const newman = require('newman');
const fixture = require('../keycloak/bdcc-realm-realm.json');
const collection = path.resolve(__dirname, '../postman/TP-Keycloak-19.postman_collection.json');
function demoPassword(username) {
  return fixture.users.find(u => u.username === username)
    .credentials.find(c => c.type === 'password').value;
}
const values = {
  alice_password: process.env.TP_ALICE_PASSWORD || demoPassword('alice'),
  sara_password: process.env.TP_SARA_PASSWORD || demoPassword('sara'),
  machine_secret: process.env.TP_MACHINE_SECRET ||
    fixture.clients.find(c => c.clientId === 'tp-machine').secret,
  expected_access_ttl: process.env.TP_ACCESS_TTL || '180',
  expected_refresh_ttl: process.env.TP_REFRESH_TTL || '900',
};
newman.run({
  collection,
  environment: { values: Object.entries(values).map(([key, value]) => ({ key, value, enabled: true })) },
  reporters: ['cli'],
  reporter: {cli: {noConsole: true}},
}, (error, summary) => {
  if (error || summary.run.failures.length) {
    console.error('La suite Newman a signalé un échec.');
    process.exitCode = 1;
  }
});
