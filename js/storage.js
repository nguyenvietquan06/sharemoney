const SUPABASE_URL = 'https://nsckrfxczsiorcknmkfk.supabase.co';
const SUPABASE_KEY = 'sb_publishable_fHEDXxhh1dthW7SkUEXvJA_8h9sAOh6';

const SESSION_KEY = 'chia_tien_nhom_session_v1';

const db = (window.supabase && SUPABASE_URL && SUPABASE_KEY)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      realtime: {
        params: {
          eventsPerSecond: 10
        }
      }
    })
  : null;

function createEmptyState() {
  return {
    users: [],
    groups: [],
    friendships: []
  };
}

let memoryState = createEmptyState();
let realtimeChannel = null;
let isSavingToCloud = false;

function loadState() {
  return memoryState;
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

async function syncStateFromCloud() {
  if (!db) return memoryState;
  const prevGroups = (memoryState && Array.isArray(memoryState.groups)) ? memoryState.groups : [];

  const [
    { data: users, error: errUsers },
    { data: friendships, error: errFriends },
    { data: groups, error: errGroups },
    { data: members, error: errMembers },
    { data: expenses, error: errExpenses },
    { data: shares, error: errShares }
  ] = await Promise.all([
    db.from('app_users').select('*').order('created_at', { ascending: true }),
    db.from('friendships').select('*').order('created_at', { ascending: false }),
    db.from('groups').select('*').order('created_at', { ascending: false }),
    db.from('group_members').select('*').order('joined_at', { ascending: true }),
    db.from('expenses').select('*').order('created_at', { ascending: true }),
    db.from('expense_shares').select('*')
  ]);

  if (errUsers || errFriends || errGroups || errMembers || errExpenses || errShares) {
    console.error('Lỗi đồng bộ dữ liệu từ Supabase:', {
      errUsers, errFriends, errGroups, errMembers, errExpenses, errShares
    });
    return memoryState;
  }

  const sharesByExpense = new Map();
  (shares || []).forEach(s => {
    if (!sharesByExpense.has(s.expense_id)) sharesByExpense.set(s.expense_id, []);
    sharesByExpense.get(s.expense_id).push(s);
  });

  const gmIdToUserId = new Map();
  (members || []).forEach(m => {
    if (m.id && m.user_id) gmIdToUserId.set(m.id, m.user_id);
  });

  const expensesByGroup = new Map();
  (expenses || []).forEach(e => {
    if (!expensesByGroup.has(e.group_id)) expensesByGroup.set(e.group_id, []);
    const expShares = sharesByExpense.get(e.id) || [];
    const splits = {};
    const paidUserIds = [];
    const resolvedPayerId = gmIdToUserId.get(e.paid_by_member_id) || e.paid_by_member_id;

    expShares.forEach(s => {
      const rawUid = s.member_id || s.user_id;
      if (!rawUid) return;
      const uid = gmIdToUserId.get(rawUid) || rawUid;
      splits[uid] = Number(s.share_amount) || 0;
      if (s.is_paid && uid !== resolvedPayerId) {
        paidUserIds.push(uid);
      }
    });

    expensesByGroup.get(e.group_id).push({
      id: e.id,
      title: e.title,
      amount: Number(e.amount) || 0,
      payerId: resolvedPayerId,
      createdBy: e.created_by,
      splitType: e.split_type || 'equal',
      splits,
      paidUserIds,
      createdAt: (e.created_at || '').slice(0, 10)
    });
  });

  const membersByGroup = new Map();
  (members || []).forEach(m => {
    if (!membersByGroup.has(m.group_id)) membersByGroup.set(m.group_id, []);
    const list = membersByGroup.get(m.group_id);
    if (m.user_id && !list.includes(m.user_id)) {
      list.push(m.user_id);
    }
  });

  const mergedUsersMap = new Map();
  (users || []).forEach(u => {
    mergedUsersMap.set(u.id, {
      id: u.id,
      name: u.name || (u.email ? String(u.email).split('@')[0] : 'Thành viên'),
      email: u.email || '',
      password: u.password || '',
      isRegistered: u.is_registered !== false
    });
  });

  // Bổ sung tên thành viên từ bảng group_members nếu bản ghi app_users bị thiếu hoặc tên rỗng
  (members || []).forEach(m => {
    if (!m.user_id) return;
    const existing = mergedUsersMap.get(m.user_id);
    const gmName = (m.member_name || '').trim();
    const gmEmail = (m.member_email || '').trim();
    if (!existing) {
      mergedUsersMap.set(m.user_id, {
        id: m.user_id,
        name: gmName || (gmEmail ? gmEmail.split('@')[0] : 'Thành viên'),
        email: gmEmail,
        password: '',
        isRegistered: false
      });
    } else if (!existing.name && (gmName || gmEmail)) {
      existing.name = gmName || gmEmail.split('@')[0];
    }
  });

  memoryState = {
    users: Array.from(mergedUsersMap.values()),
    friendships: friendships || [],
    groups: (groups || []).map(g => {
      const groupMemberIds = [...(membersByGroup.get(g.id) || [])];
      if (g.creator_id && !groupMemberIds.includes(g.creator_id)) {
        groupMemberIds.unshift(g.creator_id);
      }
      return {
        id: g.id,
        name: g.name,
        description: g.description || '',
        createdBy: g.creator_id,
        memberIds: groupMemberIds,
        expenses: expensesByGroup.get(g.id) || [],
        settlements: []
      };
    })
  };

  // Ánh xạ mọi id của group_members sang thông tin người dùng thật (tên hoặc email prefix)
  (members || []).forEach(m => {
    const gmName = (m.member_name || '').trim();
    const gmEmail = (m.member_email || '').trim();
    const cleanLabel = (gmName && gmName !== 'Thành viên')
      ? gmName
      : (gmEmail ? gmEmail.split('@')[0].trim() : '');

    if (m.user_id && mergedUsersMap.has(m.user_id) && cleanLabel) {
      const uObj = mergedUsersMap.get(m.user_id);
      if (!uObj.name || uObj.name.trim() === '' || uObj.name.trim() === 'Thành viên') {
        uObj.name = cleanLabel;
      }
    }

    if (m.id && !mergedUsersMap.has(m.id)) {
      const linkedUser = m.user_id ? mergedUsersMap.get(m.user_id) : null;
      mergedUsersMap.set(m.id, {
        id: m.id,
        name: (linkedUser && linkedUser.name) || cleanLabel || 'Thành viên',
        email: (linkedUser && linkedUser.email) || gmEmail,
        password: '',
        isRegistered: false
      });
    }
  });

  memoryState.users = Array.from(mergedUsersMap.values());

  // Bảo toàn mọi khoản chi local chưa kịp đồng bộ lên cloud để không bị biến mất đột ngột
  (prevGroups || []).forEach(prevG => {
    const cloudG = memoryState.groups.find(cg => cg.id === prevG.id);
    if (!cloudG) return;
    const cloudExpIds = new Set((cloudG.expenses || []).map(ce => ce.id));
    (prevG.expenses || []).forEach(pe => {
      if (!cloudExpIds.has(pe.id)) {
        cloudG.expenses = cloudG.expenses || [];
        cloudG.expenses.push({ ...pe, _unsyncedCloud: true });
      }
    });
  });

  return memoryState;
}

async function saveState(state = memoryState) {
  memoryState = state;
  if (!db) return;

  isSavingToCloud = true;
  try {
    if (Array.isArray(state.users) && state.users.length > 0) {
      const userRows = state.users.map(u => ({
        id: u.id,
        name: u.name,
        email: u.email || `${u.id}@local.member`,
        password: u.password || '',
        is_registered: u.isRegistered !== false
      }));
      const { error } = await db.from('app_users').upsert(userRows, { onConflict: 'id' });
      if (error) console.error('Lỗi lưu users:', error);
    }

    for (const g of (state.groups || [])) {
      const groupPayload = {
        id: g.id,
        name: g.name,
        description: g.description || '',
        creator_id: g.createdBy
      };

      const { error: gErr } = await db.from('groups').upsert(groupPayload, { onConflict: 'id' });
      if (gErr) {
        console.error('Lỗi lưu group:', gErr);
        continue;
      }

      const { data: existingMembers, error: fetchMemErr } = await db
        .from('group_members')
        .select('id, user_id')
        .eq('group_id', g.id);

      if (fetchMemErr) {
        console.error('Lỗi đọc group_members:', fetchMemErr);
        continue;
      }

      const existingUserIds = new Set((existingMembers || []).map(m => m.user_id).filter(Boolean));
      const desiredMemberIds = Array.from(new Set([...(g.memberIds || []), g.createdBy].filter(Boolean)));
      const desiredSet = new Set(desiredMemberIds);

      const toDeleteMemberIds = (existingMembers || [])
        .filter(m => !desiredSet.has(m.user_id))
        .map(m => m.id);

      if (toDeleteMemberIds.length > 0) {
        const { error: delMemErr } = await db.from('group_members').delete().in('id', toDeleteMemberIds);
        if (delMemErr) console.error('Lỗi xóa group_members:', delMemErr);
      }

      const missingMemberIds = desiredMemberIds.filter(uid => !existingUserIds.has(uid));
      if (missingMemberIds.length > 0) {
        const memberRows = missingMemberIds.map(uid => {
          const u = (state.users || []).find(item => item.id === uid);
          return {
            group_id: g.id,
            user_id: uid,
            member_name: u?.name || 'Thành viên',
            member_email: u?.email || '',
            role: uid === g.createdBy ? 'creator' : 'member'
          };
        });
        const { error: mErr } = await db.from('group_members').insert(memberRows);
        if (mErr) console.error('Lỗi thêm group_members:', mErr);
      }

      for (const m of (existingMembers || [])) {
        if (!desiredSet.has(m.user_id)) continue;
        const u = (state.users || []).find(item => item.id === m.user_id);
        if (u) {
          await db
            .from('group_members')
            .update({
              member_name: u.name || 'Thành viên',
              member_email: u.email || '',
              role: m.user_id === g.createdBy ? 'creator' : 'member'
            })
            .eq('id', m.id);
        }
      }

      // Lấy lại danh sách group_members mới nhất của nhóm để ánh xạ đúng khóa ngoại paid_by_member_id nếu trỏ tới group_members(id)
      const { data: latestGroupMembers } = await db
        .from('group_members')
        .select('id, user_id')
        .eq('group_id', g.id);

      const userToGroupMemberRowId = new Map();
      const groupMemberRowIdToUserId = new Map();
      (latestGroupMembers || []).forEach(row => {
        if (row.user_id) userToGroupMemberRowId.set(row.user_id, row.id);
        if (row.id) groupMemberRowIdToUserId.set(row.id, row.user_id || row.id);
      });

      for (const exp of (g.expenses || [])) {
        const rawPayer = exp.payerId || null;
        const mappedMemberRowId = rawPayer ? (userToGroupMemberRowId.get(rawPayer) || rawPayer) : null;

        const candidatePayerIds = Array.from(new Set([
          mappedMemberRowId,
          rawPayer,
          null
        ]));

        let eErr = null;
        let savedPayerId = mappedMemberRowId;

        for (const payerCandidate of candidatePayerIds) {
          const expPayload = {
            id: exp.id,
            group_id: g.id,
            title: exp.title,
            amount: Number(exp.amount) || 0,
            paid_by_member_id: payerCandidate,
            split_type: exp.splitType || 'equal',
            created_by: exp.createdBy || null
          };

          let res = await db.from('expenses').upsert(expPayload, { onConflict: 'id' });
          eErr = res.error;

          if (eErr) {
            const fallbackPayload = { ...expPayload };
            delete fallbackPayload.created_by;
            delete fallbackPayload.split_type;
            res = await db.from('expenses').upsert(fallbackPayload, { onConflict: 'id' });
            eErr = res.error;
          }

          if (!eErr) {
            savedPayerId = payerCandidate;
            break;
          }

          const errText = String(eErr.message || eErr.details || '');
          if (!errText.includes('expenses_paid_by_member_id_fkey') && !errText.includes('foreign key constraint')) {
            break;
          }
        }

        if (eErr) {
          console.error('Lỗi lưu expense:', eErr);
          throw new Error('Lỗi lưu bảng expenses trên Supabase: ' + (eErr.message || eErr.code || 'Kiểm tra khóa ngoại hoặc RLS Policy bảng expenses'));
        }

        const paidSet = new Set(exp.paidUserIds || []);
        const splitEntries = Object.entries(exp.splits || {});

        await db.from('expense_shares').delete().eq('expense_id', exp.id);

        if (splitEntries.length > 0) {
          const shareMemberIds = splitEntries.map(([uid]) => uid);
          const mappedMemberIds = splitEntries.map(([uid]) => userToGroupMemberRowId.get(uid) || uid);
          const allPossibleMemberIds = Array.from(new Set([...shareMemberIds, ...mappedMemberIds].filter(Boolean)));

          // Đảm bảo bản ghi trong group_members tồn tại trước nếu khóa ngoại expense_shares.member_id trỏ tới group_members(id) hoặc app_users(id)
          const { data: gmRows } = await db
            .from('group_members')
            .select('id, user_id')
            .eq('group_id', g.id);

          const validGmIds = new Set((gmRows || []).map(r => r.id).filter(Boolean));
          const validGmUserIds = new Set((gmRows || []).map(r => r.user_id).filter(Boolean));

          const { data: auRows } = await db
            .from('app_users')
            .select('id');
          const validUserIds = new Set((auRows || []).map(r => r.id).filter(Boolean));

          // Kiểm tra tên cột thực tế của expense_shares từ 1 dòng mẫu (nếu bảng đã có dữ liệu)
          let sampleShare = null;
          const { data: sampleList } = await db.from('expense_shares').select('*').limit(1);
          if (Array.isArray(sampleList) && sampleList.length > 0) {
            sampleShare = sampleList[0];
          }

          const hasShareAmountCol = sampleShare ? Object.prototype.hasOwnProperty.call(sampleShare, 'share_amount') : true;
          const hasAmountCol = sampleShare ? Object.prototype.hasOwnProperty.call(sampleShare, 'amount') : false;
          const hasIsPaidCol = sampleShare ? Object.prototype.hasOwnProperty.call(sampleShare, 'is_paid') : true;
          const hasPaidAtCol = sampleShare ? Object.prototype.hasOwnProperty.call(sampleShare, 'paid_at') : false;
          const hasMemberIdCol = sampleShare ? Object.prototype.hasOwnProperty.call(sampleShare, 'member_id') : true;
          const hasUserIdCol = sampleShare ? Object.prototype.hasOwnProperty.call(sampleShare, 'user_id') : false;

          const buildRows = (useMappedMemberId, includePaidAt, useAmountInsteadOfShareAmount) => {
            return splitEntries.map(([uid, amt]) => {
              const mapped = userToGroupMemberRowId.get(uid);
              let chosenMemberKey = uid;

              if (useMappedMemberId) {
                if (mapped && validGmIds.has(mapped)) {
                  chosenMemberKey = mapped;
                } else if (validGmIds.has(uid)) {
                  chosenMemberKey = uid;
                } else if (validGmUserIds.has(uid) && mapped) {
                  chosenMemberKey = mapped;
                } else if (validUserIds.has(uid)) {
                  chosenMemberKey = uid;
                } else if (mapped) {
                  chosenMemberKey = mapped;
                }
              } else {
                if (validUserIds.has(uid)) {
                  chosenMemberKey = uid;
                } else if (validGmIds.has(uid)) {
                  chosenMemberKey = uid;
                } else if (mapped && validGmIds.has(mapped)) {
                  chosenMemberKey = mapped;
                }
              }

              const row = {
                expense_id: exp.id
              };

              if (hasMemberIdCol) {
                row.member_id = chosenMemberKey;
              } else if (hasUserIdCol) {
                row.user_id = chosenMemberKey;
              } else {
                row.member_id = chosenMemberKey;
              }

              const numAmt = Number(amt) || 0;
              if (useAmountInsteadOfShareAmount || (!hasShareAmountCol && hasAmountCol)) {
                row.amount = numAmt;
              } else {
                row.share_amount = numAmt;
              }

              const isPaidVal = uid === exp.payerId ? true : paidSet.has(uid);
              if (hasIsPaidCol) {
                row.is_paid = isPaidVal;
              }

              if (includePaidAt && hasPaidAtCol) {
                row.paid_at = (uid !== exp.payerId && paidSet.has(uid)) ? new Date().toISOString() : null;
              }

              return row;
            });
          };

          const shareCandidates = [
            buildRows(false, true, false),
            buildRows(false, false, false),
            buildRows(true, true, false),
            buildRows(true, false, false),
            buildRows(false, false, true),
            buildRows(true, false, true)
          ];

          let sErr = null;
          let insertedOk = false;

          for (const candidateRows of shareCandidates) {
            // Lọc bỏ mọi key lạ nếu có
            const cleanRows = candidateRows.map(r => {
              const copy = { ...r };
              if (!hasUserIdCol) delete copy.user_id;
              return copy;
            });

            const { error } = await db.from('expense_shares').insert(cleanRows);
            if (!error) {
              sErr = null;
              insertedOk = true;
              break;
            }
            sErr = error;
          }

          if (!insertedOk && sErr) {
            console.warn('Cảnh báo khi lưu expense_shares (đã giữ khoản chi trên expenses):', sErr);
          }
        }
      }
    }
  } finally {
    setTimeout(() => {
      isSavingToCloud = false;
    }, 1500);
  }
}

let pollingTimer = null;

function subscribeRealtimeChanges(onRemoteChange) {
  if (!db || typeof onRemoteChange !== 'function') return () => {};
  if (realtimeChannel) {
    db.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
  if (pollingTimer) {
    clearInterval(pollingTimer);
    pollingTimer = null;
  }

  let debounceTimer = null;
  let isSyncingNow = false;

  const triggerSync = () => {
    if (isSavingToCloud) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      if (isSyncingNow) return;
      isSyncingNow = true;
      try {
        await onRemoteChange();
      } finally {
        isSyncingNow = false;
      }
    }, 150);
  };

  const tables = [
    'app_users',
    'friendships',
    'groups',
    'group_members',
    'expenses',
    'expense_shares'
  ];

  const channel = db.channel('sharemoney-live-sync-' + Date.now());
  tables.forEach(tableName => {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: tableName },
      triggerSync
    );
  });

  channel.subscribe(status => {
    if (status === 'SUBSCRIBED') {
      triggerSync();
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      triggerSync();
    }
  });

  realtimeChannel = channel;

  // Dự phòng cho trình duyệt mobile khi WebSocket tạm ngắt hoặc đổi mạng
  pollingTimer = setInterval(() => {
    if (!isSavingToCloud && document.visibilityState === 'visible') {
      triggerSync();
    }
  }, 2500);

  const handleVisibilityOrFocus = () => {
    if (document.visibilityState === 'visible') {
      triggerSync();
    }
  };

  document.addEventListener('visibilitychange', handleVisibilityOrFocus);
  window.addEventListener('focus', handleVisibilityOrFocus);
  window.addEventListener('online', handleVisibilityOrFocus);

  return () => {
    clearTimeout(debounceTimer);
    if (pollingTimer) {
      clearInterval(pollingTimer);
      pollingTimer = null;
    }
    if (realtimeChannel) {
      db.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
    document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    window.removeEventListener('focus', handleVisibilityOrFocus);
    window.removeEventListener('online', handleVisibilityOrFocus);
  };
}

