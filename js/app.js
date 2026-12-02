let state = loadState();
let activeGroupId = null;
let activeTab = 'expenses';
let pendingDeleteGroupId = null;
let openedExpenseDetailId = null;

function safeEscapeHtml(str) {
  if (typeof escapeHtml === 'function') return escapeHtml(str);
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showAuthAlert(msg) {
  const box = document.getElementById('authAlert');
  if (!box) return;
  if (!msg) {
    box.style.display = 'none';
    box.textContent = '';
    return;
  }
  box.style.display = 'block';
  box.textContent = msg;
}

function showFeedback(elementId, msg, isError = false) {
  const box = document.getElementById(elementId);
  if (!box) return;
  if (!msg) {
    box.style.display = 'none';
    box.textContent = '';
    return;
  }
  box.style.display = 'block';
  box.style.color = isError ? '#b91c1c' : '#15803d';
  box.textContent = msg;
}

function switchAuthTab(tabName) {
  showAuthAlert('');
  document.querySelectorAll('.auth-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-auth-tab') === tabName);
  });
  document.getElementById('loginForm').style.display = tabName === 'login' ? 'block' : 'none';
  document.getElementById('registerForm').style.display = tabName === 'register' ? 'block' : 'none';
}

function getUserGroups(currentUser) {
  if (!currentUser) return [];
  return state.groups.filter(g => (g.memberIds || []).includes(currentUser.id));
}

function renderProfileSection(currentUser, userGroups) {
  if (!currentUser) return;

  const { friends, incomingRequests } = typeof getFriendsForUser === 'function'
    ? getFriendsForUser(currentUser.id)
    : { friends: [], incomingRequests: [] };

  const avatarEl = document.getElementById('profileAvatar');
  const nameEl = document.getElementById('profileDisplayName');
  const emailEl = document.getElementById('profileEmailText');
  const statsEl = document.getElementById('profileStatsText');
  const inputEl = document.getElementById('profileNameInput');

  const initial = (currentUser.name || 'U').trim().charAt(0).toUpperCase() || 'U';
  if (avatarEl) avatarEl.textContent = initial;
  if (nameEl) nameEl.textContent = currentUser.name;
  if (emailEl) emailEl.textContent = currentUser.email || 'Chưa cập nhật email';
  if (statsEl) {
    statsEl.textContent = `${userGroups.length} nhóm · ${friends.length} bạn bè · ${incomingRequests.length} lời mời chờ`;
  }
  if (inputEl && document.activeElement !== inputEl) {
    inputEl.value = currentUser.name || '';
  }
}

function renderFriendsSection(currentUser) {
  if (!currentUser || typeof getFriendsForUser !== 'function') return;

  const { friends, incomingRequests, outgoingRequests } = getFriendsForUser(currentUser.id);
  const activeGroup = state.groups.find(g => g.id === activeGroupId);
  const canAddToActiveGroup = activeGroup && isGroupOwner(activeGroup, currentUser.id);

  const incomingCountEl = document.getElementById('incomingCount');
  const friendsCountEl = document.getElementById('friendsCount');
  if (incomingCountEl) incomingCountEl.textContent = incomingRequests.length;
  if (friendsCountEl) friendsCountEl.textContent = friends.length;

  const incomingBox = document.getElementById('incomingRequestsList');
  if (incomingBox) {
    incomingBox.innerHTML = incomingRequests.length
      ? incomingRequests.map(req => `
          <div class="friend-item">
            <div>
              <div><strong>${safeEscapeHtml(req.name)}</strong></div>
              <div class="row-sub">${safeEscapeHtml(req.email || '')}</div>
            </div>
            <div class="friend-actions">
              <button type="button" class="btn-sm btn-primary" data-accept-friend="${req.friendshipId}">Chấp nhận</button>
              <button type="button" class="btn-sm btn-secondary" data-reject-friend="${req.friendshipId}">Từ chối</button>
            </div>
          </div>
        `).join('')
      : '<div class="row-sub">Không có lời mời nào đang chờ.</div>';
  }

  const outgoingBox = document.getElementById('outgoingRequestsList');
  if (outgoingBox) {
    outgoingBox.innerHTML = outgoingRequests.length
      ? outgoingRequests.map(req => `
          <div class="friend-item">
            <div>
              <div><strong>${safeEscapeHtml(req.name)}</strong></div>
              <div class="row-sub">${safeEscapeHtml(req.email || '')} · Đang chờ</div>
            </div>
            <button type="button" class="btn-sm btn-secondary" data-reject-friend="${req.friendshipId}">Hủy</button>
          </div>
        `).join('')
      : '<div class="row-sub">Chưa gửi lời mời nào.</div>';
  }

  const friendsBox = document.getElementById('friendsListBox');
  if (friendsBox) {
    friendsBox.innerHTML = friends.length
      ? friends.map(f => {
          const alreadyInGroup = activeGroup ? (activeGroup.memberIds || []).includes(f.id) : false;
          let actionHtml = '';
          if (canAddToActiveGroup && !alreadyInGroup) {
            actionHtml += `<button type="button" class="btn-sm btn-primary" data-add-friend-to-group="${f.id}">+ Vào nhóm</button>`;
          } else if (alreadyInGroup) {
            actionHtml += `<span class="row-sub">Đã có trong nhóm</span>`;
          }
          actionHtml += `<button type="button" class="btn-sm btn-danger" data-remove-friend="${f.friendshipId}" data-friend-name="${safeEscapeHtml(f.name)}">Xóa bạn</button>`;

          return `
            <div class="friend-item">
              <div>
                <div><strong>${safeEscapeHtml(f.name)}</strong></div>
                <div class="row-sub">${safeEscapeHtml(f.email || '')}</div>
              </div>
              <div class="friend-actions">${actionHtml}</div>
            </div>
          `;
        }).join('')
      : '<div class="row-sub">Chưa có bạn bè. Hãy nhập email ở trên để kết bạn!</div>';
  }
}

