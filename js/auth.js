function generateUuid() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function registerAccount(state, { name, email, password }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');

  if (!cleanName || !cleanEmail || cleanPass.length < 4) {
    return { ok: false, message: 'Vui lòng nhập đầy đủ tên, email và mật khẩu tối thiểu 4 ký tự.' };
  }

  const existed = state.users.find(
    u => u.email && u.email.toLowerCase() === cleanEmail && u.isRegistered !== false
  );
  if (existed) {
    return { ok: false, message: 'Email này đã được đăng ký. Hãy đăng nhập hoặc dùng email khác.' };
  }

  const guestUser = state.users.find(
    u => u.email && u.email.toLowerCase() === cleanEmail && u.isRegistered === false
  );

  if (guestUser) {
    guestUser.name = cleanName;
    guestUser.password = cleanPass;
    guestUser.isRegistered = true;
    saveState(state);
    setSessionUserId(guestUser.id);
    return { ok: true, user: guestUser };
  }

  const newUser = {
    id: generateUuid(),
    name: cleanName,
    email: cleanEmail,
    password: cleanPass,
    isRegistered: true
  };

  state.users.push(newUser);
  saveState(state);
  setSessionUserId(newUser.id);
  return { ok: true, user: newUser };
}

function loginAccount(state, { identifier, password }) {
  const key = String(identifier || '').trim().toLowerCase();
  const pass = String(password || '');

  if (!key || !pass) {
    return { ok: false, message: 'Vui lòng nhập thông tin đăng nhập và mật khẩu.' };
  }

  const user = state.users.find(
    u =>
      u.isRegistered !== false &&
      ((u.email && u.email.toLowerCase() === key) || u.name.toLowerCase() === key) &&
      u.password === pass
  );

  if (!user) {
    return { ok: false, message: 'Sai email/tên đăng nhập hoặc mật khẩu.' };
  }

  setSessionUserId(user.id);
  return { ok: true, user };
}

function logoutAccount() {
  setSessionUserId(null);
}

function getCurrentUser(state) {
  const uid = getSessionUserId();
  if (!uid) return null;
  return state.users.find(u => u.id === uid && u.isRegistered !== false) || null;
}

function isGroupOwner(group, userId) {
  if (!group || !userId) return false;
  return (group.createdBy || group.creatorId) === userId;
}

function findOrCreateMemberUser(state, inputRaw) {
  const text = String(inputRaw || '').trim();
  if (!text) return null;

  const isEmail = text.includes('@');
  if (isEmail) {
    const emailLower = text.toLowerCase();
    const byEmail = state.users.find(u => u.email && u.email.toLowerCase() === emailLower);
    if (byEmail) return byEmail;

    const newGuest = {
      id: generateUuid(),
      name: text.split('@')[0],
      email: emailLower,
      password: '',
      isRegistered: false
    };
    state.users.push(newGuest);
    return newGuest;
  }

  const byName = state.users.find(u => u.name.toLowerCase() === text.toLowerCase());
  if (byName) return byName;

  const newMember = {
    id: generateUuid(),
    name: text,
    email: '',
    password: '',
    isRegistered: false
  };
  state.users.push(newMember);
  return newMember;
}