async function deleteGroupFromCloud(groupId) {
  if (!db || !groupId) return;
  const { error } = await db.from('groups').delete().eq('id', groupId);
  if (error) console.error('Lỗi xóa nhóm trên cloud:', error);
}

async function deleteExpenseFromCloud(expenseId) {
  if (!db || !expenseId) return;
  const { error } = await db.from('expenses').delete().eq('id', expenseId);
  if (error) console.error('Lỗi xóa khoản chi trên cloud:', error);
}

async function updateUserProfileName(userId, newName) {
  const cleanName = String(newName || '').trim();
  if (!cleanName) throw new Error('Tên hiển thị không được để trống.');

  const target = (memoryState.users || []).find(u => u.id === userId);
  if (target) target.name = cleanName;

  if (db) {
    const { error } = await db
      .from('app_users')
      .update({ name: cleanName })
      .eq('id', userId);
    if (error) throw error;
    await syncStateFromCloud();
  }
  return cleanName;
}

async function sendFriendRequest(requesterId, targetEmail) {
  if (!db) throw new Error('Chưa cấu hình kết nối Supabase.');
  const cleanEmail = String(targetEmail || '').trim().toLowerCase();
  if (!cleanEmail) throw new Error('Vui lòng nhập email người muốn kết bạn.');

  const { data: targetUser, error: findErr } = await db
    .from('app_users')
    .select('id, name, email')
    .ilike('email', cleanEmail)
    .single();

  if (findErr || !targetUser) {
    throw new Error('Không tìm thấy tài khoản nào với email này.');
  }
  if (targetUser.id === requesterId) {
    throw new Error('Không thể tự gửi lời mời kết bạn cho chính mình.');
  }

  const { data: existing } = await db
    .from('friendships')
    .select('*')
    .or(`and(requester_id.eq.${requesterId},addressee_id.eq.${targetUser.id}),and(requester_id.eq.${targetUser.id},addressee_id.eq.${requesterId})`);

  if (existing && existing.length > 0) {
    const status = existing[0].status;
    if (status === 'accepted') throw new Error('Hai bạn đã là bạn bè rồi.');
    throw new Error('Lời mời kết bạn giữa hai người đang chờ xử lý.');
  }

  const { error: insErr } = await db.from('friendships').insert({
    requester_id: requesterId,
    addressee_id: targetUser.id,
    status: 'pending'
  });

  if (insErr) throw insErr;
  await syncStateFromCloud();
  return targetUser;
}

