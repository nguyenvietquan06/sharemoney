let state = loadState();
let activeGroupId = null;
let activeTab = 'expenses';
let pendingDeleteGroupId = null;
let openedExpenseDetailId = null;

function showAuthAlert(msg) {
  const box = document.getElementById('authAlert');
  if (!msg) {
    box.style.display = 'none';
    box.textContent = '';
    return;
  }
  box.style.display = 'block';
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

function refreshApp() {
  saveState(state);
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

  renderHeaderSummary(state, userGroups, currentUser);
  renderGroupList(state, userGroups, activeGroupId, currentUser);
  renderActiveGroup(state, userGroups, activeGroupId, activeTab, currentUser);

  if (openedExpenseDetailId) {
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
  renderExpenseDetailModalContent(state, group, expense, isGroupOwner(group, currentUser.id));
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

  refreshApp();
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

  const balances = calculateGroupBalances(group);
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
  renderManageMembersModalList(state, group);
  openModal('manageMembersModal');
}

function openAddExpenseModal() {
  const currentUser = getCurrentUser(state);
  const group = state.groups.find(g => g.id === activeGroupId);
  if (!group || !currentUser) return;

  document.getElementById('addExpenseForm').reset();
  const payerSelect = document.getElementById('expensePayerSelect');
  payerSelect.innerHTML = group.memberIds.map(uid =>
    `<option value="${uid}" ${uid === currentUser.id ? 'selected' : ''}>${escapeHtml(getUserName(state, uid))}</option>`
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
        <span>${escapeHtml(getUserName(state, uid))}</span>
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
    const splits = computeEqualSplits(totalAmount, checkedUids);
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

  document.getElementById('registerForm').addEventListener('submit', e => {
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
    refreshApp();
  });

  document.getElementById('loginForm').addEventListener('submit', e => {
    e.preventDefault();
    const identifier = document.getElementById('loginEmailInput').value;
    const password = document.getElementById('loginPasswordInput').value;

    const res = loginAccount(state, { identifier, password });
    if (!res.ok) {
      showAuthAlert(res.message);
      return;
    }

    document.getElementById('loginForm').reset();
    showAuthAlert('');
    refreshApp();
  });

  document.getElementById('btnLogout').addEventListener('click', () => {
    logoutAccount();
    activeGroupId = null;
    activeTab = 'expenses';
    openedExpenseDetailId = null;
    switchAuthTab('login');
    refreshApp();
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
    document.getElementById('createGroupForm').reset();
    openModal('createGroupModal');
  });

  document.getElementById('createGroupForm').addEventListener('submit', e => {
    e.preventDefault();
    const currentUser = getCurrentUser(state);
    if (!currentUser) return;

    const name = document.getElementById('groupNameInput').value.trim();
    const desc = document.getElementById('groupDescInput').value.trim();
    const extraInputs = document.getElementById('groupMembersInput').value
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    if (!name) return;

    const memberIds = [currentUser.id];
    extraInputs.forEach(item => {
      const userObj = findOrCreateMemberUser(state, item);
      if (userObj && !memberIds.includes(userObj.id)) {
        memberIds.push(userObj.id);
      }
    });

    const newGroup = {
      id: 'g_' + Date.now(),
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
    refreshApp();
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
      refreshApp();
    }
  });

  document.getElementById('btnConfirmDeleteGroup').addEventListener('click', () => {
    const currentUser = getCurrentUser(state);
    const target = state.groups.find(g => g.id === pendingDeleteGroupId);
    if (!target || !isGroupOwner(target, currentUser?.id)) {
      closeModal('deleteGroupModal');
      return;
    }

    state.groups = state.groups.filter(g => g.id !== pendingDeleteGroupId);
    pendingDeleteGroupId = null;
    closeModal('deleteGroupModal');
    refreshApp();
  });

  document.getElementById('activeGroupContainer').addEventListener('click', e => {
    const currentUser = getCurrentUser(state);
    if (!currentUser) return;

    if (e.target.id === 'btnEmptyCreateGroup') {
      document.getElementById('createGroupForm').reset();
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
      refreshApp();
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
        refreshApp();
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

    const settleBtn = e.target.closest('[data-settle-from]');
    if (settleBtn && activeGroupId) {
      const group = state.groups.find(g => g.id === activeGroupId);
      if (!group || !isGroupOwner(group, currentUser.id)) {
        alert('Chỉ người tạo nhóm mới có quyền xác nhận trả nợ.');
        return;
      }
      group.settlements = group.settlements || [];
      group.settlements.push({
        id: 's_' + Date.now(),
        fromUserId: settleBtn.getAttribute('data-settle-from'),
        toUserId: settleBtn.getAttribute('data-settle-to'),
        amount: Number(settleBtn.getAttribute('data-settle-amount')) || 0,
        settledAt: new Date().toISOString().slice(0, 10)
      });
      refreshApp();
    }
  });

  document.getElementById('addMemberForm').addEventListener('submit', e => {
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
    saveState(state);
    renderManageMembersModalList(state, group);
    refreshApp();
  });

  document.getElementById('manageMembersList').addEventListener('click', e => {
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
        saveState(state);
        renderManageMembersModalList(state, group);
        refreshApp();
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
      if (isMemberInvolvedInGroup(group, uid)) {
        alert('Thành viên này đã có khoản chi hoặc giao dịch trả nợ trong nhóm nên không thể xóa.');
        return;
      }
      group.memberIds = group.memberIds.filter(id => id !== uid);
      saveState(state);
      renderManageMembersModalList(state, group);
      refreshApp();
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

  document.getElementById('addExpenseForm').addEventListener('submit', e => {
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
      splits = computeEqualSplits(amount, checkedUids);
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

    group.expenses = group.expenses || [];
    group.expenses.push({
      id: 'e_' + Date.now(),
      title,
      amount,
      payerId,
      createdBy: currentUser.id,
      splitType: mode,
      splits,
      paidUserIds: [],
      createdAt: new Date().toISOString().slice(0, 10)
    });

    closeModal('addExpenseModal');
    refreshApp();
  });
}

bindEvents();
refreshApp();