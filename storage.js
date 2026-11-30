const STORAGE_KEY = 'chia_tien_nhom_clean_v1';
const SESSION_KEY = 'chia_tien_nhom_session_v1';

function createEmptyState() {
  return {
    users: [],
    groups: []
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const empty = createEmptyState();
      saveState(empty);
      return empty;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.groups)) {
      return createEmptyState();
    }
    return parsed;
  } catch (err) {
    console.error('Lỗi đọc dữ liệu localStorage:', err);
    return createEmptyState();
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function getSessionUserId() {
  return localStorage.getItem(SESSION_KEY) || null;
}

function setSessionUserId(userId) {
  if (userId) {
    localStorage.setItem(SESSION_KEY, userId);
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}