function renderFriendQuickSelect(currentUser) {
  const box = document.getElementById('friendQuickSelectBox');
  if (!box || !currentUser || typeof getFriendsForUser !== 'function') return;

  const { friends } = getFriendsForUser(currentUser.id);
  if (!friends.length) {
    box.innerHTML = '<div class="row-sub">Chưa có bạn bè nào. Bạn có thể nhập thêm ở ô bên dưới hoặc kết bạn trước.</div>';
    return;
  }

  box.innerHTML = friends.map(f => `
    <label class="quick-friend-chip">
      <input type="checkbox" class="quick-friend-check" value="${f.id}" />
      <span>${safeEscapeHtml(f.name)}</span>
    </label>
  `).join('');
}

function refreshApp(options = {}) {
  const { persistToCloud = true } = options;
  if (persistToCloud) {
    saveState(state);
  } else {
    memoryState = state;
  }
  const currentUser = getCurrentUser(state);

  const authScreen = document.getElementById('authScreen');
  const appShell = document.getElementById('appShell');

  if (!currentUser) {
    authScreen.style.display = 'flex';
    appShell.style.display = 'none';
    return;
  }

  authScreen.style.display = 'none';
  appShell.style.display = 'block';

  const userGroups = getUserGroups(currentUser);
  if (!userGroups.some(g => g.id === activeGroupId)) {
    activeGroupId = userGroups[0]?.id || null;
  }

  if (typeof renderHeaderSummary === 'function') {
    renderHeaderSummary(state, userGroups, currentUser);
  }
  if (typeof renderGroupList === 'function') {
    renderGroupList(state, userGroups, activeGroupId, currentUser);
  }
  if (typeof renderActiveGroup === 'function') {
    renderActiveGroup(state, userGroups, activeGroupId, activeTab, currentUser);
  }

  renderProfileSection(currentUser, userGroups);
  renderFriendsSection(currentUser);

  if (openedExpenseDetailId && typeof renderExpenseDetailModalContent === 'function') {
    const group = state.groups.find(g => g.id === activeGroupId);
    const exp = group?.expenses?.find(e => e.id === openedExpenseDetailId);
    if (group && exp) {
      renderExpenseDetailModalContent(state, group, exp, isGroupOwner(group, currentUser.id));
    }
  }
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('open');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('open');
  if (id === 'expenseDetailModal') {
    openedExpenseDetailId = null;
  }
}

function openExpenseDetailModal(expenseId) {
  const currentUser = getCurrentUser(state);
  const group = state.groups.find(g => g.id === activeGroupId);
  if (!group || !currentUser) return;
  const expense = (group.expenses || []).find(e => e.id === expenseId);
  if (!expense) return;

  openedExpenseDetailId = expenseId;
  if (typeof renderExpenseDetailModalContent === 'function') {
    renderExpenseDetailModalContent(state, group, expense, isGroupOwner(group, currentUser.id));
  }
  openModal('expenseDetailModal');
}

