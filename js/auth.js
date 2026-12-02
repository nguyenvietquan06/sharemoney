function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

function getCurrentUser(state) {
  const uid = getSessionUserId();
  if (!uid) return null;
  return (state?.users || []).find(u => u.id === uid) || null;
}

function isGroupOwner(group, userId) {
  if (!group || !userId) return false;
  return group.createdBy === userId;
}

function registerAccount(state, { name, email, password }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');

  if (!cleanName || !cleanEmail || cleanPass.length < 4) {
    return { ok: false, message: 'Vui lòng nhập đầy đủ tên, email và mật khẩu từ 4 ký tự.' };
  }

  state.users = state.users || [];
  const existing = state.users.find(u => (u.email || '').toLowerCase() === cleanEmail);
  if (existing && existing.isRegistered !== false) {
    return { ok: false, message: 'Email này đã được đăng ký tài khoản.' };
  }

  if (existing) {
    existing.name = cleanName;
    existing.password = cleanPass;
    existing.isRegistered = true;
    setSessionUserId(existing.id);
    return { ok: true, user: existing };
  }

  const newUser = {
    id: generateUuid(),
    name: cleanName,
    email: cleanEmail,
    password: cleanPass,
    isRegistered: true
  };
  state.users.push(newUser);
  setSessionUserId(newUser.id);
  return { ok: true, user: newUser };
}

function loginAccount(state, { identifier, password }) {
  const key = String(identifier || '').trim().toLowerCase();
  const pass = String(password || '');
  if (!key || !pass) {
    return { ok: false, message: 'Vui lòng nhập email/tên đăng nhập và mật khẩu.' };
  }

  const found = (state?.users || []).find(u => {
    const em = (u.email || '').toLowerCase();
    const nm = (u.name || '').trim().toLowerCase();
    return (em === key || nm === key) && u.password === pass;
  });

  if (!found) {
    return { ok: false, message: 'Sai thông tin đăng nhập hoặc mật khẩu.' };
  }

  setSessionUserId(found.id);
  return { ok: true, user: found };
}

function logoutAccount() {
  setSessionUserId(null);
}

function findOrCreateMemberUser(state, rawInput) {
  const clean = String(rawInput || '').trim();
  if (!clean) return null;

  state.users = state.users || [];
  const lower = clean.toLowerCase();

  const byEmail = state.users.find(u => (u.email || '').toLowerCase() === lower);
  if (byEmail) return byEmail;

  const byName = state.users.find(u => (u.name || '').trim().toLowerCase() === lower);
  if (byName) return byName;

  const isEmail = clean.includes('@');
  const displayName = isEmail ? clean.split('@')[0] : clean;
  const newMember = {
    id: generateUuid(),
    name: displayName,
    email: isEmail ? lower : `${generateUuid().slice(0, 8)}@local.member`,
    password: '',
    isRegistered: false
  };
  state.users.push(newMember);
  return newMember;
}
