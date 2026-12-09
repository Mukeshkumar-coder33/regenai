import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = __dirname;

const { default: dotenv } = await import(`file:///${serverRoot}/node_modules/dotenv/lib/main.js`);
const { default: mongoose } = await import(`file:///${serverRoot}/node_modules/mongoose/index.js`);
const { default: express } = await import(`file:///${serverRoot}/node_modules/express/index.js`);
const { default: jwt } = await import(`file:///${serverRoot}/node_modules/jsonwebtoken/index.js`);

dotenv.config({ path: path.join(serverRoot, '.env') });

const { default: Company } = await import(`file:///${serverRoot}/models/Company.js`);
const { default: User } = await import(`file:///${serverRoot}/models/User.js`);
const { default: SuperAdmin } = await import(`file:///${serverRoot}/models/SuperAdmin.js`);
const { default: Conversation } = await import(`file:///${serverRoot}/models/Conversation.js`);
const { default: DirectMessage } = await import(`file:///${serverRoot}/models/DirectMessage.js`);
const { default: Notification } = await import(`file:///${serverRoot}/models/Notification.js`);
const { verifyToken } = await import(`file:///${serverRoot}/middleware/authJwt.js`);
const { companyScope } = await import(`file:///${serverRoot}/middleware/companyScope.js`);
const { default: dmRoutes } = await import(`file:///${serverRoot}/routes/dm.js`);
const { default: notificationRoutes } = await import(`file:///${serverRoot}/routes/notifications.js`);

const app = express();
app.use(express.json());
app.use('/api/dm', verifyToken, companyScope, dmRoutes);
app.use('/api/notifications', verifyToken, companyScope, notificationRoutes);