function toggleExpenseSharePaid(expenseId, targetUid) {
  const currentUser = getCurrentUser(state);
  const group = state.groups.find(g => g.id === activeGroupId);
  if (!group || !currentUser || !isGroupOwner(group, currentUser.id)) {
    alert('Chỉ người tạo nhóm mới có quyền đánh dấu đã trả hay chưa trả.');
    return;
  }

  const expense = (group.expenses || []).find(e => e.id === expenseId);
  if (!expense || targetUid === expense.payerId) return;

  expense.paidUserIds = Array.isArray(expense.paidUserIds) ? expense.paidUserIds : [];
  const idx = expense.paidUserIds.indexOf(targetUid);
  if (idx >= 0) {
    expense.paidUserIds.splice(idx, 1);
  } else {
    expense.paidUserIds.push(targetUid);
  }

  refreshApp({ persistToCloud: false });
  saveState(state).then(async () => {
    if (typeof syncStateFromCloud === 'function') {
      state = await syncStateFromCloud();
      refreshApp({ persistToCloud: false });
    }
  });
}

function openDeleteGroupModal(groupId) {
  const currentUser = getCurrentUser(state);
  const group = state.groups.find(g => g.id === groupId);
  if (!group || !isGroupOwner(group, currentUser?.id)) {
    alert('Chỉ người tạo nhóm mới có quyền xóa nhóm này.');
    return;
  }

  pendingDeleteGroupId = groupId;
  document.getElementById('deleteGroupMessage').textContent =
    `Bạn có chắc chắn muốn xóa nhóm "${group.name}" không? Toàn bộ lịch sử chi tiêu trong nhóm này sẽ bị xóa.`;

  const balances = typeof calculateGroupBalances === 'function' ? calculateGroupBalances(group) : {};
  const unsettledCount = Object.values(balances).filter(v => Math.round(v) !== 0).length;
  const warningEl = document.getElementById('deleteDebtWarning');

  if (unsettledCount > 0) {
    warningEl.style.display = 'block';
    warningEl.textContent = 'Lưu ý: Nhóm này vẫn còn khoản công nợ chưa sòng phẳng. Bạn vẫn có thể xóa nếu muốn.';
  } else {
    warningEl.style.display = 'none';
    warningEl.textContent = '';
  }

  openModal('deleteGroupModal');
}

function openManageMembersModal() {
  const currentUser = getCurrentUser(state);
  const group = state.groups.find(g => g.id === activeGroupId);
  if (!group || !isGroupOwner(group, currentUser?.id)) {
    alert('Chỉ người tạo nhóm mới có quyền sửa thành viên.');
    return;
  }

  document.getElementById('addMemberForm').reset();
  if (typeof renderManageMembersModalList === 'function') {
    renderManageMembersModalList(state, group);
  }
  openModal('manageMembersModal');
}

function openAddExpenseModal() {
  const currentUser = getCurrentUser(state);
  const group = state.groups.find(g => g.id === activeGroupId);
  if (!group || !currentUser) return;

  document.getElementById('addExpenseForm').reset();
  const payerSelect = document.getElementById('expensePayerSelect');
  payerSelect.innerHTML = group.memberIds.map(uid =>
    `<option value="${uid}" ${uid === currentUser.id ? 'selected' : ''}>${safeEscapeHtml(getUserName(state, uid))}</option>`
  ).join('');

  renderExpenseParticipants(group);
  openModal('addExpenseModal');
}

function getSelectedSplitMode() {
  const checked = document.querySelector('input[name="splitMode"]:checked');
  return checked ? checked.value : 'equal';
}

function renderExpenseParticipants(group) {
  const box = document.getElementById('expenseParticipantsBox');
  const mode = getSelectedSplitMode();

  box.innerHTML = group.memberIds.map(uid => `
    <div class="participant-row">
      <label class="participant-left">
        <input type="checkbox" class="participant-check" data-uid="${uid}" checked />
        <span>${safeEscapeHtml(getUserName(state, uid))}</span>
      </label>
      ${mode === 'exact'
        ? `<input type="number" class="exact-input" data-exact-uid="${uid}" min="0" step="100" placeholder="0" />`
        : `<span class="row-sub" data-equal-preview="${uid}">0đ</span>`
      }
    </div>
  `).join('');

  updateSplitPreview(group);
}

