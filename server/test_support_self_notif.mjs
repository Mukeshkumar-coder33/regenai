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
const { createAndSendNotification } = await import(`file:///${serverRoot}/controllers/notificationController.js`);
const { sendFcmPushToUsers } = await import(`file:///${serverRoot}/utils/fcmPush.js`);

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
const compAId = new mongoose.Types.ObjectId();
const compBId = new mongoose.Types.ObjectId();
const saId = `SA_RegTest_${suf}`;
const ownerAId = `OWN_A_${suf}`;
const empA1Id = `EMP_A1_${suf}`;
const ownerBId = `OWN_B_${suf}`;
const empB1Id = `EMP_B1_${suf}`;

const saSharedToken = `fcm_sa_shared_token_${suf}`;
const ownAToken = `fcm_owna_token_${suf}`;
const empA1Token = `fcm_empa1_token_${suf}`;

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
  // Simulate dual-role SuperAdmin + Company Owner sharing a userId & FCM token
  await SuperAdmin.create({
    adminId: saId,
    username: saId,
    name: 'Vyshwa Test SA',
    role: 'param',
    status: 'active',
    tokenVersion: 1,
    pushTokens: [{ token: saSharedToken, platform: 'android' }],
  });

  await Company.create({
    _id: compAId,
    name: `RegTest Comp A ${suf}`,
    city: 'Chennai',
    phoneNumber: '9000000101',
    ownerId: ownerAId,
    status: 'active',
  });
  await Company.create({
    _id: compBId,
    name: `RegTest Comp B ${suf}`,
    city: 'Chennai',
    phoneNumber: '9000000102',
    ownerId: ownerBId,
    status: 'active',
  });

  await User.insertMany([
    // Dual-role owner record for SA on Comp A (mimics Vyshwa having owner User doc + pushTokens)
    {
      userId: saId,
      username: saId,
      name: 'Vyshwa Owner',
      role: 'owner',
      companyId: compAId,
      phone: '9876500100',
      status: 'active',
      tokenVersion: 1,
      pushTokens: [{ token: saSharedToken, platform: 'android' }],
    },
    {
      userId: ownerAId,
      username: ownerAId,
      name: 'Owner Alpha',
      role: 'owner',
      companyId: compAId,
      phone: '9876500101',
      status: 'active',
      tokenVersion: 1,
      pushTokens: [{ token: ownAToken, platform: 'android' }],
    },
    {
      userId: empA1Id,
      username: empA1Id,
      name: 'Emp Alpha 1',
      role: 'staff',
      companyId: compAId,
      phone: '9876500102',
      status: 'active',
      tokenVersion: 1,
      pushTokens: [{ token: empA1Token, platform: 'android' }],
    },
    {
      userId: ownerBId,
      username: ownerBId,
      name: 'Owner Beta',
      role: 'owner',
      companyId: compBId,
      phone: '9876500103',
      status: 'active',
      tokenVersion: 1,
    },
    {
      userId: empB1Id,
      username: empB1Id,
      name: 'Emp Beta 1',
      role: 'staff',
      companyId: compBId,
      phone: '9876500104',
      status: 'active',
      tokenVersion: 1,
    },
  ]);

  const tokSA = sign({ userId: saId, username: saId, role: 'param' });
  const tokOwnA = sign({ userId: ownerAId, username: ownerAId, role: 'owner', companyId: compAId.toString() });
  const tokEmpA1 = sign({ userId: empA1Id, username: empA1Id, role: 'staff', companyId: compAId.toString() });

  // TEST A: Super Admin sends text to all companies
  const msgAText = `bcast-alpha-${suf}`;
  const resA = await fetch(`${base}/api/dm/support/broadcast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({
      content: msgAText,
      messageType: 'text',
      clientBroadcastId: `bcast-a-${suf}`,
      companyIds: [compAId.toString(), compBId.toString()],
    }),
  });
  await resA.json();
  await new Promise((r) => setTimeout(r, 250));
  const saNotifCountA = await Notification.countDocuments({ userId: saId });
  const ownANotifA = await Notification.countDocuments({ userId: ownerAId, message: { $regex: new RegExp(msgAText) } });
  const empA1NotifA = await Notification.countDocuments({ userId: empA1Id, message: { $regex: new RegExp(msgAText) } });
  const saApiNotifsA = await (await fetch(`${base}/api/notifications/user/${saId}`, { headers: { Authorization: `Bearer ${tokSA}` } })).json();
  check(
    (resA.status === 200 || resA.status === 201) && saNotifCountA === 0 && ownANotifA >= 1 && empA1NotifA >= 1 && Array.isArray(saApiNotifsA) && saApiNotifsA.length === 0,
    'Test A: SA sends text to all companies -> recipients notified, SA receives 0 self-notifications',
    `status=${resA.status} saCount=${saNotifCountA} ownA=${ownANotifA} empA1=${empA1NotifA} apiLen=${saApiNotifsA?.length}`
  );

  // TEST B: Super Admin sends image to all companies
  const resB = await fetch(`${base}/api/dm/support/broadcast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({
      content: 'Image caption',
      messageType: 'image',
      attachments: [{ path: '/uploads/test_img.png', type: 'image/png', name: 'test_img.png' }],
      clientBroadcastId: `bcast-b-${suf}`,
      companyIds: [compAId.toString(), compBId.toString()],
    }),
  });
  await new Promise((r) => setTimeout(r, 250));
  const saNotifCountB = await Notification.countDocuments({ userId: saId });
  const empA1NotifB = await Notification.countDocuments({ userId: empA1Id, message: { $regex: /Image caption/ } });
  check(
    (resB.status === 200 || resB.status === 201) && saNotifCountB === 0 && empA1NotifB >= 1,
    'Test B: SA sends image to all companies -> recipients notified, SA receives 0 self-notifications',
    `status=${resB.status} saCount=${saNotifCountB} empA1=${empA1NotifB}`
  );

  // TEST C: Super Admin sends voice/audio/video to all companies
  for (const [mType, mime, ext] of [
    ['voice', 'audio/webm', 'webm'],
    ['audio', 'audio/mpeg', 'mp3'],
    ['video', 'video/mp4', 'mp4'],
  ]) {
    await fetch(`${base}/api/dm/support/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
      body: JSON.stringify({
        content: `Media ${mType}`,
        messageType: mType,
        attachments: [{ path: `/uploads/test_${mType}.${ext}`, type: mime, name: `test_${mType}.${ext}`, isVoice: mType === 'voice' }],
        clientBroadcastId: `bcast-c-${mType}-${suf}`,
        companyIds: [compAId.toString()],
      }),
    });
  }
  await new Promise((r) => setTimeout(r, 250));
  const saNotifCountC = await Notification.countDocuments({ userId: saId });
  const empA1MediaNotif = await Notification.countDocuments({ userId: empA1Id, message: { $regex: /Voice message|Media video/ } });
  check(
    saNotifCountC === 0 && empA1MediaNotif >= 1,
    'Test C: SA sends voice/audio/video -> recipients notified, SA receives 0 self-notifications',
    `saCount=${saNotifCountC} empA1Media=${empA1MediaNotif}`
  );

  // TEST D: Super Admin sends text to ONE company via company-wide conversation
  const cwRes = await fetch(`${base}/api/dm/support/company-wide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({ companyId: compAId.toString() }),
  });
  const cwConv = await cwRes.json();
  const msgDRes = await fetch(`${base}/api/dm/conversations/${cwConv._id}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({ content: 'One company msg D', messageType: 'text', clientMsgId: `msg-d-${suf}` }),
  });
  await new Promise((r) => setTimeout(r, 250));
  const saNotifCountD = await Notification.countDocuments({ userId: saId });
  const empA1MsgD = await Notification.countDocuments({ userId: empA1Id, message: { $regex: /One company msg D/ } });
  const empB1MsgD = await Notification.countDocuments({ userId: empB1Id, message: { $regex: /One company msg D/ } });
  check(
    cwRes.status === 200 && msgDRes.status === 201 && saNotifCountD === 0 && empA1MsgD >= 1 && empB1MsgD === 0,
    'Test D: SA sends text to one company -> Comp A notified, Comp B 0, SA 0',
    `sa=${saNotifCountD} empA1=${empA1MsgD} empB1=${empB1MsgD}`
  );

  // TEST E: Super Admin sends to selected companies (only Comp B)
  const resE = await fetch(`${base}/api/dm/support/broadcast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({
      content: 'Selected Comp B only',
      messageType: 'text',
      clientBroadcastId: `bcast-e-${suf}`,
      companyIds: [compBId.toString()],
    }),
  });
  await new Promise((r) => setTimeout(r, 250));
  const saNotifCountE = await Notification.countDocuments({ userId: saId });
  const empB1MsgE = await Notification.countDocuments({ userId: empB1Id, message: { $regex: /Selected Comp B only/ } });
  const empA1MsgE = await Notification.countDocuments({ userId: empA1Id, message: { $regex: /Selected Comp B only/ } });
  check(
    (resE.status === 200 || resE.status === 201) && saNotifCountE === 0 && empB1MsgE >= 1 && empA1MsgE === 0,
    'Test E: SA sends to selected companies -> only selected notified, SA 0',
    `sa=${saNotifCountE} empB1=${empB1MsgE} empA1=${empA1MsgE}`
  );

  // TEST F: Company owner replies -> Super Admin receives incoming notification
  const replyF = await fetch(`${base}/api/dm/conversations/${cwConv._id}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokOwnA}` },
    body: JSON.stringify({ content: 'Owner reply F', messageType: 'text', clientMsgId: `reply-f-${suf}` }),
  });
  await new Promise((r) => setTimeout(r, 250));
  const saOwnerReplyCount = await Notification.countDocuments({ userId: saId, message: { $regex: /Owner reply F/ } });
  check(
    replyF.status === 201 && saOwnerReplyCount >= 1,
    'Test F: Company owner replies -> SA receives incoming notification',
    `status=${replyF.status} saCount=${saOwnerReplyCount}`
  );

  // TEST G: Employee replies -> Super Admin receives incoming notification
  const replyG = await fetch(`${base}/api/dm/conversations/${cwConv._id}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokEmpA1}` },
    body: JSON.stringify({ content: 'Employee reply G', messageType: 'text', clientMsgId: `reply-g-${suf}` }),
  });
  await new Promise((r) => setTimeout(r, 250));
  const saEmpReplyCount = await Notification.countDocuments({ userId: saId, message: { $regex: /Employee reply G/ } });
  check(
    replyG.status === 201 && saEmpReplyCount >= 1,
    'Test G: Employee replies -> SA receives incoming notification',
    `status=${replyG.status} saCount=${saEmpReplyCount}`
  );

  // TEST H: Incoming voice/video call to Super Admin still creates notification
  const callNotif = await createAndSendNotification({
    userId: saId,
    senderId: ownerAId,
    senderName: 'Owner Alpha',
    type: 'voice_call',
    title: 'Incoming Call',
    message: 'Incoming voice call',
    companyId: compAId.toString(),
  });
  check(
    !!callNotif && callNotif.userId === saId && callNotif.type === 'voice_call',
    'Test H: Incoming voice call to SA is preserved',
    JSON.stringify(callNotif)
  );

  // TEST I: Broadcast retry idempotency + direct self-notification blocked (case-insensitive & auditSenderId)
  await fetch(`${base}/api/dm/support/broadcast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSA}` },
    body: JSON.stringify({
      content: msgAText,
      messageType: 'text',
      clientBroadcastId: `bcast-a-${suf}`, // same clientBroadcastId retry
      companyIds: [compAId.toString(), compBId.toString()],
    }),
  });
  await new Promise((r) => setTimeout(r, 250));
  const ownANotifAfterRetry = await Notification.countDocuments({ userId: ownerAId, message: { $regex: new RegExp(msgAText) } });
  const directSelf1 = await createAndSendNotification({
    userId: saId,
    senderId: saId.toLowerCase(),
    senderName: 'REGEN-SUPPORT',
    type: 'text_message',
    title: 'REGEN-SUPPORT',
    message: 'self-test',
  });
  const directSelf2 = await createAndSendNotification({
    userId: saId,
    senderId: 'REGEN-SUPPORT',
    senderName: 'REGEN-SUPPORT',
    type: 'text_message',
    title: 'REGEN-SUPPORT',
    message: 'self-test-audit',
    metadata: { auditSenderId: saId.toUpperCase() },
  });
  check(
    ownANotifAfterRetry === ownANotifA && directSelf1 === null && directSelf2 === null,
    'Test I: Retry does not duplicate notifications & self-notification blocked (case-insensitive + auditSenderId)',
    `afterRetry=${ownANotifAfterRetry} before=${ownANotifA} d1=${directSelf1} d2=${directSelf2}`
  );

  // TEST J: FCM token exclusion removes sender userId and shared sender tokens even if passed in userIds
  const fcmRes = await sendFcmPushToUsers({
    userIds: [saId, saId.toLowerCase()],
    excludeUserIds: [saId.toUpperCase()],
    title: 'REGEN-SUPPORT',
    body: 'should not send',
    data: { type: 'text_message', senderId: 'REGEN-SUPPORT', auditSenderId: saId },
  });
  check(
    fcmRes.targetedTokens === 0 && fcmRes.sentCount === 0,
    'Test J: sendFcmPushToUsers excludes sender userIds and shared FCM tokens',
    JSON.stringify(fcmRes)
  );

  console.log(`\nSUMMARY: ${passed}/${total} checks passed.`);
  if (passed !== total) process.exitCode = 1;
} finally {
  await SuperAdmin.deleteMany({ adminId: saId });
  await Company.deleteMany({ _id: { $in: [compAId, compBId] } });
  await User.deleteMany({ userId: { $in: [saId, ownerAId, empA1Id, ownerBId, empB1Id] } });
  await Conversation.deleteMany({ companyId: { $in: [compAId, compBId] } });
  await DirectMessage.deleteMany({ companyId: { $in: [compAId, compBId] } });
  await Notification.deleteMany({
    $or: [
      { userId: { $in: [saId, ownerAId, empA1Id, ownerBId, empB1Id] } },
      { companyId: { $in: [compAId, compBId] } },
    ],
  });
  server.close();
  await mongoose.disconnect();
}