async function acceptFriendRequest(friendshipId) {
  if (!db) return;
  const { error } = await db
    .from('friendships')
    .update({ status: 'accepted' })
    .eq('id', friendshipId);
  if (error) throw error;
  await syncStateFromCloud();
}

async function removeOrRejectFriendship(friendshipId) {
  if (!db) return;
  const { error } = await db
    .from('friendships')
    .delete()
    .eq('id', friendshipId);
  if (error) throw error;
  await syncStateFromCloud();
}

function getFriendsForUser(userId) {
  const stateObj = loadState();
  const userMap = new Map((stateObj.users || []).map(u => [u.id, u]));
  const friends = [];
  const incomingRequests = [];
  const outgoingRequests = [];

  for (const f of (stateObj.friendships || [])) {
    if (f.status === 'accepted') {
      const otherId = f.requester_id === userId ? f.addressee_id : (f.addressee_id === userId ? f.requester_id : null);
      if (otherId && userMap.has(otherId)) {
        friends.push({ friendshipId: f.id, ...userMap.get(otherId) });
      }
    } else if (f.status === 'pending') {
      if (f.addressee_id === userId && userMap.has(f.requester_id)) {
        incomingRequests.push({ friendshipId: f.id, ...userMap.get(f.requester_id) });
      } else if (f.requester_id === userId && userMap.has(f.addressee_id)) {
        outgoingRequests.push({ friendshipId: f.id, ...userMap.get(f.addressee_id) });
      }
    }
  }

  return { friends, incomingRequests, outgoingRequests };
}
