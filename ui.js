function renderHeaderSummary(state, userGroups, currentUser) {
  document.getElementById('currentUserPill').textContent = `${currentUser.name} (${currentUser.email})`;

  const summary = calculateUserSummary(state, userGroups, currentUser.id);
  document.getElementById('sumReceive').textContent = formatVND(summary.receive);
  document.getElementById('sumPay').textContent = formatVND(summary.pay);

  const netEl = document.getElementById('sumNet');
  const hintEl = document.getElementById('sumNetHint');

  if (summary.net > 0) {
    netEl.textContent = '+' + formatVND(summary.net);
    netEl.style.color = 'var(--primary)';
    hintEl.textContent = 'Bạn đang được nhận nhiều hơn nợ';
  } else if (summary.net < 0) {
    netEl.textContent = '-' + formatVND(Math.abs(summary.net));
    netEl.style.color = 'var(--danger)';
    hintEl.textContent = 'Bạn đang nợ nhiều hơn được nhận';
  } else {
    netEl.textContent = '0đ';
    netEl.style.color = 'var(--text)';
    hintEl.textContent = 'Tất cả đã cân bằng';
  }
}

function renderGroupList(state, userGroups, activeGroupId, currentUser) {
  const listEl = document.getElementById('groupList');
  if (!userGroups.length) {
    listEl.innerHTML = '<div class="empty-state">Bạn chưa tham gia nhóm nào. Hãy bấm "+ Tạo nhóm".</div>';
    return;
  }

  listEl.innerHTML = userGroups.map(group => {
    const isActive = group.id === activeGroupId;
    const owner = isGroupOwner(group, currentUser.id);
    const payTargets = getGroupPayTargetsForUser(state, group, currentUser.id);
    const receiveSources = getGroupReceiveSourcesForUser(state, group, currentUser.id);

    let statusHtml = '<span class="status-settled">Đã sòng phẳng — không cần trả ai</span>';
    if (payTargets.length > 0) {
      const textParts = payTargets.map(p => `trả cho ${escapeHtml(p.toUserName)} ${formatVND(p.amount)}`);
      statusHtml = `<span class="status-negative">Cần ${textParts.join(', ')}</span>`;
    } else if (receiveSources.length > 0) {
      const rParts = receiveSources.map(r => `nhận từ ${escapeHtml(r.fromUserName)} ${formatVND(r.amount)}`);
      statusHtml = `<span class="status-positive">Được ${rParts.join(', ')}</span>`;
    }

    return `
      <div class="group-item ${isActive ? 'active' : ''}" data-select-group="${group.id}">
        <div class="group-item-main">
          <div class="group-item-name">${escapeHtml(group.name)}</div>
          <div class="group-item-status">${statusHtml}</div>
        </div>
        ${owner
          ? `<button type="button" class="btn-icon-trash" title="Xóa nhóm" data-delete-group="${group.id}">Xóa</button>`
          : `<span class="role-badge role-member">Thành viên</span>`
        }
      </div>
    `;
  }).join('');
}