function updateSplitPreview(group) {
  const totalAmount = Number(document.getElementById('expenseAmountInput').value) || 0;
  const mode = getSelectedSplitMode();
  const summaryBar = document.getElementById('splitSummaryBar');

  const checkedUids = Array.from(document.querySelectorAll('.participant-check:checked'))
    .map(cb => cb.getAttribute('data-uid'));

  document.querySelectorAll('.participant-check').forEach(cb => {
    const uid = cb.getAttribute('data-uid');
    const exactInput = document.querySelector(`.exact-input[data-exact-uid="${uid}"]`);
    if (exactInput) exactInput.disabled = !cb.checked;
  });

  if (mode === 'equal') {
    const splits = typeof computeEqualSplits === 'function' ? computeEqualSplits(totalAmount, checkedUids) : {};
    group.memberIds.forEach(uid => {
      const previewEl = document.querySelector(`[data-equal-preview="${uid}"]`);
      if (previewEl) {
        previewEl.textContent = formatVND(splits[uid] || 0);
      }
    });
    summaryBar.style.color = 'var(--text-muted)';
    summaryBar.textContent = `Chia đều cho ${checkedUids.length} người (tổng ${formatVND(totalAmount)})`;
  } else {
    let sumExact = 0;
    checkedUids.forEach(uid => {
      const inp = document.querySelector(`.exact-input[data-exact-uid="${uid}"]`);
      sumExact += Number(inp?.value) || 0;
    });

    const diff = totalAmount - sumExact;
    if (diff === 0) {
      summaryBar.style.color = 'var(--primary)';
      summaryBar.textContent = `Đã khớp tổng tiền: ${formatVND(sumExact)}`;
    } else {
      summaryBar.style.color = 'var(--danger)';
      summaryBar.textContent = diff > 0
        ? `Còn thiếu ${formatVND(diff)} so với tổng tiền`
        : `Đang vượt quá ${formatVND(Math.abs(diff))} so với tổng tiền`;
    }
  }
}

