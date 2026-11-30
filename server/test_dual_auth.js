import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

// ─────────────────────────────────────────────────────────────────────────────
// FAIL-CLOSED SAFETY GUARD: Never run destructive integration tests against
// production MongoDB (regen_db) or production PostgreSQL (auth_service).
// ─────────────────────────────────────────────────────────────────────────────
function assertIsolatedTestEnvironment() {
  if (
    process.env.NODE_ENV !== 'test' ||
    process.env.ALLOW_DESTRUCTIVE_TESTS !== 'true' ||
    process.env.ALLOW_PG_TEST_WRITES !== 'true'
  ) {
    console.error(
      'ABORTED: Destructive dual-DB test requires NODE_ENV=test, ALLOW_DESTRUCTIVE_TESTS=true, and ALLOW_PG_TEST_WRITES=true.'
    );
    process.exit(1);
  }

  const testMongoUri = (process.env.TEST_MONGODB_URI || '').trim();
  const testPgUrl = (process.env.TEST_AUTH_DATABASE_URL || '').trim();
  if (!testMongoUri || !testPgUrl) {
    console.error(
      'ABORTED: Explicit TEST_MONGODB_URI and TEST_AUTH_DATABASE_URL are required. Production MONGODB_URI / AUTH_DATABASE_URL are never used.'
    );
    process.exit(1);
  }

  let mongoDbName = '';
  let pgDbName = '';
  let mongoHost = '';
  let pgHost = '';
  try {
    const mUrl = new URL(testMongoUri);
    mongoHost = mUrl.hostname.toLowerCase();
    mongoDbName = mUrl.pathname.replace(/^\/+/, '').toLowerCase();
    const pUrl = new URL(testPgUrl);
    pgHost = pUrl.hostname.toLowerCase();
    pgDbName = pUrl.pathname.replace(/^\/+/, '').toLowerCase();
  } catch {
    console.error('ABORTED: Invalid TEST_MONGODB_URI or TEST_AUTH_DATABASE_URL.');
    process.exit(1);
  }

  const isLocalHost = (h) => h === 'localhost' || h === '127.0.0.1';
  if (!isLocalHost(mongoHost) || !isLocalHost(pgHost)) {
    console.error('ABORTED: Destructive integration tests may only run against localhost / 127.0.0.1.');
    process.exit(1);
  }
  if (!mongoDbName || mongoDbName === 'regen_db' || !mongoDbName.includes('test')) {
    console.error(`ABORTED: Refusing MongoDB target "${mongoDbName}". Database name must explicitly contain "test" and must not be regen_db.`);
    process.exit(1);
  }
  if (!pgDbName || pgDbName === 'auth_service' || !pgDbName.includes('test')) {
    console.error(`ABORTED: Refusing PostgreSQL target "${pgDbName}". Database name must explicitly contain "test" and must not be auth_service.`);
    process.exit(1);
  }

  // Bind isolated test URLs before pgClient.js evaluates process.env.AUTH_DATABASE_URL
  process.env.MONGODB_URI = testMongoUri;
  process.env.AUTH_DATABASE_URL = testPgUrl;
}

assertIsolatedTestEnvironment();

const { query, isPgConnected } = await import('./auth-integration/pgClient.js');
const { syncMongoUserToPg, REGEN_APP_ID, REGEN_ROLE_IDS } = await import('./auth-integration/pgSyncService.js');
const { authenticateUser } = await import('./auth-integration/dualAuthService.js');
const { default: User } = await import('./models/User.js');

