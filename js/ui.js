function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getUserName(state, userId) {
  const found = (state?.users || []).find(u => u.id === userId);
  return found ? found.name : 'Thành viên';
}

function renderHeaderSummary(state, userGroups, currentUser) {
  const el = document.getElementById('headerSummary');
  if (!el || !currentUser) return;
  el.innerHTML = `
    <div><strong>Xin chào, ${escapeHtml(currentUser.name)}</strong> (${escapeHtml(currentUser.email || '')})</div>
    <div class="row-sub">Đang tham gia ${userGroups.length} nhóm</div>
  `;
}

function renderGroupList(state, userGroups, activeGroupId, currentUser) {
  const el = document.getElementById('groupList');
  if (!el) return;

  if (!userGroups.length) {
    el.innerHTML = '<div class="row-sub">Bạn chưa có nhóm nào. Hãy tạo nhóm mới!</div>';
    return;
  }

  el.innerHTML = userGroups.map(g => {
    const isActive = g.id === activeGroupId;
    const owner = isGroupOwner(g, currentUser?.id);
    return `
      <div class="group-item ${isActive ? 'active' : ''}" data-select-group="${g.id}">
        <div>
          <div><strong>${escapeHtml(g.name)}</strong></div>
          <div class="row-sub">${(g.memberIds || []).length} thành viên · ${(g.expenses || []).length} khoản chi</div>
        </div>
        ${owner ? `<button type="button" class="btn-sm btn-danger" data-delete-group="${g.id}">Xóa</button>` : ''}
      </div>
    `;
  }).join('');
}

function renderActiveGroup(state, userGroups, activeGroupId, activeTab, currentUser) {
  const container = document.getElementById('activeGroupContainer');
  if (!container) return;

  const group = userGroups.find(g => g.id === activeGroupId);
  if (!group) {
    container.innerHTML = `
      <div style="text-align:center;padding:24px;">
        <p class="row-sub">Chưa có nhóm nào được chọn.</p>
        <button type="button" id="btnEmptyCreateGroup" class="btn-primary">+ Tạo nhóm đầu tiên</button>
      </div>
    `;
    return;
  }

  const owner = isGroupOwner(group, currentUser?.id);
  const totalSpent = (group.expenses || []).reduce((acc, item) => acc + (Number(item.amount) || 0), 0);

  let tabContentHtml = '';
  if (activeTab === 'balances') {
    const hasExpenses = (group.expenses || []).length > 0;
    const balances = calculateGroupBalances(group);
    const settlements = computeSuggestedSettlements(balances);

    const balanceRows = (group.memberIds || []).map(uid => {
      const val = Math.round(balances[uid] || 0);
      let statusText = 'Chưa có khoản chi';
      let color = 'var(--text-muted)';
      if (val > 0) {
        statusText = `Được nhận lại ${formatVND(val)} (Chưa xác nhận)`;
        color = 'var(--primary)';
      } else if (val < 0) {
        statusText = `Cần trả ${formatVND(Math.abs(val))} (Chưa xác nhận)`;
        color = 'var(--danger)';
      } else if (hasExpenses) {
        statusText = 'Đã được người lập xác nhận';
        color = 'var(--text-muted)';
      }
      return `
        <div class="balance-row">
          <div><strong>${escapeHtml(getUserName(state, uid))}</strong></div>
          <div style="color:${color};font-weight:600;">${statusText}</div>
        </div>
      `;
    }).join('');

    const suggestionHtml = !hasExpenses
      ? '<div class="row-sub">Nhóm chưa có khoản chi nào để tính công nợ.</div>'
      : (settlements.length
        ? settlements.map(s => `
            <div class="settlement-row">
              <div>
                <strong>${escapeHtml(getUserName(state, s.fromUserId))}</strong>
                trả cho <strong>${escapeHtml(getUserName(state, s.toUserId))}</strong>:
                <strong>${formatVND(s.amount)}</strong>
                <div class="row-sub">Trạng thái: Chờ người lập nhóm xác nhận</div>
              </div>
              ${owner
                ? `<button type="button" class="btn-sm btn-primary" data-settle-from="${s.fromUserId}" data-settle-to="${s.toUserId}" data-settle-amount="${s.amount}">Xác nhận đã trả</button>`
                : '<span class="row-sub">Chờ người lập nhóm xác nhận</span>'
              }
            </div>
          `).join('')
        : '<div class="row-sub">Tất cả các khoản chi đã được người lập nhóm xác nhận hoàn tất.</div>');

    tabContentHtml = `
      <h4>Tổng kết công nợ</h4>
      ${balanceRows}
      <h4 style="margin-top:16px;">Gợi ý thanh toán gọn nhất</h4>
      ${suggestionHtml}
    `;
  } else {
    const expenses = [...(group.expenses || [])].reverse();
    tabContentHtml = expenses.length
      ? expenses.map(exp => {
          const splits = exp.splits || {};
          const paidSet = new Set(exp.paidUserIds || []);
          const shareChips = Object.entries(splits).map(([uid, amt]) => {
            const isPayer = uid === exp.payerId;
            const isPaid = isPayer || paidSet.has(uid);
            const memberLabel = escapeHtml(getUserName(state, uid));
            const amountLabel = formatVND(amt);
            if (isPayer) {
              return `<span class="row-sub" style="display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border:1px solid var(--border,#e5e7eb);border-radius:8px;background:#f8fafc;">
                <strong>${memberLabel}</strong>: ${amountLabel} · <em>Chi trước</em>
              </span>`;
            }
            return `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border:1px solid ${isPaid ? '#86efac' : '#fecaca'};border-radius:8px;background:${isPaid ? '#f0fdf4' : '#fef2f2'};">
              <span><strong>${memberLabel}</strong>: ${amountLabel}</span>
              <span style="font-size:12px;font-weight:600;color:${isPaid ? '#15803d' : '#b91c1c'};">${isPaid ? 'Đã trả' : 'Chưa trả'}</span>
              ${owner
                ? `<button type="button" class="btn-sm ${isPaid ? 'btn-secondary' : 'btn-primary'}" data-toggle-expense-paid="${exp.id}" data-paid-uid="${uid}" style="padding:2px 8px;font-size:12px;">${isPaid ? 'Bỏ duyệt' : 'Duyệt đã trả'}</button>`
                : ''
              }
            </span>`;
          }).join('');

          return `
            <div class="expense-card" data-open-expense="${exp.id}" style="cursor:pointer;flex-direction:column;align-items:stretch;gap:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
  <strong>${escapeHtml(exp.title)}</strong>
  ${exp._unsyncedCloud ? '<span style="font-size:11px;padding:2px 6px;border-radius:6px;background:#fef3c7;color:#92400e;font-weight:600;">Chưa lưu được lên Cloud</span>' : ''}
</div>
                  <div class="row-sub">
                    ${escapeHtml(getUserName(state, exp.payerId))} chi trước · ${escapeHtml(exp.createdAt || '')}
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:10px;">
                  <strong>${formatVND(exp.amount)}</strong>
                  ${owner
                    ? `<button type="button" class="btn-sm btn-danger" data-delete-expense="${exp.id}">Xóa</button>`
                    : ''
                  }
                </div>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;" onclick="event.stopPropagation();">
                ${shareChips}
              </div>
            </div>
          `;
        }).join('')
      : '<div class="row-sub">Nhóm chưa có khoản chi nào. Bấm "+ Thêm khoản chi" để bắt đầu.</div>';
  }

  container.innerHTML = `
    <div class="group-header-bar">
      <div>
        <h3 style="margin:0;">${escapeHtml(group.name)}</h3>
        <div class="row-sub">${escapeHtml(group.description || '')}</div>
        <div class="row-sub">Tổng chi: <strong>${formatVND(totalSpent)}</strong> · ${(group.memberIds || []).length} thành viên</div>
      </div>
      <div class="header-actions">
        <button type="button" id="btnOpenAddExpense" class="btn-primary">+ Thêm khoản chi</button>
        ${owner ? '<button type="button" id="btnOpenManageMembers" class="btn-secondary">Thành viên</button>' : ''}
        ${owner ? '<button type="button" id="btnHeaderDeleteGroup" class="btn-danger">Xóa nhóm</button>' : ''}
      </div>
    </div>

    <div class="tab-bar">
      <button type="button" class="tab-btn ${activeTab === 'expenses' ? 'active' : ''}" data-tab="expenses">Khoản chi</button>
      <button type="button" class="tab-btn ${activeTab === 'balances' ? 'active' : ''}" data-tab="balances">Công nợ</button>
    </div>

    <div>${tabContentHtml}</div>
  `;
}