function bindEvents() {
  document.querySelectorAll('[data-auth-tab]').forEach(btn => {
    btn.addEventListener('click', () => switchAuthTab(btn.getAttribute('data-auth-tab')));
  });

  document.getElementById('registerForm').addEventListener('submit', async e => {
    e.preventDefault();
    const name = document.getElementById('regNameInput').value;
    const email = document.getElementById('regEmailInput').value;
    const password = document.getElementById('regPasswordInput').value;
    const confirm = document.getElementById('regConfirmInput').value;

    if (password !== confirm) {
      showAuthAlert('Mật khẩu nhập lại không khớp.');
      return;
    }

    const res = registerAccount(state, { name, email, password });
    if (!res.ok) {
      showAuthAlert(res.message);
      return;
    }

    document.getElementById('registerForm').reset();
    showAuthAlert('');
    await saveState(state);
    if (typeof syncStateFromCloud === 'function') {
      state = await syncStateFromCloud();
    }
    refreshApp({ persistToCloud: false });
  });

  document.getElementById('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const identifier = document.getElementById('loginEmailInput').value;
    const password = document.getElementById('loginPasswordInput').value;

    if (typeof syncStateFromCloud === 'function') {
      state = await syncStateFromCloud();
    }

    const res = loginAccount(state, { identifier, password });
    if (!res.ok) {
      showAuthAlert(res.message);
      return;
    }

    document.getElementById('loginForm').reset();
    showAuthAlert('');
    refreshApp({ persistToCloud: false });
  });

  document.getElementById('btnLogout').addEventListener('click', () => {
    logoutAccount();
    activeGroupId = null;
    activeTab = 'expenses';
    openedExpenseDetailId = null;
    showFeedback('friendFeedback', '');
    showFeedback('profileFeedback', '');
    switchAuthTab('login');
    refreshApp({ persistToCloud: false });
  });

  document.getElementById('btnToggleProfilePanel').addEventListener('click', () => {
    const panel = document.getElementById('profilePanel');
    const btn = document.getElementById('btnToggleProfilePanel');
    if (!panel) return;
    const isHidden = panel.style.display === 'none';
    panel.style.display = isHidden ? 'block' : 'none';
    if (btn) btn.classList.toggle('active-nav', isHidden);
  });

  document.getElementById('updateProfileForm').addEventListener('submit', async e => {
    e.preventDefault();
    const currentUser = getCurrentUser(state);
    if (!currentUser) return;

    const inputEl = document.getElementById('profileNameInput');
    try {
      const updatedName = await updateUserProfileName(currentUser.id, inputEl.value);
      state = loadState();
      showFeedback('profileFeedback', `Đã cập nhật tên hiển thị thành "${updatedName}".`);
      refreshApp({ persistToCloud: false });
    } catch (err) {
      showFeedback('profileFeedback', err.message || 'Không thể cập nhật tên hiển thị.', true);
    }
  });

  document.getElementById('btnToggleFriendsPanel').addEventListener('click', () => {
    const panel = document.getElementById('friendsPanel');
    const btn = document.getElementById('btnToggleFriendsPanel');
    if (!panel) return;
    const isHidden = panel.style.display === 'none';
    panel.style.display = isHidden ? 'block' : 'none';
    if (btn) btn.classList.toggle('active-nav', isHidden);
  });

  document.getElementById('sendFriendRequestForm').addEventListener('submit', async e => {
    e.preventDefault();
    const currentUser = getCurrentUser(state);
    if (!currentUser) return;

    const emailInput = document.getElementById('friendEmailInput');
    try {
      const target = await sendFriendRequest(currentUser.id, emailInput.value);
      emailInput.value = '';
      state = loadState();
      showFeedback('friendFeedback', `Đã gửi lời mời kết bạn tới ${target.name} (${target.email}).`);
      refreshApp({ persistToCloud: false });
    } catch (err) {
      showFeedback('friendFeedback', err.message || 'Không thể gửi lời mời kết bạn.', true);
    }
  });

  document.getElementById('friendsPanel').addEventListener('click', async e => {
    const currentUser = getCurrentUser(state);
    if (!currentUser) return;

    const acceptBtn = e.target.closest('[data-accept-friend]');
    if (acceptBtn) {
      try {
        await acceptFriendRequest(acceptBtn.getAttribute('data-accept-friend'));
        state = loadState();
        showFeedback('friendFeedback', 'Đã chấp nhận lời mời kết bạn!');
        refreshApp({ persistToCloud: false });
      } catch (err) {
        showFeedback('friendFeedback', err.message || 'Lỗi khi chấp nhận lời mời.', true);
      }
      return;
    }

    const rejectBtn = e.target.closest('[data-reject-friend]');
    if (rejectBtn) {
      try {
        await removeOrRejectFriendship(rejectBtn.getAttribute('data-reject-friend'));
        state = loadState();
        showFeedback('friendFeedback', 'Đã cập nhật lời mời kết bạn.');
        refreshApp({ persistToCloud: false });
      } catch (err) {
        showFeedback('friendFeedback', err.message || 'Lỗi khi xử lý lời mời.', true);
      }
      return;
    }

    const removeFriendBtn = e.target.closest('[data-remove-friend]');
    if (removeFriendBtn) {
      const friendshipId = removeFriendBtn.getAttribute('data-remove-friend');
      const friendName = removeFriendBtn.getAttribute('data-friend-name') || 'người này';
      if (!confirm(`Bạn có chắc muốn xóa ${friendName} khỏi danh sách bạn bè không?`)) {
        return;
      }
      try {
        await removeOrRejectFriendship(friendshipId);
        state = loadState();
        showFeedback('friendFeedback', `Đã xóa ${friendName} khỏi danh sách bạn bè.`);
        refreshApp({ persistToCloud: false });
      } catch (err) {
        showFeedback('friendFeedback', err.message || 'Lỗi khi xóa bạn bè.', true);
      }
      return;
    }

    const addFriendGroupBtn = e.target.closest('[data-add-friend-to-group]');
    if (addFriendGroupBtn) {
      const friendId = addFriendGroupBtn.getAttribute('data-add-friend-to-group');
      const group = state.groups.find(g => g.id === activeGroupId);
      if (!group || !isGroupOwner(group, currentUser.id)) {
        alert('Chỉ người tạo nhóm mới có quyền thêm thành viên vào nhóm.');
        return;
      }
      group.memberIds = group.memberIds || [];
      if (!group.memberIds.includes(friendId)) {
        group.memberIds.push(friendId);
        await saveState(state);
        showFeedback('friendFeedback', `Đã thêm ${getUserName(state, friendId)} vào nhóm "${group.name}".`);
        refreshApp({ persistToCloud: false });
      }
    }
  });

  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
  });

  document.getElementById('expenseDetailBody').addEventListener('click', e => {
    const toggleBtn = e.target.closest('[data-toggle-expense-paid]');
    if (!toggleBtn) return;
    const expId = toggleBtn.getAttribute('data-toggle-expense-paid');
    const uid = toggleBtn.getAttribute('data-paid-uid');
    toggleExpenseSharePaid(expId, uid);
  });

  document.getElementById('btnOpenCreateGroup').addEventListener('click', () => {
    const currentUser = getCurrentUser(state);
    document.getElementById('createGroupForm').reset();
    renderFriendQuickSelect(currentUser);
    openModal('createGroupModal');
  });

  document.getElementById('createGroupForm').addEventListener('submit', async e => {
    e.preventDefault();
    const currentUser = getCurrentUser(state);
    if (!currentUser) return;

    const name = document.getElementById('groupNameInput').value.trim();
    const desc = document.getElementById('groupDescInput').value.trim();
    const selectedFriendIds = Array.from(document.querySelectorAll('.quick-friend-check:checked'))
      .map(cb => cb.value);

    const extraInputs = document.getElementById('groupMembersInput').value
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    if (!name) return;

    const memberIds = [currentUser.id];
    selectedFriendIds.forEach(fid => {
      if (fid && !memberIds.includes(fid)) {
        memberIds.push(fid);
      }
    });

    extraInputs.forEach(item => {
      const userObj = findOrCreateMemberUser(state, item);
      if (userObj && !memberIds.includes(userObj.id)) {
        memberIds.push(userObj.id);
      }
    });

    const newGroup = {
      id: generateUuid(),
      name,
      description: desc,
      createdBy: currentUser.id,
      memberIds,
      expenses: [],
      settlements: []
    };

    state.groups.unshift(newGroup);
    activeGroupId = newGroup.id;
    activeTab = 'expenses';
    closeModal('createGroupModal');
    await saveState(state);
    refreshApp({ persistToCloud: false });
  });

  document.getElementById('groupList').addEventListener('click', e => {
    const deleteBtn = e.target.closest('[data-delete-group]');
    if (deleteBtn) {
      e.stopPropagation();
      openDeleteGroupModal(deleteBtn.getAttribute('data-delete-group'));
      return;
    }

    const item = e.target.closest('[data-select-group]');
    if (item) {
      activeGroupId = item.getAttribute('data-select-group');
      activeTab = 'expenses';
      refreshApp({ persistToCloud: false });
    }
  });

  document.getElementById('btnConfirmDeleteGroup').addEventListener('click', async () => {
    const currentUser = getCurrentUser(state);
    const target = state.groups.find(g => g.id === pendingDeleteGroupId);
    if (!target || !isGroupOwner(target, currentUser?.id)) {
      closeModal('deleteGroupModal');
      return;
    }

    const deletedId = pendingDeleteGroupId;
    state.groups = state.groups.filter(g => g.id !== deletedId);
    pendingDeleteGroupId = null;
    closeModal('deleteGroupModal');
    if (typeof deleteGroupFromCloud === 'function') {
      await deleteGroupFromCloud(deletedId);
    }
    refreshApp({ persistToCloud: false });
  });

  document.getElementById('activeGroupContainer').addEventListener('click', async e => {
    const currentUser = getCurrentUser(state);
    if (!currentUser) return;

    if (e.target.id === 'btnEmptyCreateGroup') {
      document.getElementById('createGroupForm').reset();
      renderFriendQuickSelect(currentUser);
      openModal('createGroupModal');
      return;
    }

    if (e.target.id === 'btnOpenAddExpense') {
      openAddExpenseModal();
      return;
    }

    if (e.target.id === 'btnOpenManageMembers' || e.target.id === 'btnTabManageMembers') {
      openManageMembersModal();
      return;
    }

    if (e.target.id === 'btnHeaderDeleteGroup' && activeGroupId) {
      openDeleteGroupModal(activeGroupId);
      return;
    }

    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      activeTab = tabBtn.getAttribute('data-tab');
      if (typeof syncStateFromCloud === 'function') {
        state = await syncStateFromCloud();
      }
      refreshApp({ persistToCloud: false });
      return;
    }

    const delExpBtn = e.target.closest('[data-delete-expense]');
    if (delExpBtn && activeGroupId) {
      e.stopPropagation();
      const expId = delExpBtn.getAttribute('data-delete-expense');
      const group = state.groups.find(g => g.id === activeGroupId);
      if (group) {
        group.expenses = (group.expenses || []).filter(item => item.id !== expId);
        if (openedExpenseDetailId === expId) {
          closeModal('expenseDetailModal');
        }
        if (typeof deleteExpenseFromCloud === 'function') {
          await deleteExpenseFromCloud(expId);
        }
        refreshApp({ persistToCloud: false });
      }
      return;
    }

    const togglePaidBtn = e.target.closest('[data-toggle-expense-paid]');
    if (togglePaidBtn) {
      const expId = togglePaidBtn.getAttribute('data-toggle-expense-paid');
      const uid = togglePaidBtn.getAttribute('data-paid-uid');
      toggleExpenseSharePaid(expId, uid);
      return;
    }

    const expCard = e.target.closest('[data-open-expense]');
    if (expCard) {
      openExpenseDetailModal(expCard.getAttribute('data-open-expense'));
      return;
    }

    const settleDebtorAllBtn = e.target.closest('[data-settle-debtor-all]');
    if (settleDebtorAllBtn && activeGroupId) {
      const group = state.groups.find(g => g.id === activeGroupId);
      if (!group || !isGroupOwner(group, currentUser.id)) {
        alert('Chỉ người tạo nhóm mới có quyền xác nhận trả nợ.');
        return;
      }
      const debtorUid = settleDebtorAllBtn.getAttribute('data-settle-debtor-all');
      (group.expenses || []).forEach(exp => {
        if (!exp || !exp.splits) return;
        if (Object.prototype.hasOwnProperty.call(exp.splits, debtorUid) && debtorUid !== exp.payerId) {
          exp.paidUserIds = Array.isArray(exp.paidUserIds) ? exp.paidUserIds : [];
          if (!exp.paidUserIds.includes(debtorUid)) {
            exp.paidUserIds.push(debtorUid);
          }
        }
      });
      refreshApp({ persistToCloud: false });
      await saveState(state);
      if (typeof syncStateFromCloud === 'function') {
        state = await syncStateFromCloud();
        refreshApp({ persistToCloud: false });
      }
      return;
    }

    if (e.target.id === 'btnSettleAllDebts' && activeGroupId) {
      const group = state.groups.find(g => g.id === activeGroupId);
      if (!group || !isGroupOwner(group, currentUser.id)) {
        alert('Chỉ người tạo nhóm mới có quyền xác nhận trả nợ.');
        return;
      }
      (group.expenses || []).forEach(exp => {
        if (!exp || !exp.splits) return;
        exp.paidUserIds = Array.isArray(exp.paidUserIds) ? exp.paidUserIds : [];
        Object.keys(exp.splits).forEach(uid => {
          if (uid !== exp.payerId && !exp.paidUserIds.includes(uid)) {
            exp.paidUserIds.push(uid);
          }
        });
      });
      refreshApp({ persistToCloud: false });
      await saveState(state);
      if (typeof syncStateFromCloud === 'function') {
        state = await syncStateFromCloud();
        refreshApp({ persistToCloud: false });
      }
      return;
    }

    const settleBtn = e.target.closest('[data-settle-from]');
    if (settleBtn && activeGroupId) {
      const group = state.groups.find(g => g.id === activeGroupId);
      if (!group || !isGroupOwner(group, currentUser.id)) {
        alert('Chỉ người tạo nhóm mới có quyền xác nhận trả nợ.');
        return;
      }
      const fromUid = settleBtn.getAttribute('data-settle-from');
      const toUid = settleBtn.getAttribute('data-settle-to');
      (group.expenses || []).forEach(exp => {
        if (!exp || !exp.splits) return;
        if (exp.payerId === toUid && Object.prototype.hasOwnProperty.call(exp.splits, fromUid) && fromUid !== exp.payerId) {
          exp.paidUserIds = Array.isArray(exp.paidUserIds) ? exp.paidUserIds : [];
          if (!exp.paidUserIds.includes(fromUid)) {
            exp.paidUserIds.push(fromUid);
          }
        }
      });
      refreshApp({ persistToCloud: false });
      await saveState(state);
      if (typeof syncStateFromCloud === 'function') {
        state = await syncStateFromCloud();
        refreshApp({ persistToCloud: false });
      }
    }
  });

  document.getElementById('addMemberForm').addEventListener('submit', async e => {
    e.preventDefault();
    const currentUser = getCurrentUser(state);
    const group = state.groups.find(g => g.id === activeGroupId);
    if (!group || !isGroupOwner(group, currentUser?.id)) return;

    const rawInput = document.getElementById('memberNameInput').value.trim();
    if (!rawInput) return;

    const userObj = findOrCreateMemberUser(state, rawInput);
    if (userObj && !group.memberIds.includes(userObj.id)) {
      group.memberIds.push(userObj.id);
    }

    document.getElementById('memberNameInput').value = '';
    await saveState(state);
    if (typeof renderManageMembersModalList === 'function') {
      renderManageMembersModalList(state, group);
    }
    refreshApp({ persistToCloud: false });
  });

  document.getElementById('manageMembersList').addEventListener('click', async e => {
    const currentUser = getCurrentUser(state);
    const group = state.groups.find(g => g.id === activeGroupId);
    if (!group || !isGroupOwner(group, currentUser?.id)) return;

    const saveBtn = e.target.closest('[data-save-member-name]');
    if (saveBtn) {
      const uid = saveBtn.getAttribute('data-save-member-name');
      const inputEl = document.querySelector(`[data-rename-uid="${uid}"]`);
      const newName = inputEl ? inputEl.value.trim() : '';
      if (!newName) {
        alert('Tên thành viên không được để trống.');
        return;
      }
      const userObj = state.users.find(u => u.id === uid);
      if (userObj) {
        userObj.name = newName;
        await saveState(state);
        if (typeof renderManageMembersModalList === 'function') {
          renderManageMembersModalList(state, group);
        }
        refreshApp({ persistToCloud: false });
      }
      return;
    }

    const removeBtn = e.target.closest('[data-remove-member]');
    if (removeBtn) {
      const uid = removeBtn.getAttribute('data-remove-member');
      if (uid === group.createdBy) {
        alert('Không thể xóa người tạo nhóm.');
        return;
      }
      if (typeof isMemberInvolvedInGroup === 'function' && isMemberInvolvedInGroup(group, uid)) {
        alert('Thành viên này đã có khoản chi hoặc giao dịch trả nợ trong nhóm nên không thể xóa.');
        return;
      }
      group.memberIds = group.memberIds.filter(id => id !== uid);
      await saveState(state);
      if (typeof renderManageMembersModalList === 'function') {
        renderManageMembersModalList(state, group);
      }
      refreshApp({ persistToCloud: false });
    }
  });

  document.getElementById('quickTags').addEventListener('click', e => {
    const tagBtn = e.target.closest('[data-tag]');
    if (!tagBtn) return;
    const titleInp = document.getElementById('expenseTitleInput');
    if (!titleInp.value.trim()) {
      titleInp.value = tagBtn.getAttribute('data-tag');
    }
  });

  document.getElementById('addExpenseForm').addEventListener('change', () => {
    const group = state.groups.find(g => g.id === activeGroupId);
    if (group) updateSplitPreview(group);
  });

  document.querySelectorAll('input[name="splitMode"]').forEach(radio => {
    radio.addEventListener('change', () => {
      const group = state.groups.find(g => g.id === activeGroupId);
      if (group) renderExpenseParticipants(group);
    });
  });

  document.getElementById('expenseAmountInput').addEventListener('input', () => {
    const group = state.groups.find(g => g.id === activeGroupId);
    if (group) updateSplitPreview(group);
  });

  document.getElementById('addExpenseForm').addEventListener('submit', async e => {
    e.preventDefault();
    const currentUser = getCurrentUser(state);
    const group = state.groups.find(g => g.id === activeGroupId);
    if (!group || !currentUser) return;

    const title = document.getElementById('expenseTitleInput').value.trim();
    const amount = Math.round(Number(document.getElementById('expenseAmountInput').value) || 0);
    const payerId = document.getElementById('expensePayerSelect').value;
    const mode = getSelectedSplitMode();

    const checkedUids = Array.from(document.querySelectorAll('.participant-check:checked'))
      .map(cb => cb.getAttribute('data-uid'));

    if (!title || amount <= 0 || checkedUids.length === 0) {
      alert('Vui lòng nhập tên khoản chi, số tiền lớn hơn 0 và chọn ít nhất 1 thành viên.');
      return;
    }

    let splits = {};
    if (mode === 'equal') {
      splits = typeof computeEqualSplits === 'function' ? computeEqualSplits(amount, checkedUids) : {};
    } else {
      let sum = 0;
      checkedUids.forEach(uid => {
        const inp = document.querySelector(`.exact-input[data-exact-uid="${uid}"]`);
        const val = Math.round(Number(inp?.value) || 0);
        splits[uid] = val;
        sum += val;
      });
      if (sum !== amount) {
        alert(`Tổng tiền chia lẻ (${formatVND(sum)}) phải bằng tổng khoản chi (${formatVND(amount)}).`);
        return;
      }
    }

    const newExpense = {
      id: generateUuid(),
      title,
      amount,
      payerId,
      createdBy: currentUser.id,
      splitType: mode,
      splits,
      paidUserIds: [],
      createdAt: new Date().toISOString().slice(0, 10)
    };

    group.expenses = group.expenses || [];
    group.expenses.push(newExpense);

    closeModal('addExpenseModal');
    refreshApp({ persistToCloud: false });
    try {
      await saveState(state);
      if (typeof syncStateFromCloud === 'function') {
        const cloudState = await syncStateFromCloud();
        const hasSavedExpense = (cloudState.groups || [])
          .find(g => g.id === group.id)?.expenses
          ?.some(item => item.id === newExpense.id);
        if (hasSavedExpense) {
          state = cloudState;
          refreshApp({ persistToCloud: false });
        }
      }
    } catch (err) {
      console.error(err);
      alert(err.message || 'Có lỗi khi lưu khoản chi lên máy chủ.');
    }
  });
}

async function initApp() {
  bindEvents();
  if (typeof syncStateFromCloud === 'function') {
    state = await syncStateFromCloud();
  }
  refreshApp({ persistToCloud: false });

  if (typeof subscribeRealtimeChanges === 'function') {
    subscribeRealtimeChanges(async () => {
      state = await syncStateFromCloud();
      refreshApp({ persistToCloud: false });
    });
  }
}

initApp();
