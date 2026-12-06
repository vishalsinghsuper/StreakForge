/**
 * StreakForge — Local Device Storage Engine (IndexedDB + localStorage fallback)
 *
 * Stores 100% of user data (accounts, habits, events, archived events, notes,
 * attachments, avatars, and streak stats) directly on the user's device.
 * Zero remote database or MongoDB connection required.
 */

const DB_NAME = "streakforge_local_db";
const DB_VERSION = 1;
const TOKEN_KEY = "streakforge_token";
const FALLBACK_KEY = "streakforge_local_db_fallback_v1";

const STORES = ["users", "habits", "events", "notes", "userStates", "sessions"];

// ─────────────────────────────────────────────
// Helpers: IDs, Local Dates, SHA-256 Hashing
// ─────────────────────────────────────────────

export function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return (
    Date.now().toString(36) +
    "-" +
    Math.random().toString(36).slice(2, 10) +
    "-" +
    Math.random().toString(36).slice(2, 6)
  );
}

function randomHex(bytes = 16) {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const arr = new Uint8Array(bytes);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  let out = "";
  for (let i = 0; i < bytes * 2; i++) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

/** Local calendar date YYYY-MM-DD (device timezone) */
export function getLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function diffDaysLocal(fromYmd, toYmd) {
  const [fy, fm, fd] = fromYmd.split("-").map(Number);
  const [ty, tm, td] = toYmd.split("-").map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (24 * 60 * 60 * 1000));
}

/**
 * Pure-JS SHA-256 fallback for non-secure HTTP contexts (e.g. LAN mobile testing)
 * where window.crypto.subtle is unavailable.
 */
function sha256Fallback(ascii) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = "";
  const words = [];
  const asciiBitLength = ascii.length * 8;

  const hash = (sha256Fallback.h = sha256Fallback.h || []);
  const k = (sha256Fallback.k = sha256Fallback.k || []);
  let primeCounter = k.length;

  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += "\x80";
  while ((ascii.length % 64) - 56) ascii += "\x00";
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    if (j >> 8) return "";
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  const h = hash.slice(0, 8);
  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = h.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = h[0];
      const e = h[4];
      const temp1 =
        h[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & h[5]) ^ (~e & h[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));
      h.unshift((temp1 + temp2) | 0);
      h[4] = (h[4] + temp1) | 0;
      h.pop();
    }
    for (let i = 0; i < 8; i++) {
      h[i] = (h[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (h[i] >> (j * 8)) & 255;
      result += (b < 16 ? "0" : "") + b.toString(16);
    }
  }
  return result;
}

async function sha256Hex(text) {
  if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
    try {
      const encoded = new TextEncoder().encode(text);
      const digest = await crypto.subtle.digest("SHA-256", encoded);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    } catch {
      // Fall through to JS implementation
    }
  }
  const utf8 = unescape(encodeURIComponent(text));
  return sha256Fallback(utf8);
}

async function hashPassword(password, salt = randomHex(16)) {
  const hash = await sha256Hex(`${salt}:${password}`);
  return { salt, hash };
}

async function verifyPassword(password, salt, expectedHash) {
  const hash = await sha256Hex(`${salt}:${password}`);
  return hash === expectedHash;
}

// ─────────────────────────────────────────────
// IndexedDB Wrapper + localStorage Fallback
// ─────────────────────────────────────────────

let dbPromise = null;
let useFallback = false;

function readFallbackData() {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      for (const s of STORES) {
        if (!Array.isArray(parsed[s])) parsed[s] = [];
      }
      return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  const empty = {};
  for (const s of STORES) empty[s] = [];
  return empty;
}

function writeFallbackData(data) {
  localStorage.setItem(FALLBACK_KEY, JSON.stringify(data));
}

