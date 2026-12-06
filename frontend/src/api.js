import { localApi, getToken, setToken, clearToken } from "./localDb";

export { getToken, setToken, clearToken };

/**
 * StreakForge API — Local Device Storage Engine
 *
 * Every operation reads and writes directly to the user's local device
 * (IndexedDB + localStorage). No MongoDB or remote server requests are made.
 */
export const api = {
  // Authentication
  login: (payload) => localApi.login(payload),
  signup: (payload) => localApi.signup(payload),
  guestLogin: () => localApi.guestLogin(),
  me: () => localApi.me(),
  logout: () => localApi.logout(),
  resendVerification: (payload) => localApi.resendVerification(payload),
  verifyEmail: (token) => localApi.verifyEmail(token),
  forgotPassword: (payload) => localApi.forgotPassword(payload),
  resetPassword: (token, payload) => localApi.resetPassword(token, payload),
  updateProfile: (payload) => localApi.updateProfile(payload),
  changePassword: (payload) => localApi.changePassword(payload),
  updateTheme: (themePreference) => localApi.updateTheme(themePreference),
  exportData: () => localApi.exportData(),
  importData: (data) => localApi.importData(data),
  resetData: () => localApi.resetData(),
  deleteAccount: () => localApi.deleteAccount(),
  uploadProfilePicture: (file) => localApi.uploadProfilePicture(file),
  setToken,
  getToken,
  clearToken,

  // Habits
  getHabits: () => localApi.getHabits(),
  createHabit: (payload) => localApi.createHabit(payload),
  updateHabit: (id, payload) => localApi.updateHabit(id, payload),
  deleteHabit: (id) => localApi.deleteHabit(id),

  // Events
  getEvents: () => localApi.getEvents(),
  getArchivedEvents: () => localApi.getArchivedEvents(),
  createEvent: (payload) => localApi.createEvent(payload),
  updateEvent: (id, payload) => localApi.updateEvent(id, payload),
  deleteEvent: (id) => localApi.deleteEvent(id),

  // Notes
  getNotes: () => localApi.getNotes(),
  createNote: (payload) => localApi.createNote(payload),
  deleteNote: (id) => localApi.deleteNote(id),
  uploadFile: (file) => localApi.uploadFile(file),

  // Stats
  getStats: () => localApi.getStats(),
  updateStats: (payload) => localApi.updateStats(payload),
  midnight: () => localApi.midnight(),
  resetForge: () => localApi.resetForge(),
};