await mongoose.connect(process.env.MONGODB_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

const suf = Date.now();
const sharedId = `DualRole_${suf}`;
const compOwnId = new mongoose.Types.ObjectId();
const compAId = new mongoose.Types.ObjectId();
const compBId = new mongoose.Types.ObjectId();
const compCId = new mongoose.Types.ObjectId();

const ownAId = `OWN_IA_${suf}`;
const empA1Id = `EMP_IA1_${suf}`;
const ownBId = `OWN_IB_${suf}`;
const empB1Id = `EMP_IB1_${suf}`;
const ownCId = `OWN_IC_${suf}`;

let passed = 0;
let total = 0;
const check = (cond, name, detail = '') => {
  total++;
  if (cond) {
    passed++;
    console.log(`PASS: ${name}`);
  } else {
    console.error(`FAIL: ${name}`, detail);
  }
};

const sign = (payload) =>
  jwt.sign(
    {
      ...payload,
      tokenVersion: 1,
      env: process.env.NODE_ENV || 'local',
      serverId: process.env.SERVER_ID || 'regen-local-pc',
    },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

try {
  await SuperAdmin.create({
    adminId: sharedId,
    username: sharedId,
    name: 'Vyshwa SA',
    role: 'param',
    status: 'active',
    tokenVersion: 1,
  });

  await Company.insertMany([
    { _id: compOwnId, name: `SA Own Comp ${suf}`, city: 'Chennai', phoneNumber: '9000001000', ownerId: sharedId, status: 'active' },
    { _id: compAId, name: `Comp A ${suf}`, city: 'Chennai', phoneNumber: '9000001001', ownerId: ownAId, status: 'active' },
    { _id: compBId, name: `Comp B ${suf}`, city: 'Chennai', phoneNumber: '9000001002', ownerId: ownBId, status: 'active' },
    { _id: compCId, name: `Comp C ${suf}`, city: 'Chennai', phoneNumber: '9000001003', ownerId: ownCId, status: 'active' },
  ]);

  await User.insertMany([
    { userId: sharedId, username: sharedId, name: 'Vyshwa Owner', role: 'owner', companyId: compOwnId, status: 'active', tokenVersion: 1 },
    { userId: ownAId, username: ownAId, name: 'Owner A', role: 'owner', companyId: compAId, status: 'active', tokenVersion: 1 },
    { userId: empA1Id, username: empA1Id, name: 'Emp A1', role: 'staff', companyId: compAId, status: 'active', tokenVersion: 1 },
    { userId: ownBId, username: ownBId, name: 'Owner B', role: 'owner', companyId: compBId, status: 'active', tokenVersion: 1 },
    { userId: empB1Id, username: empB1Id, name: 'Emp B1', role: 'staff', companyId: compBId, status: 'active', tokenVersion: 1 },
    { userId: ownCId, username: ownCId, name: 'Owner C', role: 'owner', companyId: compCId, status: 'active', tokenVersion: 1 },
  ]);

  const tokSA = sign({ userId: sharedId, username: sharedId, role: 'param' });
  const tokDualOwner = sign({ userId: sharedId, username: sharedId, role: 'owner', companyId: compOwnId.toString() });
  const tokOwnA = sign({ userId: ownAId, username: ownAId, role: 'owner', companyId: compAId.toString() });
  const tokEmpA1 = sign({ userId: empA1Id, username: empA1Id, role: 'staff', companyId: compAId.toString() });

  // Test 1: Individual company 1:1 owner chat + reply routing
  const c1Res = await fetch(`${base}/api/dm/conversations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({ recipientId: ownAId }),
  });
  const c1 = await c1Res.json();
  await fetch(`${base}/api/dm/conversations/${c1._id}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({ content: 'Hello Owner A', messageType: 'text' }),
  });
  await fetch(`${base}/api/dm/conversations/${c1._id}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokOwnA}` },
    body: JSON.stringify({ content: 'Reply from Owner A', messageType: 'text' }),
  });
  await new Promise((r) => setTimeout(r, 200));

  const saConvos1 = await (await fetch(`${base}/api/dm/conversations`, { headers: { Authorization: `Bearer ${tokSA}` } })).json();
  const ownerConvos1 = await (await fetch(`${base}/api/dm/conversations`, { headers: { Authorization: `Bearer ${tokDualOwner}` } })).json();
  const saNotifs1 = await (await fetch(`${base}/api/notifications/user/${sharedId}`, { headers: { Authorization: `Bearer ${tokSA}` } })).json();
  const ownerNotifs1 = await (await fetch(`${base}/api/notifications/user/${sharedId}`, { headers: { Authorization: `Bearer ${tokDualOwner}` } })).json();

  check(
    c1Res.status === 200 &&
      saConvos1.some((c) => c._id === c1._id) &&
      !ownerConvos1.some((c) => c._id === c1._id) &&
      saNotifs1.some((n) => n.message.includes('Reply from Owner A') && n.targetRole === 'param') &&
      !ownerNotifs1.some((n) => n.message.includes('Reply from Owner A') || n.targetRole === 'param'),
    'Test 1: 1:1 owner reply routes ONLY to Super Admin (0 leaks to Company Owner account)',
    JSON.stringify({ saConvos: saConvos1.length, ownerConvos: ownerConvos1.length, saNotifs: saNotifs1.length, ownerNotifs: ownerNotifs1.length })
  );

  // Test 2: Company-wide message & employee reply
  const cwRes = await fetch(`${base}/api/dm/support/company-wide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({ companyId: compAId.toString() }),
  });
  const cw = await cwRes.json();
  await fetch(`${base}/api/dm/conversations/${cw._id}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({ content: 'Company A notice', messageType: 'text' }),
  });
  await fetch(`${base}/api/dm/conversations/${cw._id}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokEmpA1}` },
    body: JSON.stringify({ content: 'Employee A1 reply', messageType: 'text' }),
  });
  await new Promise((r) => setTimeout(r, 200));

  const ownerConvos2 = await (await fetch(`${base}/api/dm/conversations`, { headers: { Authorization: `Bearer ${tokDualOwner}` } })).json();
  const saNotifs2 = await (await fetch(`${base}/api/notifications/user/${sharedId}`, { headers: { Authorization: `Bearer ${tokSA}` } })).json();
  const ownerNotifs2 = await (await fetch(`${base}/api/notifications/user/${sharedId}`, { headers: { Authorization: `Bearer ${tokDualOwner}` } })).json();

  check(
    !ownerConvos2.some((c) => c._id === cw._id) &&
      saNotifs2.some((n) => n.message.includes('Employee A1 reply') && n.targetRole === 'param') &&
      !ownerNotifs2.some((n) => n.message.includes('Employee A1 reply')),
    'Test 2: Employee reply in company_support routes ONLY to Super Admin, never Company Owner',
    JSON.stringify({ saNotifs: saNotifs2.length, ownerNotifs: ownerNotifs2.length })
  );

  // Test 3 & 4: Selected companies broadcast ([Comp A, Comp B], excluding Comp C)
  await fetch(`${base}/api/dm/support/broadcast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({
      content: 'Selected A and B only',
      messageType: 'text',
      companyIds: [compAId.toString(), compBId.toString()],
    }),
  });
  await new Promise((r) => setTimeout(r, 200));

  const compBNotifs = await Notification.countDocuments({ userId: ownBId, message: { $regex: /Selected A and B only/ } });
  const compCNotifs = await Notification.countDocuments({ userId: ownCId, message: { $regex: /Selected A and B only/ } });
  const saSelfNotifs = await Notification.countDocuments({ userId: sharedId, message: { $regex: /Selected A and B only/ } });

  check(
    compBNotifs >= 1 && compCNotifs === 0 && saSelfNotifs === 0,
    'Test 3 & 4: Selected broadcast notifies A & B, excludes C, and sends 0 self-notifications',
    `compB=${compBNotifs} compC=${compCNotifs} saSelf=${saSelfNotifs}`
  );

  // Test 5: Dual-role Company Owner cannot access SA support conversation directly
  const accessCheck = await fetch(`${base}/api/dm/conversations/${cw._id}/messages`, {
    headers: { Authorization: `Bearer ${tokDualOwner}` },
  });
  check(
    accessCheck.status === 403,
    'Test 5: Dual-role Company Owner receives 403 on Super Admin support conversation',
    `status=${accessCheck.status}`
  );

  console.log(`\nSUMMARY: ${passed}/${total} checks passed.`);
  if (passed !== total) process.exitCode = 1;
} finally {
  await SuperAdmin.deleteMany({ adminId: sharedId });
  await Company.deleteMany({ _id: { $in: [compOwnId, compAId, compBId, compCId] } });
  await User.deleteMany({ userId: { $in: [sharedId, ownAId, empA1Id, ownBId, empB1Id, ownCId] } });
  await Conversation.deleteMany({
    $or: [
      { companyId: { $in: [compOwnId, compAId, compBId, compCId] } },
      { participants: { $in: [ownAId, ownBId, ownCId] } },
    ],
  });
  await DirectMessage.deleteMany({ senderId: { $in: [sharedId, ownAId, empA1Id, ownBId] } });
  await Notification.deleteMany({
    $or: [
      { userId: { $in: [sharedId, ownAId, empA1Id, ownBId, empB1Id, ownCId] } },
      { companyId: { $in: [compOwnId, compAId, compBId, compCId] } },
    ],
  });
  server.close();
  await mongoose.disconnect();
}