function openDatabase() {
  if (useFallback) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  if (typeof indexedDB === "undefined") {
    useFallback = true;
    return Promise.resolve(null);
  }

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains("users")) {
          const users = db.createObjectStore("users", { keyPath: "_id" });
          users.createIndex("username", "username", { unique: true });
          users.createIndex("email", "email", { unique: true });
        }
        if (!db.objectStoreNames.contains("habits")) {
          const habits = db.createObjectStore("habits", { keyPath: "_id" });
          habits.createIndex("userId", "userId", { unique: false });
        }
        if (!db.objectStoreNames.contains("events")) {
          const events = db.createObjectStore("events", { keyPath: "_id" });
          events.createIndex("userId", "userId", { unique: false });
        }
        if (!db.objectStoreNames.contains("notes")) {
          const notes = db.createObjectStore("notes", { keyPath: "_id" });
          notes.createIndex("userId", "userId", { unique: false });
        }
        if (!db.objectStoreNames.contains("userStates")) {
          const states = db.createObjectStore("userStates", { keyPath: "_id" });
          states.createIndex("userId", "userId", { unique: true });
        }
        if (!db.objectStoreNames.contains("sessions")) {
          db.createObjectStore("sessions", { keyPath: "token" });
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        useFallback = true;
        resolve(null);
      };
      req.onblocked = () => {
        useFallback = true;
        resolve(null);
      };
    } catch {
      useFallback = true;
      resolve(null);
    }
  });

  return dbPromise;
}