function renderActiveGroup(state, userGroups, activeGroupId, activeTab, currentUser) {
  const container = document.getElementById('activeGroupContainer');
  const group = userGroups.find(g => g.id === activeGroupId);

  if (!group) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Chưa có nhóm nào được chọn</h3>
        <p>Hãy tạo một nhóm mới để bắt đầu ghi chép chi tiêu và chia tiền cùng bạn bè.</p>
        <button type="button" class="btn btn-primary" id="btnEmptyCreateGroup">+ Tạo nhóm mới</button>
      </div>
    `;
    return;
  }

  const totalSpent = (group.expenses || []).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const owner = isGroupOwner(group, currentUser.id);
  const creatorName = getUserName(state, group.createdBy);

  container.innerHTML = `
    <div class="group-header-top">
      <div>
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <h1 class="group-title">${escapeHtml(group.name)}</h1>
          <span class="role-badge ${owner ? 'role-owner' : 'role-member'}">
            ${owner ? 'Trưởng nhóm (Bạn tạo)' : 'Thành viên được mời'}
          </span>
        </div>
        <p class="group-desc">${escapeHtml(group.description || 'Chưa có mô tả cho nhóm này.')}</p>
        <div class="group-meta">
          Người tạo: <strong>${escapeHtml(creatorName)}</strong> &bull;
          ${group.memberIds.length} thành viên &bull;
          Tổng chi tiêu: <strong>${formatVND(totalSpent)}</strong>
        </div>
      </div>
      <div class="group-actions">
        <button type="button" class="btn btn-primary" id="btnOpenAddExpense">+ Thêm chi tiêu</button>
        ${owner ? `
          <button type="button" class="btn btn-outline" id="btnOpenManageMembers">Sửa thành viên</button>
          <button type="button" class="btn btn-danger btn-sm" id="btnHeaderDeleteGroup">Xóa nhóm</button>
        ` : ''}
      </div>
    </div>

    <div class="tabs-bar">
      <button type="button" class="tab-btn ${activeTab === 'expenses' ? 'active' : ''}" data-tab="expenses">
        Khoản chi (${(group.expenses || []).length})
      </button>
      <button type="button" class="tab-btn ${activeTab === 'balances' ? 'active' : ''}" data-tab="balances">
        Tổng kết &amp; Trả nợ
      </button>
      <button type="button" class="tab-btn ${activeTab === 'members' ? 'active' : ''}" data-tab="members">
        Thành viên (${group.memberIds.length})
      </button>
    </div>

    <div id="groupTabContent"></div>
  `;

  const tabContainer = document.getElementById('groupTabContent');
  if (activeTab === 'balances') {
    renderBalancesTab(tabContainer, state, group, currentUser, owner);
  } else if (activeTab === 'members') {
    renderMembersTab(tabContainer, state, group, owner);
  } else {
    renderExpensesTab(tabContainer, state, group, owner, currentUser);
  }
}

function renderExpensesTab(container, state, group, owner, currentUser) {
  const expenses = group.expenses || [];
  if (!expenses.length) {
    container.innerHTML = '<div class="empty-state">Chưa có khoản chi nào. Hãy bấm "+ Thêm chi tiêu".</div>';
    return;
  }

  container.innerHTML = `<div class="list-stack">` + expenses.slice().reverse().map(exp => {
    const payerName = getUserName(state, exp.payerId);
    const splitEntries = Object.entries(exp.splits || {});
    const debtors = splitEntries.filter(([uid, amt]) => uid !== exp.payerId && Math.round(Number(amt) || 0) > 0);
    const unpaidCount = debtors.filter(([uid]) => !isExpenseSharePaid(exp, uid)).length;
    const canDeleteExp = owner || exp.createdBy === currentUser.id;

    const statusBadge = debtors.length === 0
      ? '<span class="status-settled">Không có phần nợ</span>'
      : (unpaidCount === 0
          ? '<span class="status-positive">Tất cả đã trả</span>'
          : `<span class="status-negative">Còn ${unpaidCount}/${debtors.length} người chưa trả</span>`);

    return `
      <div class="row-card row-card-clickable" data-open-expense="${exp.id}">
        <div>
          <div class="row-title">${escapeHtml(exp.title)}</div>
          <div class="row-sub">
            <strong>${escapeHtml(payerName)}</strong> đã trả &bull; Chia cho ${splitEntries.length} người &bull; ${statusBadge} &bull; <em>Bấm để xem chi tiết</em>
          </div>
        </div>
        <div class="row-right">
          <span class="amount-bold">${formatVND(exp.amount)}</span>
          ${canDeleteExp ? `<button type="button" class="btn-icon-trash" title="Xóa khoản chi" data-delete-expense="${exp.id}">Xóa</button>` : ''}
        </div>
      </div>
    `;
  }).join('') + `</div>`;
}

function renderExpenseDetailModalContent(state, group, expense, canDecidePaid) {
  const bodyEl = document.getElementById('expenseDetailBody');
  if (!bodyEl || !group || !expense) return;

  const payerName = getUserName(state, expense.payerId);
  const splitEntries = Object.entries(expense.splits || {});

  const breakdownRows = splitEntries.map(([uid, shareAmt]) => {
    const memberName = getUserName(state, uid);
    const roundedShare = Math.round(Number(shareAmt) || 0);
    const isPayer = uid === expense.payerId;
    const paid = isExpenseSharePaid(expense, uid);

    let subHtml = '';
    let actionHtml = '';

    if (isPayer) {
      subHtml = `<span class="status-settled">${escapeHtml(payerName)} là người ứng trả khoản này</span>`;
    } else if (paid) {
      subHtml = `<span class="status-positive">Đã trả cho ${escapeHtml(payerName)} <strong>${formatVND(roundedShare)}</strong></span><span class="paid-badge">Đã trả</span>`;
      if (canDecidePaid) {
        actionHtml = `
          <button
            type="button"
            class="btn btn-outline btn-sm"
            data-toggle-expense-paid="${expense.id}"
            data-paid-uid="${uid}"
          >
            Bỏ đánh dấu đã trả
          </button>
        `;
      } else {
        actionHtml = `<span class="row-sub">Chỉ trưởng nhóm mới được đổi</span>`;
      }
    } else {
      subHtml = `<span class="status-negative">Chưa trả cho ${escapeHtml(payerName)}: <strong>${formatVND(roundedShare)}</strong></span>`;
      if (canDecidePaid) {
        actionHtml = `
          <button
            type="button"
            class="btn btn-primary btn-sm"
            data-toggle-expense-paid="${expense.id}"
            data-paid-uid="${uid}"
          >
            Đánh dấu ${escapeHtml(memberName)} đã trả
          </button>
        `;
      } else {
        actionHtml = `<span class="row-sub">Chỉ xem trạng thái</span>`;
      }
    }

    return `
      <div class="row-card ${!isPayer && paid ? 'row-card-paid' : ''}">
        <div>
          <div class="row-title">${escapeHtml(memberName)}</div>
          <div class="row-sub">${subHtml}</div>
        </div>
        <div class="row-right">
          <span class="amount-bold">${formatVND(roundedShare)}</span>
          ${actionHtml}
        </div>
      </div>
    `;
  }).join('');

  bodyEl.innerHTML = `
    <div class="detail-banner">
      <div class="row-title">${escapeHtml(expense.title)}</div>
      <div class="detail-amount">${formatVND(expense.amount)}</div>
      <div class="row-sub">
        Người trả tiền: <strong>${escapeHtml(payerName)}</strong> &bull;
        Hình thức chia: <strong>${expense.splitType === 'exact' ? 'Chia số tiền cụ thể' : 'Chia đều'}</strong> &bull;
        Ngày tạo: <strong>${escapeHtml(expense.createdAt || '')}</strong>
      </div>
    </div>

    <div class="detail-section-title">
      ${canDecidePaid
        ? 'Trạng thái thanh toán từng người (Trưởng nhóm chọn đã trả / chưa trả)'
        : 'Trạng thái thanh toán từng người (Chỉ người tạo nhóm mới có quyền đánh dấu đã trả)'}
    </div>
    <div class="list-stack">${breakdownRows || '<div class="empty-state">Không có dữ liệu phân chia.</div>'}</div>
  `;
}

function renderBalancesTab(container, state, group, currentUser, owner) {
  const balances = calculateGroupBalances(group);
  const suggestions = suggestSettlements(balances);
  const expenseDebts = getExpenseDebtItems(state, group);

  const memberRows = group.memberIds.map(uid => {
    const name = getUserName(state, uid);
    const payList = getGroupPayTargetsForUser(state, group, uid);
    const receiveList = getGroupReceiveSourcesForUser(state, group, uid);

    let summaryText = '<span class="status-settled">Đã sòng phẳng — không cần trả cho ai</span>';
    if (payList.length > 0) {
      const itemsHtml = payList.map(p =>
        `trả cho <strong>${escapeHtml(p.toUserName)}</strong> <strong>${formatVND(p.amount)}</strong>`
      ).join('; ');
      summaryText = `<span class="status-negative">Cần ${itemsHtml}</span>`;
    } else if (receiveList.length > 0) {
      const rHtml = receiveList.map(r =>
        `nhận từ <strong>${escapeHtml(r.fromUserName)}</strong> <strong>${formatVND(r.amount)}</strong>`
      ).join('; ');
      summaryText = `<span class="status-positive">Được ${rHtml}</span>`;
    }

    const totalPayOfMember = payList.reduce((acc, x) => acc + x.amount, 0);
    const totalRecOfMember = receiveList.reduce((acc, x) => acc + x.amount, 0);

    return `
      <div class="row-card">
        <div>
          <div class="row-title">${escapeHtml(name)} ${uid === currentUser.id ? '(Bạn)' : ''}</div>
          <div class="row-sub">${summaryText}</div>
        </div>
        <div class="amount-bold ${totalPayOfMember > 0 ? 'status-negative' : (totalRecOfMember > 0 ? 'status-positive' : 'status-settled')}">
          ${totalPayOfMember > 0 ? '-' + formatVND(totalPayOfMember) : (totalRecOfMember > 0 ? '+' + formatVND(totalRecOfMember) : '0đ')}
        </div>
      </div>
    `;
  }).join('');

  const suggestionRows = suggestions.length
    ? suggestions.map(s => {
        const fromName = getUserName(state, s.fromUserId);
        const toName = getUserName(state, s.toUserId);
        return `
          <div class="suggestion-card">
            <div>
              <strong>${escapeHtml(fromName)}</strong> cần trả cho
              <strong>${escapeHtml(toName)}</strong>:
              <strong class="status-positive">${formatVND(s.amount)}</strong>
            </div>
            ${owner ? `
              <button
                type="button"
                class="btn btn-primary btn-sm"
                data-settle-from="${s.fromUserId}"
                data-settle-to="${s.toUserId}"
                data-settle-amount="${s.amount}"
              >
                Đánh dấu đã trả cho ${escapeHtml(toName)}
              </button>
            ` : `<span class="row-sub">Chỉ trưởng nhóm mới có quyền xác nhận trả</span>`}
          </div>
        `;
      }).join('')
    : '<div class="empty-state">Nhóm đã sòng phẳng, không còn khoản nào cần trả cho ai.</div>';

  const perExpenseRows = expenseDebts.length
    ? expenseDebts.map(item => `
        <div class="row-card ${item.paid ? 'row-card-paid' : ''}">
          <div>
            <div class="row-title">
              ${escapeHtml(item.fromUserName)} &rarr; ${escapeHtml(item.toUserName)}
              ${item.paid ? '<span class="paid-badge">Đã trả</span>' : ''}
            </div>
            <div class="row-sub">
              Khoản: <strong>${escapeHtml(item.expenseTitle)}</strong> &bull;
              ${item.paid
                ? `<span class="status-positive">Đã trả cho ${escapeHtml(item.toUserName)} ${formatVND(item.amount)}</span>`
                : `<span class="status-negative">Cần trả cho ${escapeHtml(item.toUserName)} ${formatVND(item.amount)}</span>`
              }
            </div>
          </div>
          <div class="row-right">
            <span class="amount-bold">${formatVND(item.amount)}</span>
            ${owner ? `
              <button
                type="button"
                class="btn ${item.paid ? 'btn-outline' : 'btn-primary'} btn-sm"
                data-toggle-expense-paid="${item.expenseId}"
                data-paid-uid="${item.fromUserId}"
              >
                ${item.paid ? 'Bỏ đánh dấu' : 'Đánh dấu đã trả'}
              </button>
            ` : `<span class="row-sub">${item.paid ? 'Đã trả' : 'Chưa trả'}</span>`}
          </div>
        </div>
      `).join('')
    : '<div class="empty-state">Chưa có phần nợ nào theo từng khoản chi.</div>';

  container.innerHTML = `
    <h3 class="panel-title" style="margin-bottom: 10px;">Tổng kết tiền từng thành viên</h3>
    <div class="list-stack" style="margin-bottom: 20px;">${memberRows}</div>

    <h3 class="panel-title" style="margin-bottom: 10px;">Tổng tiền cần thanh toán (Trả cho ai bao nhiêu)</h3>
    <div class="list-stack" style="margin-bottom: 20px;">${suggestionRows}</div>

    <h3 class="panel-title" style="margin-bottom: 10px;">Chi tiết đã trả / chưa trả theo từng khoản chi</h3>
    <div class="list-stack">${perExpenseRows}</div>
  `;
}

function renderMembersTab(container, state, group, owner) {
  const rows = group.memberIds.map(uid => {
    const userObj = state.users.find(u => u.id === uid);
    const isCreator = uid === group.createdBy;
    const emailText = userObj?.email ? ` (${escapeHtml(userObj.email)})` : '';

    return `
      <div class="row-card">
        <div>
          <div class="row-title">${escapeHtml(getUserName(state, uid))}${emailText}</div>
          <div class="row-sub">${isCreator ? 'Người tạo nhóm (Có quyền sửa thành viên & xác nhận trả nợ)' : 'Thành viên nhóm'}</div>
        </div>
        <div>
          <span class="role-badge ${isCreator ? 'role-owner' : 'role-member'}">
            ${isCreator ? 'Trưởng nhóm' : 'Thành viên'}
          </span>
        </div>
      </div>
    `;
  }).join('');

  const footerNote = owner
    ? `<div style="margin-top:12px; display:flex; justify-content:flex-end;">
         <button type="button" class="btn btn-outline btn-sm" id="btnTabManageMembers">Thêm / Sửa thành viên</button>
       </div>`
    : `<p class="row-sub" style="margin-top:12px;">Chỉ người tạo nhóm mới có quyền thêm, sửa, xóa thành viên hoặc đánh dấu đã trả.</p>`;

  container.innerHTML = `<div class="list-stack">${rows}</div>${footerNote}`;
}

function renderManageMembersModalList(state, group) {
  const listEl = document.getElementById('manageMembersList');
  if (!listEl || !group) return;

  listEl.innerHTML = group.memberIds.map(uid => {
    const userObj = state.users.find(u => u.id === uid);
    const isCreator = uid === group.createdBy;
    const involved = isMemberInvolvedInGroup(group, uid);

    return `
      <div class="row-card">
        <div style="flex:1; min-width:0;">
          <input
            type="text"
            class="member-edit-input"
            data-rename-uid="${uid}"
            value="${escapeHtml(userObj ? userObj.name : '')}"
            placeholder="Tên thành viên"
          />
          <div class="row-sub">
            ${isCreator ? 'Trưởng nhóm (không thể xóa)' : (userObj?.email ? escapeHtml(userObj.email) : 'Thành viên khách')}
          </div>
        </div>
        <div class="row-right">
          <button type="button" class="btn btn-outline btn-sm" data-save-member-name="${uid}">Lưu tên</button>
          ${!isCreator ? `
            <button
              type="button"
              class="btn btn-danger btn-sm"
              data-remove-member="${uid}"
              ${involved ? 'disabled title="Không thể xóa thành viên đã có khoản chi hoặc giao dịch trả nợ"' : ''}
            >
              Xóa
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}