function renderManageMembersModalList(state, group) {
  const box = document.getElementById('manageMembersList');
  if (!box || !group) return;

  box.innerHTML = (group.memberIds || []).map(uid => {
    const isCreator = uid === group.createdBy;
    return `
      <div class="friend-item">
        <div style="display:flex;gap:6px;align-items:center;flex:1;">
          <input type="text" data-rename-uid="${uid}" value="${escapeHtml(getUserName(state, uid))}" style="max-width:210px;" />
          <button type="button" class="btn-sm btn-secondary" data-save-member-name="${uid}">Lưu tên</button>
          ${isCreator ? '<span class="row-sub">(Trưởng nhóm)</span>' : ''}
        </div>
        ${!isCreator ? `<button type="button" class="btn-sm btn-danger" data-remove-member="${uid}">Xóa</button>` : ''}
      </div>
    `;
  }).join('');
}

function renderExpenseDetailModalContent(state, group, expense, canTogglePaid) {
  const body = document.getElementById('expenseDetailBody');
  if (!body || !expense) return;

  const splits = expense.splits || {};
  const paidSet = new Set(expense.paidUserIds || []);

  const rows = Object.entries(splits).map(([uid, amt]) => {
    const isPayer = uid === expense.payerId;
    const isPaid = isPayer || paidSet.has(uid);
    return `
      <div class="friend-item">
        <div>
          <strong>${escapeHtml(getUserName(state, uid))}</strong>: ${formatVND(amt)}
          <div class="row-sub">${isPayer ? 'Người chi trước' : (isPaid ? 'Đã được người lập xác nhận đã trả' : 'Chưa trả (Chờ người lập xác nhận)')}</div>
        </div>
        ${!isPayer && canTogglePaid
          ? `<button type="button" class="btn-sm ${isPaid ? 'btn-secondary' : 'btn-primary'}" data-toggle-expense-paid="${expense.id}" data-paid-uid="${uid}">${isPaid ? 'Bỏ đánh dấu đã trả' : 'Đánh dấu đã trả'}</button>`
          : ''
        }
      </div>
    `;
  }).join('');

  body.innerHTML = `
    <p><strong>${escapeHtml(expense.title)}</strong> · Tổng: <strong>${formatVND(expense.amount)}</strong></p>
    <p class="row-sub">Người thanh toán trước: ${escapeHtml(getUserName(state, expense.payerId))}</p>
    <div>${rows}</div>
  `;
}