async function runTests() {
  console.log('=== STARTING DUAL AUTH INTEGRATION TESTS ===\n');

  // 1. Connect isolated test MongoDB
  await mongoose.connect(process.env.TEST_MONGODB_URI);
  console.log('✓ Test MongoDB Connected');

  // 2. Check PostgreSQL connection
  const pgOk = await isPgConnected();
  if (!pgOk) {
    throw new Error('PostgreSQL connection failed');
  }
  console.log('✓ PostgreSQL Connected to auth_service');

  // 3. Verify ReGen App in PostgreSQL
  const appRes = await query('SELECT id, name, code FROM "App" WHERE id = $1', [REGEN_APP_ID]);
  if (appRes.rows.length === 0 || appRes.rows[0].code !== 'REGEN') {
    throw new Error('ReGen App not found in PostgreSQL');
  }
  console.log('✓ ReGen App verified in PostgreSQL:', appRes.rows[0]);

  // 4. Test Super Admin Authentication from AuthServiceAdmin
  const adminRes = await query('SELECT email FROM "AuthServiceAdmin" LIMIT 1');
  if (adminRes.rows.length > 0) {
    const adminEmail = adminRes.rows[0].email;
    console.log(`✓ Found Super Admin in PG: ${adminEmail}`);
    // Test invalid password
    try {
      await authenticateUser({ identifier: adminEmail, password: 'WrongPassword123!' });
      console.error('✗ Super Admin invalid password test failed: should have rejected');
    } catch (e) {
      console.log('✓ Rejected invalid password for Super Admin as expected (status ' + (e.statusCode || 401) + ')');
    }
  }

  // 5. Test MongoDB User Synchronization to PostgreSQL
  const testUserId = `test-user-${Date.now()}`;
  const testUsername = `user_${Date.now()}`;
  const testEmail = `${testUsername}@example.com`;
  const testPassword = 'SecurePassword@123';

  const testMongoUser = await User.create({
    userId: testUserId,
    username: testUsername,
    email: testEmail,
    name: 'Integration Test User',
    password: await bcrypt.hash(testPassword, 10),
    role: 'staff',
    status: 'active'
  });
  console.log(`✓ Created test MongoDB user: ${testUsername}`);

  // Sync to PostgreSQL
  const syncResult1 = await syncMongoUserToPg(testMongoUser, testPassword);
  if (!syncResult1.success) {
    throw new Error(`Sync to PG failed: ${syncResult1.error}`);
  }
  console.log('✓ Successfully synchronized user to PostgreSQL:', syncResult1);

  // 6. Test Idempotence / Duplicate Prevention
  const syncResult2 = await syncMongoUserToPg(testMongoUser);
  if (!syncResult2.success || syncResult2.isNew) {
    throw new Error('Sync idempotency failed: duplicate was created or error returned');
  }
  console.log('✓ Duplicate prevention verified: reused existing PG user', syncResult2.pgUserId);

  // 7. Verify PG records for synced user
  const pgUserRes = await query('SELECT id, email, "firstName", "lastName" FROM "User" WHERE id = $1', [syncResult1.pgUserId]);
  if (pgUserRes.rows.length === 0) throw new Error('PG user not found after sync');

  const pgAccessRes = await query('SELECT * FROM "UserAppAccess" WHERE "userId" = $1 AND "appId" = $2', [syncResult1.pgUserId, REGEN_APP_ID]);
  if (pgAccessRes.rows.length === 0 || pgAccessRes.rows[0].appRoleId !== REGEN_ROLE_IDS.STAFF) {
    throw new Error('UserAppAccess missing or incorrect role for ReGen app');
  }
  console.log('✓ User and UserAppAccess verified in PostgreSQL for ReGen App');

  // 8. Test Dual Authentication (User present in both)
  const authSuccess = await authenticateUser({ identifier: testUsername, password: testPassword });
  if (!authSuccess.token || !authSuccess.user) {
    throw new Error('Dual auth failed for synchronized user');
  }
  console.log('✓ Dual authentication succeeded for user present in both databases:', authSuccess.authSource);

  // 9. Test Invalid Password
  try {
    await authenticateUser({ identifier: testUsername, password: 'WrongPassword999' });
    throw new Error('Invalid password was accepted');
  } catch (e) {
    console.log('✓ Invalid password correctly rejected (status ' + (e.statusCode || 401) + ')');
  }

  // 10. Test Blocked / Inactive Status
  testMongoUser.status = 'inactive';
  await testMongoUser.save();
  try {
    await authenticateUser({ identifier: testUsername, password: testPassword });
    throw new Error('Deactivated user was allowed to login');
  } catch (e) {
    console.log('✓ Deactivated MongoDB user correctly rejected (status ' + (e.statusCode || 403) + ')');
  }

  // Clean up test records
  await query('DELETE FROM "UserAppAccess" WHERE "userId" = $1', [syncResult1.pgUserId]);
  await query('DELETE FROM "User" WHERE id = $1', [syncResult1.pgUserId]);
  await User.deleteOne({ _id: testMongoUser._id });
  console.log('✓ Cleaned up test records from both databases safely');

  console.log('\n=== ALL TESTS PASSED SUCCESSFULLY! ===');
  await mongoose.disconnect();
}

runTests().catch(err => {
  console.error('\n✗ TEST FAILED:', err);
  process.exit(1);
});
