function formatVND(amount) {
  const num = Math.round(Number(amount) || 0);
  return num.toLocaleString('vi-VN') + 'đ';
}

function getUserName(state, userId) {
  const found = state.users.find(u => u.id === userId);
  return found ? found.name : 'Thành viên';
}

function computeEqualSplits(totalAmount, participantIds) {
  const count = participantIds.length;
  const result = {};
  if (count === 0) return result;

  const baseShare = Math.floor(totalAmount / count);
  let remainder = totalAmount - baseShare * count;

  participantIds.forEach((uid, idx) => {
    result[uid] = baseShare + (idx < remainder ? 1 : 0);
  });

  return result;
}

// Kiểm tra xem trong 1 khoản chi, thành viên uid đã được đánh dấu trả phần của mình chưa
function isExpenseSharePaid(expense, uid) {
  if (!expense || uid === expense.payerId) return true;
  return Array.isArray(expense.paidUserIds) && expense.paidUserIds.includes(uid);
}

// Tính công nợ trực tiếp từ từng khoản chi (chỉ tính những người chưa trả phần của mình cho người ứng tiền)
// kết hợp với các giao dịch trả nợ tổng hợp ở tab Tổng kết & Trả nợ (nếu có)
function calculateGroupBalances(group) {
  const balances = {};
  (group.memberIds || []).forEach(uid => {
    balances[uid] = 0;
  });

  (group.expenses || []).forEach(exp => {
    const payerId = exp.payerId;
    const splits = exp.splits || {};

    Object.entries(splits).forEach(([uid, share]) => {
      const amt = Math.round(Number(share) || 0);
      if (amt <= 0 || uid === payerId) return;
      if (isExpenseSharePaid(exp, uid)) return;

      if (balances[uid] !== undefined) balances[uid] -= amt;
      if (balances[payerId] !== undefined) balances[payerId] += amt;
    });
  });

  (group.settlements || []).forEach(settle => {
    const amt = Math.round(Number(settle.amount) || 0);
    if (amt <= 0) return;
    if (balances[settle.fromUserId] !== undefined) {
      balances[settle.fromUserId] += amt;
    }
    if (balances[settle.toUserId] !== undefined) {
      balances[settle.toUserId] -= amt;
    }
  });

  return balances;
}

// Trả về danh sách các khoản nợ chi tiết theo từng khoản chi (ai còn nợ ai bao nhiêu, hoặc đã trả chưa)
function getExpenseDebtItems(state, group) {
  const items = [];
  (group.expenses || []).forEach(exp => {
    const payerId = exp.payerId;
    const payerName = getUserName(state, payerId);
    Object.entries(exp.splits || {}).forEach(([uid, share]) => {
      const amt = Math.round(Number(share) || 0);
      if (amt <= 0 || uid === payerId) return;
      const paid = isExpenseSharePaid(exp, uid);
      items.push({
        expenseId: exp.id,
        expenseTitle: exp.title,
        fromUserId: uid,
        fromUserName: getUserName(state, uid),
        toUserId: payerId,
        toUserName: payerName,
        amount: amt,
        paid
      });
    });
  });
  return items;
}

function suggestSettlements(balances) {
  const debtors = [];
  const creditors = [];

  Object.entries(balances).forEach(([userId, bal]) => {
    const rounded = Math.round(bal);
    if (rounded < 0) {
      debtors.push({ userId, amount: Math.abs(rounded) });
    } else if (rounded > 0) {
      creditors.push({ userId, amount: rounded });
    }
  });

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const suggestions = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const payAmt = Math.min(debtors[i].amount, creditors[j].amount);
    if (payAmt > 0) {
      suggestions.push({
        fromUserId: debtors[i].userId,
        toUserId: creditors[j].userId,
        amount: payAmt
      });
    }
    debtors[i].amount -= payAmt;
    creditors[j].amount -= payAmt;

    if (debtors[i].amount === 0) i++;
    if (creditors[j].amount === 0) j++;
  }

  return suggestions;
}

// Danh sách các khoản người dùng cần trả cho ai bao nhiêu trong 1 nhóm
function getGroupPayTargetsForUser(state, group, userId) {
  const balances = calculateGroupBalances(group);
  const suggestions = suggestSettlements(balances);
  return suggestions
    .filter(s => s.fromUserId === userId && s.amount > 0)
    .map(s => ({
      toUserId: s.toUserId,
      toUserName: getUserName(state, s.toUserId),
      amount: s.amount
    }));
}

// Danh sách các khoản người dùng được nhận từ ai bao nhiêu trong 1 nhóm
function getGroupReceiveSourcesForUser(state, group, userId) {
  const balances = calculateGroupBalances(group);
  const suggestions = suggestSettlements(balances);
  return suggestions
    .filter(s => s.toUserId === userId && s.amount > 0)
    .map(s => ({
      fromUserId: s.fromUserId,
      fromUserName: getUserName(state, s.fromUserId),
      amount: s.amount
    }));
}

function calculateUserSummary(state, userGroups, userId) {
  let receive = 0;
  let pay = 0;
  const payTargets = [];
  const receiveSources = [];

  userGroups.forEach(group => {
    const pList = getGroupPayTargetsForUser(state, group, userId);
    pList.forEach(item => {
      pay += item.amount;
      payTargets.push({ ...item, groupName: group.name });
    });

    const rList = getGroupReceiveSourcesForUser(state, group, userId);
    rList.forEach(item => {
      receive += item.amount;
      receiveSources.push({ ...item, groupName: group.name });
    });
  });

  return {
    receive,
    pay,
    net: receive - pay,
    payTargets,
    receiveSources
  };
}

function isMemberInvolvedInGroup(group, userId) {
  const hasExpense = (group.expenses || []).some(
    exp => exp.payerId === userId || (exp.splits && exp.splits[userId] !== undefined)
  );
  const hasSettlement = (group.settlements || []).some(
    s => s.fromUserId === userId || s.toUserId === userId
  );
  return hasExpense || hasSettlement;
}
