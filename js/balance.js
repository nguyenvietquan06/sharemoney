function formatVND(amount) {
  const num = Math.round(Number(amount) || 0);
  return num.toLocaleString('vi-VN') + 'đ';
}

function computeEqualSplits(totalAmount, memberIds) {
  const splits = {};
  const list = Array.isArray(memberIds) ? memberIds : [];
  if (list.length === 0) return splits;

  const total = Math.max(0, Math.round(Number(totalAmount) || 0));
  const base = Math.floor(total / list.length);
  let remainder = total - base * list.length;

  list.forEach(uid => {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    splits[uid] = base + extra;
  });

  return splits;
}

function calculateGroupBalances(group) {
  const balances = {};
  const members = group?.memberIds || [];
  members.forEach(uid => {
    balances[uid] = 0;
  });

  (group?.expenses || []).forEach(exp => {
    const payerId = exp.payerId;
    const splits = exp.splits || {};
    const paidSet = new Set(exp.paidUserIds || []);

    Object.entries(splits).forEach(([uid, share]) => {
      if (uid === payerId) return;
      if (paidSet.has(uid)) return;
      const amt = Number(share) || 0;
      balances[uid] = (balances[uid] || 0) - amt;
      if (payerId) {
        balances[payerId] = (balances[payerId] || 0) + amt;
      }
    });
  });

  (group?.settlements || []).forEach(s => {
    const amt = Number(s.amount) || 0;
    if (s.fromUserId) balances[s.fromUserId] = (balances[s.fromUserId] || 0) + amt;
    if (s.toUserId) balances[s.toUserId] = (balances[s.toUserId] || 0) - amt;
  });

  return balances;
}

function computeSuggestedSettlements(balances) {
  const debtors = [];
  const creditors = [];

  Object.entries(balances || {}).forEach(([uid, val]) => {
    const rounded = Math.round(Number(val) || 0);
    if (rounded < 0) debtors.push({ uid, amount: -rounded });
    else if (rounded > 0) creditors.push({ uid, amount: rounded });
  });

  const transactions = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amount, creditors[j].amount);
    if (pay > 0) {
      transactions.push({
        fromUserId: debtors[i].uid,
        toUserId: creditors[j].uid,
        amount: pay
      });
    }
    debtors[i].amount -= pay;
    creditors[j].amount -= pay;
    if (debtors[i].amount === 0) i += 1;
    if (creditors[j].amount === 0) j += 1;
  }

  return transactions;
}

function isMemberInvolvedInGroup(group, userId) {
  const inExpense = (group?.expenses || []).some(exp => {
    if (exp.payerId === userId || exp.createdBy === userId) return true;
    return Object.prototype.hasOwnProperty.call(exp.splits || {}, userId);
  });
  if (inExpense) return true;

  return (group?.settlements || []).some(
    s => s.fromUserId === userId || s.toUserId === userId
  );
}
