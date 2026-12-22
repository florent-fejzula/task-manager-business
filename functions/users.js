/* eslint-disable linebreak-style */
// Team & logins, managed from the app's Admin page.
//
// The app never writes profiles itself (Firestore rules forbid it), and
// self sign-up is switched off in Firebase Auth, so this callable is the only
// way people get access: a manager creates the login and the profile here.
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

const ROLES = ["employee", "manager"];

const clean = (value) => (typeof value === "string" ? value.trim() : "");

const profileRef = (uid) => admin.firestore().doc(`users/${uid}`);

// Throws unless the caller is signed in with an active manager profile.
const requireManager = async (auth) => {
  if (!auth) throw new HttpsError("unauthenticated", "Please log in again.");
  const snap = await profileRef(auth.uid).get();
  const profile = snap.exists ? snap.data() : {};
  if (profile.role !== "manager" || profile.disabled === true) {
    throw new HttpsError("permission-denied", "Only managers can do this.");
  }
};

// Turns Firebase Auth errors into messages a manager can act on.
const authError = (err) => {
  const messages = {
    "auth/email-already-exists": "That email already has a login.",
    "auth/invalid-email": "That email address doesn't look right.",
    "auth/invalid-password": "Password must be at least 6 characters.",
    "auth/user-not-found": "That login no longer exists.",
  };
  const message = messages[err.code];
  if (message) return new HttpsError("invalid-argument", message);
  console.error("Auth error:", err);
  return new HttpsError("internal", "Something went wrong. Try again.");
};

const checkRole = (role) => {
  if (!ROLES.includes(role)) {
    throw new HttpsError("invalid-argument", "Pick a role.");
  }
};

const checkName = (name) => {
  if (!name) throw new HttpsError("invalid-argument", "Enter a name.");
};

const listPeople = async () => {
  const logins = [];
  let pageToken;
  do {
    const page = await admin.auth().listUsers(1000, pageToken);
    logins.push(...page.users);
    pageToken = page.pageToken;
  } while (pageToken);

  const profiles = {};
  const snap = await admin.firestore().collection("users").get();
  snap.forEach((doc) => {
    profiles[doc.id] = doc.data();
  });

  const people = logins.map((user) => {
    const profile = profiles[user.uid];
    delete profiles[user.uid];
    return {
      uid: user.uid,
      email: user.email || "",
      hasLogin: true,
      hasProfile: Boolean(profile),
      name: profile ? profile.name || "" : "",
      role: profile ? profile.role || "" : "",
      disabled: user.disabled || Boolean(profile && profile.disabled),
      lastSeen: user.metadata.lastRefreshTime ||
        user.metadata.lastSignInTime || null,
      created: user.metadata.creationTime || null,
    };
  });

  // Profiles whose login was removed outside the app.
  for (const [uid, profile] of Object.entries(profiles)) {
    people.push({
      uid,
      email: "",
      hasLogin: false,
      hasProfile: true,
      name: profile.name || "",
      role: profile.role || "",
      disabled: true,
      lastSeen: null,
      created: null,
    });
  }

  return {people};
};

const createPerson = async (data, callerUid) => {
  const name = clean(data.name);
  const email = clean(data.email).toLowerCase();
  const password = typeof data.password === "string" ? data.password : "";
  const role = clean(data.role);
  checkName(name);
  checkRole(role);
  if (!email) throw new HttpsError("invalid-argument", "Enter an email.");

  let user;
  try {
    user = await admin.auth().createUser({email, password, displayName: name});
  } catch (err) {
    throw authError(err);
  }

  try {
    await profileRef(user.uid).set({
      name,
      role,
      disabled: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      createdBy: callerUid,
    });
  } catch (err) {
    // Don't leave a login behind that has no profile.
    await admin.auth().deleteUser(user.uid).catch(() => {});
    throw err;
  }

  return {uid: user.uid};
};

const updatePerson = async (data, callerUid) => {
  const uid = clean(data.uid);
  if (!uid) throw new HttpsError("invalid-argument", "Missing person.");
  const isSelf = uid === callerUid;

  const snap = await profileRef(uid).get();
  const profileUpdate = {};
  const authUpdate = {};

  if (data.name !== undefined) {
    profileUpdate.name = clean(data.name);
    checkName(profileUpdate.name);
    authUpdate.displayName = profileUpdate.name;
  }
  if (data.role !== undefined) {
    profileUpdate.role = clean(data.role);
    checkRole(profileUpdate.role);
    if (isSelf && profileUpdate.role !== "manager") {
      throw new HttpsError("failed-precondition",
          "You can't remove your own manager role.");
    }
  }
  if (data.disabled !== undefined) {
    profileUpdate.disabled = data.disabled === true;
    authUpdate.disabled = profileUpdate.disabled;
    if (isSelf && profileUpdate.disabled) {
      throw new HttpsError("failed-precondition",
          "You can't turn off your own login.");
    }
  }
  if (data.email !== undefined) {
    authUpdate.email = clean(data.email).toLowerCase();
  }
  if (data.password) authUpdate.password = String(data.password);

  // Giving access to a login that has no profile yet needs both fields.
  if (!snap.exists && (!profileUpdate.name || !profileUpdate.role)) {
    throw new HttpsError("invalid-argument", "Enter a name and a role.");
  }

  if (Object.keys(authUpdate).length) {
    try {
      await admin.auth().updateUser(uid, authUpdate);
    } catch (err) {
      throw authError(err);
    }
  }
  if (Object.keys(profileUpdate).length) {
    profileUpdate.updatedAt = admin.firestore.FieldValue.serverTimestamp();
    profileUpdate.updatedBy = callerUid;
    await profileRef(uid).set(profileUpdate, {merge: true});
  }
  // Sign them out everywhere as soon as access is turned off.
  if (authUpdate.disabled === true) {
    await admin.auth().revokeRefreshTokens(uid);
  }

  return {uid};
};

const deletePerson = async (data, callerUid) => {
  const uid = clean(data.uid);
  if (!uid) throw new HttpsError("invalid-argument", "Missing person.");
  if (uid === callerUid) {
    throw new HttpsError("failed-precondition",
        "You can't delete your own login.");
  }
  try {
    await admin.auth().deleteUser(uid);
  } catch (err) {
    if (err.code !== "auth/user-not-found") throw authError(err);
  }
  await profileRef(uid).delete();
  return {uid};
};

exports.manageUsers = onCall({maxInstances: 5}, async (request) => {
  await requireManager(request.auth);
  const data = request.data || {};
  const callerUid = request.auth.uid;

  switch (data.action) {
    case "list":
      return listPeople();
    case "create":
      return createPerson(data, callerUid);
    case "update":
      return updatePerson(data, callerUid);
    case "delete":
      return deletePerson(data, callerUid);
    default:
      throw new HttpsError("invalid-argument", "Unknown action.");
  }
});