async function getAllFromStore(storeName) {
  const db = await openDatabase();
  if (!db) {
    return readFallbackData()[storeName] || [];
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function getByKey(storeName, key) {
  const db = await openDatabase();
  if (!db) {
    const keyField = storeName === "sessions" ? "token" : "_id";
    return (readFallbackData()[storeName] || []).find((r) => r[keyField] === key) || null;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function putRecord(storeName, record) {
  const db = await openDatabase();
  if (!db) {
    const data = readFallbackData();
    const keyField = storeName === "sessions" ? "token" : "_id";
    const list = data[storeName] || [];
    const idx = list.findIndex((r) => r[keyField] === record[keyField]);
    if (idx >= 0) list[idx] = record;
    else list.push(record);
    data[storeName] = list;
    writeFallbackData(data);
    return record;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).put(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error);
  });
}

async function deleteByKey(storeName, key) {
  const db = await openDatabase();
  if (!db) {
    const data = readFallbackData();
    const keyField = storeName === "sessions" ? "token" : "_id";
    data[storeName] = (data[storeName] || []).filter((r) => r[keyField] !== key);
    writeFallbackData(data);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function getByUserId(storeName, userId) {
  const db = await openDatabase();
  if (!db) {
    return (readFallbackData()[storeName] || []).filter((r) => r.userId === userId);
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const index = tx.objectStore(storeName).index("userId");
    const req = index.getAll(userId);
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function deleteByUserId(storeName, userId) {
  const records = await getByUserId(storeName, userId);
  await Promise.all(records.map((r) => deleteByKey(storeName, r._id)));
}

// ─────────────────────────────────────────────
// Token & Session Management
// ─────────────────────────────────────────────

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

async function createSession(userId) {
  const token = `local_${generateId()}`;
  await putRecord("sessions", {
    token,
    userId,
    createdAt: new Date().toISOString(),
  });
  return token;
}

async function requireCurrentUser() {
  const token = getToken();
  if (!token) {
    throw new Error("Not authenticated. Please sign in.");
  }
  const session = await getByKey("sessions", token);
  if (!session) {
    throw new Error("Session expired. Please sign in again.");
  }
  const user = await getByKey("users", session.userId);
  if (!user) {
    throw new Error("User account not found on this device.");
  }
  return user;
}

function publicUser(user) {
  return {
    username: user.username,
    display_name: user.displayName,
    email: user.email,
    isEmailVerified: true,
    profilePicture: user.profilePicture || "",
    dateOfBirth: user.dateOfBirth || null,
    themePreference: user.themePreference || "dark",
    createdAt: user.createdAt,
  };
}

// ─────────────────────────────────────────────
// File / Image Conversion Helpers (Device-Local)
// ─────────────────────────────────────────────

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Failed to read file from device."));
    reader.readAsDataURL(file);
  });
}

function compressAvatarDataUrl(dataUrl, maxDim = 512) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.width <= maxDim && img.height <= maxDim) {
        resolve(dataUrl);
        return;
      }
      const scale = Math.min(maxDim / img.width, maxDim / img.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/webp", 0.85));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// ─────────────────────────────────────────────
// Streak & Midnight Engine
// ─────────────────────────────────────────────

function defaultUserState(userId) {
  const now = new Date().toISOString();
  return {
    _id: generateId(),
    userId,
    activePillar: "General",
    statsMaster: { current: 0, prev: 0, best: 0 },
    statsIron: { current: 0, prev: 0, best: 0 },
    statsMind: { current: 0, prev: 0, best: 0 },
    statsGeneral: { current: 0, prev: 0, best: 0 },
    lastActiveDate: getLocalDateStr(),
    createdAt: now,
    updatedAt: now,
  };
}

function evalStreak(stats, isSuccessful) {
  if (isSuccessful) {
    stats.current += 1;
    stats.best = Math.max(stats.best, stats.current);
  } else {
    stats.prev = stats.current;
    stats.current = 0;
  }
}

async function getOrCreateState(userId) {
  const states = await getByUserId("userStates", userId);
  if (states.length > 0) return states[0];
  const created = defaultUserState(userId);
  await putRecord("userStates", created);
  return created;
}

async function runMidnightTransition(userId, archiveDateStr, missedExtraDays = 0) {
  const habits = await getByUserId("habits", userId);
  const events = await getByUserId("events", userId);
  const state = await getOrCreateState(userId);

  const iron = habits.filter((h) => h.pillar === "Iron");
  const mind = habits.filter((h) => h.pillar === "Mind");
  const general = habits.filter((h) => h.pillar === "General");

  if (habits.length) {
    evalStreak(state.statsMaster, habits.every((h) => h.done));
  }
  if (iron.length) evalStreak(state.statsIron, iron.every((h) => h.done));
  if (mind.length) evalStreak(state.statsMind, mind.every((h) => h.done));
  if (general.length) evalStreak(state.statsGeneral, general.every((h) => h.done));

  // If multiple full days elapsed without opening the app, reset streaks for missed days
  const extraPasses = Math.min(missedExtraDays, 2);
  for (let i = 0; i < extraPasses; i++) {
    if (habits.length) evalStreak(state.statsMaster, false);
    if (iron.length) evalStreak(state.statsIron, false);
    if (mind.length) evalStreak(state.statsMind, false);
    if (general.length) evalStreak(state.statsGeneral, false);
  }

  state.lastActiveDate = getLocalDateStr();
  state.updatedAt = new Date().toISOString();
  await putRecord("userStates", state);

  // Reset all habits to undone
  const now = new Date().toISOString();
  await Promise.all(
    habits.map((h) =>
      putRecord("habits", {
        ...h,
        done: false,
        updatedAt: now,
      })
    )
  );

  // Archive completed events
  const toArchive = events.filter((e) => e.done && !e.isArchived);
  await Promise.all(
    toArchive.map((e) =>
      putRecord("events", {
        ...e,
        isArchived: true,
        doneDate: e.doneDate || archiveDateStr || getLocalDateStr(),
        updatedAt: now,
      })
    )
  );

  return state;
}

async function syncMidnightIfNeeded(userId) {
  const state = await getOrCreateState(userId);
  const today = getLocalDateStr();
  if (!state.lastActiveDate) {
    state.lastActiveDate = today;
    await putRecord("userStates", state);
    return state;
  }
  if (state.lastActiveDate < today) {
    const daysDiff = diffDaysLocal(state.lastActiveDate, today);
    if (daysDiff >= 1) {
      return runMidnightTransition(userId, state.lastActiveDate, daysDiff - 1);
    }
  }
  return state;
}

// ─────────────────────────────────────────────
// Public Local API (Drop-in Replacement for HTTP API)
// ─────────────────────────────────────────────

export const localApi = {
  // Authentication
  async signup({ username, display_name, email, password }) {
    if (!username || !display_name || !email || !password) {
      throw new Error("All fields are required.");
    }
    if (password.length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }
    const normalizedUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(normalizedUsername)) {
      throw new Error("Username must be 3-20 chars: lowercase letters, numbers, underscores.");
    }
    const normalizedEmail = email.trim().toLowerCase();

    const users = await getAllFromStore("users");
    if (users.some((u) => u.username === normalizedUsername)) {
      throw new Error("That username is already taken on this device.");
    }
    if (users.some((u) => u.email === normalizedEmail)) {
      throw new Error("An account already exists with that email on this device.");
    }

    const { salt, hash } = await hashPassword(password);
    const now = new Date().toISOString();
    const user = {
      _id: generateId(),
      username: normalizedUsername,
      displayName: display_name.trim(),
      email: normalizedEmail,
      passwordHash: hash,
      passwordSalt: salt,
      isEmailVerified: true,
      profilePicture: "",
      dateOfBirth: null,
      themePreference: localStorage.getItem("sf_lp_theme") || "dark",
      createdAt: now,
      updatedAt: now,
    };

    await putRecord("users", user);
    await putRecord("userStates", defaultUserState(user._id));

    const token = await createSession(user._id);
    setToken(token);
    return { token, user: publicUser(user) };
  },

  async login({ username, password }) {
    if (!username || !password) {
      throw new Error("Username and password are required.");
    }
    const normalized = username.trim().toLowerCase();
    const users = await getAllFromStore("users");
    const user = users.find((u) => u.username === normalized || u.email === normalized);

    if (!user || user.isGuest) {
      throw new Error("Incorrect username or password.");
    }
    const valid = await verifyPassword(password, user.passwordSalt, user.passwordHash);
    if (!valid) {
      throw new Error("Incorrect username or password.");
    }

    const token = await createSession(user._id);
    setToken(token);
    return { token, user: publicUser(user) };
  },

  /** Instant local-only profile (no password/email needed) */
  async guestLogin() {
    const users = await getAllFromStore("users");
    let user = users.find((u) => u.username === "local_forge");
    if (!user) {
      const now = new Date().toISOString();
      user = {
        _id: generateId(),
        username: "local_forge",
        displayName: "Forge Member",
        email: "local@device",
        passwordHash: "",
        passwordSalt: "",
        isGuest: true,
        isEmailVerified: true,
        profilePicture: "",
        dateOfBirth: null,
        themePreference: localStorage.getItem("sf_lp_theme") || "dark",
        createdAt: now,
        updatedAt: now,
      };
      await putRecord("users", user);
      await putRecord("userStates", defaultUserState(user._id));
    }
    const token = await createSession(user._id);
    setToken(token);
    return { token, user: publicUser(user) };
  },

  async me() {
    const user = await requireCurrentUser();
    return publicUser(user);
  },

  async logout() {
    const token = getToken();
    if (token) {
      await deleteByKey("sessions", token);
    }
    clearToken();
    return { message: "Logged out successfully." };
  },

  async resendVerification() {
    return { message: "Local accounts on this device are automatically verified." };
  },

  async verifyEmail() {
    const user = await requireCurrentUser();
    const token = getToken();
    return { message: "Email verified.", token, user: publicUser(user) };
  },

  async forgotPassword({ email }) {
    if (!email) throw new Error("Email is required.");
    const normalizedEmail = email.trim().toLowerCase();
    const users = await getAllFromStore("users");
    const user = users.find((u) => u.email === normalizedEmail && !u.isGuest);
    if (!user) {
      throw new Error("No local account found with that email on this device.");
    }
    const rawToken = randomHex(24);
    user.passwordResetToken = rawToken;
    user.passwordResetExpires = Date.now() + 60 * 60 * 1000;
    user.updatedAt = new Date().toISOString();
    await putRecord("users", user);
    return {
      message: "Account found on this device. You can set a new password now.",
      localResetToken: rawToken,
    };
  },

  async resetPassword(token, { password }) {
    if (!password || password.length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }
    const users = await getAllFromStore("users");
    const user = users.find(
      (u) => u.passwordResetToken === token && u.passwordResetExpires > Date.now()
    );
    if (!user) {
      throw new Error("Invalid or expired reset token.");
    }
    const { salt, hash } = await hashPassword(password);
    user.passwordSalt = salt;
    user.passwordHash = hash;
    delete user.passwordResetToken;
    delete user.passwordResetExpires;
    user.updatedAt = new Date().toISOString();
    await putRecord("users", user);

    const sessionToken = await createSession(user._id);
    setToken(sessionToken);
    return { message: "Password reset successfully.", token: sessionToken, user: publicUser(user) };
  },

  async updateProfile({ displayName, dateOfBirth, profilePicture }) {
    if (!displayName || !displayName.trim()) {
      throw new Error("Display name cannot be empty.");
    }
    const user = await requireCurrentUser();
    user.displayName = displayName.trim();
    if (dateOfBirth !== undefined) {
      user.dateOfBirth = dateOfBirth ? new Date(dateOfBirth).toISOString() : null;
    }
    if (profilePicture !== undefined) {
      user.profilePicture = profilePicture;
    }
    user.updatedAt = new Date().toISOString();
    await putRecord("users", user);
    return publicUser(user);
  },

  async changePassword({ currentPassword, newPassword }) {
    const user = await requireCurrentUser();
    if (user.isGuest) {
      if (!newPassword || newPassword.length < 6) {
        throw new Error("New password must be at least 6 characters.");
      }
      const { salt, hash } = await hashPassword(newPassword);
      user.passwordSalt = salt;
      user.passwordHash = hash;
      user.isGuest = false;
      user.updatedAt = new Date().toISOString();
      await putRecord("users", user);
      return { message: "Password set successfully." };
    }

    if (!currentPassword || !newPassword) {
      throw new Error("Both current and new passwords are required.");
    }
    if (newPassword.length < 6) {
      throw new Error("New password must be at least 6 characters.");
    }
    const valid = await verifyPassword(currentPassword, user.passwordSalt, user.passwordHash);
    if (!valid) {
      throw new Error("Incorrect current password.");
    }
    const { salt, hash } = await hashPassword(newPassword);
    user.passwordSalt = salt;
    user.passwordHash = hash;
    user.updatedAt = new Date().toISOString();
    await putRecord("users", user);
    return { message: "Password updated successfully." };
  },

  async updateTheme(themePreference) {
    if (!["dark", "light"].includes(themePreference)) {
      throw new Error("Invalid theme preference.");
    }
    const user = await requireCurrentUser();
    user.themePreference = themePreference;
    user.updatedAt = new Date().toISOString();
    await putRecord("users", user);
    return publicUser(user);
  },

  async uploadProfilePicture(file) {
    if (!file) throw new Error("No file selected.");
    if (!file.type.startsWith("image/")) {
      throw new Error("Only image files are allowed for profile picture.");
    }
    if (file.size > 10 * 1024 * 1024) {
      throw new Error("Image must be smaller than 10 MB.");
    }
    const rawDataUrl = await readFileAsDataURL(file);
    const compressed = await compressAvatarDataUrl(rawDataUrl);
    const user = await requireCurrentUser();
    user.profilePicture = compressed;
    user.updatedAt = new Date().toISOString();
    await putRecord("users", user);
    return { url: compressed };
  },

  async exportData() {
    const user = await requireCurrentUser();
    const [habits, notes, events, state] = await Promise.all([
      getByUserId("habits", user._id),
      getByUserId("notes", user._id),
      getByUserId("events", user._id),
      getOrCreateState(user._id),
    ]);

    const data = {
      exportedAt: new Date().toISOString(),
      storage: "local-device",
      user: {
        username: user.username,
        displayName: user.displayName,
        email: user.email,
        createdAt: user.createdAt,
        dateOfBirth: user.dateOfBirth,
      },
      streaks: state,
      habits: habits.map((h) => ({
        text: h.text,
        pillar: h.pillar,
        done: h.done,
        createdAt: h.createdAt,
      })),
      notes: notes.map((n) => ({
        title: n.title,
        content: n.content,
        images: n.images || [],
        attachments: n.attachments || [],
        createdAt: n.createdAt,
      })),
      events: events.map((e) => ({
        text: e.text,
        deadline: e.deadline,
        done: e.done,
        isArchived: e.isArchived,
        doneDate: e.doneDate,
        createdAt: e.createdAt,
      })),
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "streakforge_data.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  },

  async importData(rawData) {
    const user = await requireCurrentUser();
    if (!rawData || typeof rawData !== "object") {
      throw new Error("Invalid backup file.");
    }
    const now = new Date().toISOString();

    // Clear current user's Forge data before restoring backup
    await Promise.all([
      deleteByUserId("habits", user._id),
      deleteByUserId("events", user._id),
      deleteByUserId("notes", user._id),
    ]);

    if (Array.isArray(rawData.habits)) {
      await Promise.all(
        rawData.habits.map((h) =>
          putRecord("habits", {
            _id: generateId(),
            userId: user._id,
            text: String(h.text || "").trim() || "Untitled Habit",
            pillar: ["Iron", "Mind", "General"].includes(h.pillar) ? h.pillar : "General",
            done: Boolean(h.done),
            createdAfterEditCutoff: Boolean(h.createdAfterEditCutoff),
            createdAt: h.createdAt || now,
            updatedAt: now,
          })
        )
      );
    }

    if (Array.isArray(rawData.events)) {
      await Promise.all(
        rawData.events.map((e) =>
          putRecord("events", {
            _id: generateId(),
            userId: user._id,
            text: String(e.text || "").trim() || "Untitled Event",
            deadline: e.deadline || null,
            done: Boolean(e.done),
            doneDate: e.doneDate || null,
            isArchived: Boolean(e.isArchived),
            createdAfterEditCutoff: Boolean(e.createdAfterEditCutoff),
            createdAt: e.createdAt || now,
            updatedAt: now,
          })
        )
      );
    }

    if (Array.isArray(rawData.notes)) {
      await Promise.all(
        rawData.notes.map((n) =>
          putRecord("notes", {
            _id: generateId(),
            userId: user._id,
            title: String(n.title || ""),
            content: String(n.content || ""),
            images: Array.isArray(n.images) ? n.images : [],
            attachments: Array.isArray(n.attachments) ? n.attachments : [],
            createdAt: n.createdAt || now,
            updatedAt: now,
          })
        )
      );
    }

    const existingState = await getOrCreateState(user._id);
    const s = rawData.streaks || {};
    await putRecord("userStates", {
      ...existingState,
      activePillar: ["Iron", "Mind", "General"].includes(s.activePillar) ? s.activePillar : "General",
      statsMaster: s.statsMaster || { current: 0, prev: 0, best: 0 },
      statsIron: s.statsIron || { current: 0, prev: 0, best: 0 },
      statsMind: s.statsMind || { current: 0, prev: 0, best: 0 },
      statsGeneral: s.statsGeneral || { current: 0, prev: 0, best: 0 },
      lastActiveDate: getLocalDateStr(),
      updatedAt: now,
    });

    return { message: "Backup restored to this device." };
  },

  async resetData() {
    const user = await requireCurrentUser();
    const state = await getOrCreateState(user._id);
    await Promise.all([
      deleteByUserId("habits", user._id),
      deleteByUserId("events", user._id),
      deleteByUserId("notes", user._id),
      putRecord("userStates", {
        ...state,
        activePillar: "General",
        statsMaster: { current: 0, prev: 0, best: 0 },
        statsIron: { current: 0, prev: 0, best: 0 },
        statsMind: { current: 0, prev: 0, best: 0 },
        statsGeneral: { current: 0, prev: 0, best: 0 },
        lastActiveDate: getLocalDateStr(),
        updatedAt: new Date().toISOString(),
      }),
    ]);
    return { message: "All Forge data reset successfully." };
  },

  async deleteAccount() {
    const user = await requireCurrentUser();
    const sessions = await getAllFromStore("sessions");
    await Promise.all([
      deleteByUserId("habits", user._id),
      deleteByUserId("events", user._id),
      deleteByUserId("notes", user._id),
      deleteByUserId("userStates", user._id),
      ...sessions.filter((s) => s.userId === user._id).map((s) => deleteByKey("sessions", s.token)),
      deleteByKey("users", user._id),
    ]);
    clearToken();
    return { message: "Account deleted from this device." };
  },

  // Habits
  async getHabits() {
    const user = await requireCurrentUser();
    await syncMidnightIfNeeded(user._id);
    const habits = await getByUserId("habits", user._id);
    return habits.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  },

  async createHabit({ text, pillar, createdAfterEditCutoff }) {
    const user = await requireCurrentUser();
    if (!text?.trim()) throw new Error("Habit text is required.");
    const now = new Date().toISOString();
    const habit = {
      _id: generateId(),
      userId: user._id,
      text: text.trim(),
      pillar: ["Iron", "Mind", "General"].includes(pillar) ? pillar : "General",
      done: false,
      createdAfterEditCutoff: Boolean(createdAfterEditCutoff),
      createdAt: now,
      updatedAt: now,
    };
    await putRecord("habits", habit);
    return habit;
  },

  async updateHabit(id, patch) {
    const user = await requireCurrentUser();
    const habit = await getByKey("habits", id);
    if (!habit || habit.userId !== user._id) throw new Error("Habit not found.");
    const updated = { ...habit, ...patch, updatedAt: new Date().toISOString() };
    await putRecord("habits", updated);
    return updated;
  },

  async deleteHabit(id) {
    const user = await requireCurrentUser();
    const habit = await getByKey("habits", id);
    if (!habit || habit.userId !== user._id) throw new Error("Habit not found.");
    await deleteByKey("habits", id);
    return null;
  },

  // Events
  async getEvents() {
    const user = await requireCurrentUser();
    await syncMidnightIfNeeded(user._id);
    const events = await getByUserId("events", user._id);
    return events
      .filter((e) => !e.isArchived)
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  },

  async getArchivedEvents() {
    const user = await requireCurrentUser();
    await syncMidnightIfNeeded(user._id);
    const events = await getByUserId("events", user._id);
    return events
      .filter((e) => e.isArchived)
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  },

  async createEvent({ text, deadline, createdAfterEditCutoff }) {
    const user = await requireCurrentUser();
    if (!text?.trim()) throw new Error("Event text is required.");
    const now = new Date().toISOString();
    const event = {
      _id: generateId(),
      userId: user._id,
      text: text.trim(),
      deadline: deadline || null,
      done: false,
      doneDate: null,
      isArchived: false,
      createdAfterEditCutoff: Boolean(createdAfterEditCutoff),
      createdAt: now,
      updatedAt: now,
    };
    await putRecord("events", event);
    return event;
  },

  async updateEvent(id, patch) {
    const user = await requireCurrentUser();
    const event = await getByKey("events", id);
    if (!event || event.userId !== user._id) throw new Error("Event not found.");
    const updated = { ...event, ...patch, updatedAt: new Date().toISOString() };
    await putRecord("events", updated);
    return updated;
  },

  async deleteEvent(id) {
    const user = await requireCurrentUser();
    const event = await getByKey("events", id);
    if (!event || event.userId !== user._id) throw new Error("Event not found.");
    await deleteByKey("events", id);
    return null;
  },

  // Notes
  async getNotes() {
    const user = await requireCurrentUser();
    const notes = await getByUserId("notes", user._id);
    return notes.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  },

  async createNote({ title, content, images, attachments }) {
    const user = await requireCurrentUser();
    const hasImages = images && images.length > 0;
    const hasAttachments = attachments && attachments.length > 0;
    if (!title?.trim() && !content?.trim() && !hasImages && !hasAttachments) {
      throw new Error("Title, content, or attachment is required.");
    }
    const now = new Date().toISOString();
    const note = {
      _id: generateId(),
      userId: user._id,
      title: (title || "").trim(),
      content: (content || "").trim(),
      images: images || [],
      attachments: attachments || [],
      createdAt: now,
      updatedAt: now,
    };
    await putRecord("notes", note);
    return note;
  },

  async deleteNote(id) {
    const user = await requireCurrentUser();
    const note = await getByKey("notes", id);
    if (!note || note.userId !== user._id) throw new Error("Note not found.");
    await deleteByKey("notes", id);
    return null;
  },

  async uploadFile(file) {
    await requireCurrentUser();
    if (!file) throw new Error("No file selected.");
    if (file.size > 25 * 1024 * 1024) {
      throw new Error("File must be smaller than 25 MB for local device storage.");
    }
    const dataUrl = await readFileAsDataURL(file);
    return {
      url: dataUrl,
      filename: file.name,
      size: file.size,
      mimeType: file.type || "application/octet-stream",
    };
  },

  // Stats
  async getStats() {
    const user = await requireCurrentUser();
    return syncMidnightIfNeeded(user._id);
  },

  async updateStats(patch) {
    const user = await requireCurrentUser();
    const state = await getOrCreateState(user._id);
    const updated = { ...state, ...patch, updatedAt: new Date().toISOString() };
    await putRecord("userStates", updated);
    return updated;
  },

  async midnight() {
    const user = await requireCurrentUser();
    return runMidnightTransition(user._id, getLocalDateStr(), 0);
  },

  async resetForge() {
    const user = await requireCurrentUser();
    const state = await getOrCreateState(user._id);
    await Promise.all([
      deleteByUserId("habits", user._id),
      deleteByUserId("events", user._id),
      putRecord("userStates", {
        ...state,
        activePillar: "General",
        statsMaster: { current: 0, prev: 0, best: 0 },
        statsIron: { current: 0, prev: 0, best: 0 },
        statsMind: { current: 0, prev: 0, best: 0 },
        statsGeneral: { current: 0, prev: 0, best: 0 },
        lastActiveDate: getLocalDateStr(),
        updatedAt: new Date().toISOString(),
      }),
    ]);
    return null;
  },
};
