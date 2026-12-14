import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../firebase.ts';
import type {
  AppUserRole,
  DailyPageMetric,
  PagePlatform,
  SalesPage,
  StaffMember,
  StoreData,
  TelegramAutoMode,
  TelegramAutoScheduleConfig,
  UserProfile,
} from '../types.ts';

export type EntryInput = Omit<DailyPageMetric, 'id' | 'updatedAt' | 'createdAt'>;
export type BatchEntryItemInput = Omit<EntryInput, 'date' | 'staffId'>;
export type BatchEntryInput = {
  date: string;
  staffId: string;
  items: BatchEntryItemInput[];
};
export type StaffInput = {
  name: string;
  role: string;
  phone: string;
  status: 'active' | 'off';
  assignedUid?: string;
};
export type PageInput = {
  name: string;
  platform: PagePlatform;
  staffId: string;
  assignedUid?: string;
  category: string;
  isActive: boolean;
};

const BOOTSTRAP_ADMIN_EMAIL = 'rcncapp@gmail.com';

const DEFAULT_TELEGRAM_CONFIG: TelegramAutoScheduleConfig = {
  enabled: false,
  sendTime: '20:00',
  mode: 'per_staff',
  scale: 3,
  sendOnSubmit: false,
  skipIfEmpty: true,
};

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function makeShortId(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}_${raw}`;
}

function sanitizeInt(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(1_000_000, Math.floor(n));
}

function formatTodayDate(): string {
  return getCambodiaNowClient().date;
}

function getCambodiaNowClient(): { date: string; timeHHMM: string } {
  try {
    const now = new Date();
    const dateParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Phnom_Penh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const timeParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Phnom_Penh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const getPart = (parts: Intl.DateTimeFormatPart[], type: string) =>
      parts.find((p) => p.type === type)?.value ?? '00';
    return {
      date: `${getPart(dateParts, 'year')}-${getPart(dateParts, 'month')}-${getPart(dateParts, 'day')}`,
      timeHHMM: `${getPart(timeParts, 'hour')}:${getPart(timeParts, 'minute')}`,
    };
  } catch {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return { date: `${y}-${m}-${d}`, timeHHMM: `${hh}:${mm}` };
  }
}

export type SnapshotSyncState = {
  status: 'idle' | 'syncing' | 'persisted' | 'no_cloud_storage' | 'error';
  backend?: string;
  lastSyncedAt?: string;
};

export function useRealtimeStore() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [data, setData] = useState<StoreData>({
    staff: [],
    pages: [],
    entries: [],
    telegramAutoConfig: DEFAULT_TELEGRAM_CONFIG,
  });
  const [teamUsers, setTeamUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [snapshotSyncState, setSnapshotSyncState] = useState<SnapshotSyncState>({
    status: 'idle',
  });

  const latestDataRef = useRef<StoreData>(data);
  const latestProfileRef = useRef<UserProfile | null>(profile);
  const latestUserRef = useRef<User | null>(firebaseUser);
  const schedulerBusyRef = useRef(false);
  const schedulerCooldownRef = useRef<{ key: string; until: number }>({
    key: '',
    until: 0,
  });
  const lastSyncedDigestRef = useRef<string>('');

  latestDataRef.current = data;
  latestProfileRef.current = profile;
  latestUserRef.current = firebaseUser;

  if (fatalError) {
    throw fatalError;
  }

  const triggerFatalFirestoreError = useCallback(
    (err: unknown, op: OperationType, path: string | null) => {
      try {
        handleFirestoreError(err, op, path);
      } catch (wrapped) {
        setFatalError(
          wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
        );
      }
    },
    [],
  );

  // 1. Auth & User Profile Bootstrap Listener
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setFirebaseUser(user);
      setAuthError(null);

      if (!user) {
        setProfile(null);
        setTeamUsers([]);
        setData({
          staff: [],
          pages: [],
          entries: [],
          telegramAutoConfig: DEFAULT_TELEGRAM_CONFIG,
        });
        setAuthReady(true);
        setLoading(false);
        return;
      }

      if (!user.emailVerified) {
        setAuthError('សូមប្រើគណនី Google ដែលបានផ្ទៀងផ្ទាត់អ៊ីមែលត្រឹមត្រូវ។');
        setProfile(null);
        setAuthReady(true);
        setLoading(false);
        return;
      }

      setLoading(true);
      const userDocPath = `users/${user.uid}`;
      const userRef = doc(db, 'users', user.uid);

      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const isBootstrapAdmin = user.email === BOOTSTRAP_ADMIN_EMAIL;
          const displayName =
            user.displayName?.trim().slice(0, 120) ||
            user.email?.split('@')[0]?.slice(0, 120) ||
            'អ្នកប្រើប្រាស់';
          await setDoc(userRef, {
            uid: user.uid,
            email: user.email ?? '',
            displayName,
            role: isBootstrapAdmin ? 'admin' : 'staff',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        triggerFatalFirestoreError(err, OperationType.WRITE, userDocPath);
        setAuthReady(true);
        setLoading(false);
        return;
      }

      unsubProfile = onSnapshot(
        userRef,
        (docSnap) => {
          if (docSnap.exists()) {
            const raw = docSnap.data();
            const resolvedRole: AppUserRole =
              raw.role === 'admin' || raw.role === 'manager' || raw.role === 'staff'
                ? raw.role
                : 'staff';
            setProfile({
              uid: String(raw.uid ?? user.uid),
              email: String(raw.email ?? user.email ?? ''),
              displayName: String(raw.displayName ?? user.displayName ?? 'User'),
              role:
                user.email === BOOTSTRAP_ADMIN_EMAIL ? 'admin' : resolvedRole,
              staffId:
                typeof raw.staffId === 'string' && raw.staffId
                  ? raw.staffId
                  : undefined,
              createdAt: timestampToIso(raw.createdAt),
              updatedAt: timestampToIso(raw.updatedAt),
            });
          }
          setAuthReady(true);
        },
        (err) => {
          triggerFatalFirestoreError(err, OperationType.GET, userDocPath);
        },
      );
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, [triggerFatalFirestoreError]);

  // 2. Real-Time Firestore Listeners Scoped Strictly by RBAC Role
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile) return;

    const uid = firebaseUser.uid;
    const isPrivileged = profile.role === 'admin' || profile.role === 'manager';

    let readyFlags = {
      staff: false,
      pages: false,
      entries: false,
    };
    const markReady = (key: keyof typeof readyFlags) => {
      readyFlags[key] = true;
      setLastSyncAt(new Date().toISOString());
      if (readyFlags.staff && readyFlags.pages && readyFlags.entries) {
        setLoading(false);
      }
    };

    const staffQuery = isPrivileged
      ? query(collection(db, 'staffMembers'), limit(100))
      : query(
          collection(db, 'staffMembers'),
          where('assignedUid', '==', uid),
          limit(50),
        );

    const pagesQuery = isPrivileged
      ? query(collection(db, 'salesPages'), limit(150))
      : query(
          collection(db, 'salesPages'),
          where('assignedUid', '==', uid),
          limit(100),
        );

    const entriesQuery = isPrivileged
      ? query(collection(db, 'dailyMetrics'), limit(250))
      : query(
          collection(db, 'dailyMetrics'),
          where('createdByUid', '==', uid),
          limit(200),
        );

    const unsubStaff = onSnapshot(
      staffQuery,
      (snap) => {
        const list: StaffMember[] = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: String(raw.id ?? d.id),
              name: String(raw.name ?? ''),
              role: String(raw.role ?? ''),
              phone: String(raw.phone ?? ''),
              status: (raw.status === 'off' ? 'off' : 'active') as
                | 'active'
                | 'off',
              assignedUid:
                typeof raw.assignedUid === 'string' ? raw.assignedUid : '',
              createdByUid:
                typeof raw.createdByUid === 'string' ? raw.createdByUid : '',
              createdAt: timestampToIso(raw.createdAt),
              updatedAt: timestampToIso(raw.updatedAt),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        setData((prev) => ({ ...prev, staff: list }));
        markReady('staff');
      },
      (err) => {
        triggerFatalFirestoreError(err, OperationType.LIST, 'staffMembers');
      },
    );

    const unsubPages = onSnapshot(
      pagesQuery,
      (snap) => {
        const list: SalesPage[] = snap.docs
          .map((d) => {
            const raw = d.data();
            const platform: PagePlatform =
              raw.platform === 'TikTok' ||
              raw.platform === 'Instagram' ||
              raw.platform === 'Telegram'
                ? raw.platform
                : 'Facebook';
            return {
              id: String(raw.id ?? d.id),
              name: String(raw.name ?? ''),
              platform,
              staffId: String(raw.staffId ?? ''),
              assignedUid:
                typeof raw.assignedUid === 'string' ? raw.assignedUid : '',
              category: String(raw.category ?? ''),
              isActive: raw.isActive !== false,
              createdByUid:
                typeof raw.createdByUid === 'string' ? raw.createdByUid : '',
              createdAt: timestampToIso(raw.createdAt),
              updatedAt: timestampToIso(raw.updatedAt),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        setData((prev) => ({ ...prev, pages: list }));
        markReady('pages');
      },
      (err) => {
        triggerFatalFirestoreError(err, OperationType.LIST, 'salesPages');
      },
    );

    const unsubEntries = onSnapshot(
      entriesQuery,
      (snap) => {
        const list: DailyPageMetric[] = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: String(raw.id ?? d.id),
              batchId: typeof raw.batchId === 'string' ? raw.batchId : undefined,
              date: String(raw.date ?? ''),
              staffId: String(raw.staffId ?? ''),
              pageId: String(raw.pageId ?? ''),
              createdByUid:
                typeof raw.createdByUid === 'string' ? raw.createdByUid : '',
              botAbandonedCount: sanitizeInt(raw.botAbandonedCount),
              customerRepliedCount: sanitizeInt(raw.customerRepliedCount),
              customerNoReplyCount: sanitizeInt(raw.customerNoReplyCount),
              staffSlowReplyCount: sanitizeInt(raw.staffSlowReplyCount),
              commentImagePostedCount: sanitizeInt(raw.commentImagePostedCount),
              commentImageNotPostedCount: sanitizeInt(
                raw.commentImageNotPostedCount,
              ),
              note: String(raw.note ?? ''),
              createdAt: timestampToIso(raw.createdAt),
              updatedAt: timestampToIso(raw.updatedAt),
            };
          })
          .sort((a, b) => {
            if (a.date !== b.date) return b.date.localeCompare(a.date);
            return b.updatedAt.localeCompare(a.updatedAt);
          });
        setData((prev) => ({ ...prev, entries: list }));
        markReady('entries');
      },
      (err) => {
        triggerFatalFirestoreError(err, OperationType.LIST, 'dailyMetrics');
      },
    );

    let unsubUsers: (() => void) | null = null;
    let unsubSettings: (() => void) | null = null;

    if (isPrivileged) {
      unsubUsers = onSnapshot(
        query(collection(db, 'users'), limit(100)),
        (snap) => {
          const usersList: UserProfile[] = snap.docs.map((d) => {
            const raw = d.data();
            const r: AppUserRole =
              raw.role === 'admin' ||
              raw.role === 'manager' ||
              raw.role === 'staff'
                ? raw.role
                : 'staff';
            return {
              uid: String(raw.uid ?? d.id),
              email: String(raw.email ?? ''),
              displayName: String(raw.displayName ?? 'User'),
              role: r,
              staffId:
                typeof raw.staffId === 'string' && raw.staffId
                  ? raw.staffId
                  : undefined,
              createdAt: timestampToIso(raw.createdAt),
              updatedAt: timestampToIso(raw.updatedAt),
            };
          });
          setTeamUsers(usersList);
        },
        (err) => {
          triggerFatalFirestoreError(err, OperationType.LIST, 'users');
        },
      );

      unsubSettings = onSnapshot(
        doc(db, 'appSettings', 'telegram_auto'),
        (docSnap) => {
          if (docSnap.exists()) {
            const raw = docSnap.data();
            setData((prev) => ({
              ...prev,
              telegramAutoConfig: {
                enabled: Boolean(raw.enabled),
                sendTime:
                  typeof raw.sendTime === 'string' ? raw.sendTime : '20:00',
                mode:
                  raw.mode === 'combined' || raw.mode === 'per_staff'
                    ? raw.mode
                    : 'per_staff',
                scale: raw.scale === 2 || raw.scale === 3 ? raw.scale : 3,
                sendOnSubmit: Boolean(raw.sendOnSubmit),
                skipIfEmpty: raw.skipIfEmpty !== false,
                lastSentDate:
                  typeof raw.lastSentDate === 'string'
                    ? raw.lastSentDate
                    : undefined,
                lastSentAt:
                  typeof raw.lastSentAt === 'string'
                    ? raw.lastSentAt
                    : undefined,
                lastSentSummary:
                  typeof raw.lastSentSummary === 'string'
                    ? raw.lastSentSummary
                    : undefined,
              },
            }));
          }
        },
        (err) => {
          triggerFatalFirestoreError(
            err,
            OperationType.GET,
            'appSettings/telegram_auto',
          );
        },
      );
    }

    return () => {
      unsubStaff();
      unsubPages();
      unsubEntries();
      if (unsubUsers) unsubUsers();
      if (unsubSettings) unsubSettings();
    };
  }, [authReady, firebaseUser, profile, triggerFatalFirestoreError]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('auth/unauthorized-domain')) {
        const host =
          typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          `Domain (${host || 'Vercel'}) មិនទាន់បានអនុញ្ញាតក្នុង Firebase Authentication ទេ។ សូមចូល Firebase Console -> Authentication -> Settings -> Authorized domains រួចចុច Add domain ដាក់ "${host || 'pageflow-kh.vercel.app'}"។`,
        );
      } else if (msg.includes('auth/popup-blocked')) {
        setAuthError(
          'Browser បានបិទ Pop-up ចូលគណនី Google។ សូមអនុញ្ញាត Pop-up ហើយសាកល្បងម្តងទៀត។',
        );
      } else if (msg.includes('auth/popup-closed-by-user')) {
        setAuthError('ការចូលគណនី Google ត្រូវបានបិទមុនពេលបញ្ចប់។');
      } else {
        setAuthError(msg || 'មិនអាចចូលប្រើដោយ Google បានទេ។');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const requireUid = () => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('សូមចូលប្រើជាមុនសិន។');
    return uid;
  };

  const createEntry = async (input: EntryInput): Promise<DailyPageMetric> => {
    const uid = requireUid();
    const id = makeShortId('ent');
    const batchId = makeShortId('bat');
    const docPath = `dailyMetrics/${id}`;
    try {
      await setDoc(doc(db, 'dailyMetrics', id), {
        id,
        batchId,
        date: input.date.slice(0, 10),
        staffId: input.staffId,
        pageId: input.pageId,
        createdByUid: uid,
        botAbandonedCount: sanitizeInt(input.botAbandonedCount),
        customerRepliedCount: sanitizeInt(input.customerRepliedCount),
        customerNoReplyCount: sanitizeInt(input.customerNoReplyCount),
        staffSlowReplyCount: sanitizeInt(input.staffSlowReplyCount),
        commentImagePostedCount: sanitizeInt(input.commentImagePostedCount),
        commentImageNotPostedCount: sanitizeInt(
          input.commentImageNotPostedCount,
        ),
        note: input.note.trim().slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const created: DailyPageMetric = {
        ...input,
        id,
        batchId,
        createdByUid: uid,
        updatedAt: new Date().toISOString(),
      };
      void fireAutoSendOnSubmit([created], created.date);
      return created;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, docPath);
    }
  };

  const createEntriesBatch = async (
    input: BatchEntryInput,
  ): Promise<DailyPageMetric[]> => {
    const uid = requireUid();
    const sharedBatchId = makeShortId('bat');
    const batch = writeBatch(db);
    const createdList: DailyPageMetric[] = [];
    const nowIso = new Date().toISOString();

    for (const item of input.items) {
      const id = makeShortId('ent');
      const ref = doc(db, 'dailyMetrics', id);
      batch.set(ref, {
        id,
        batchId: sharedBatchId,
        date: input.date.slice(0, 10),
        staffId: input.staffId,
        pageId: item.pageId,
        createdByUid: uid,
        botAbandonedCount: sanitizeInt(item.botAbandonedCount),
        customerRepliedCount: sanitizeInt(item.customerRepliedCount),
        customerNoReplyCount: sanitizeInt(item.customerNoReplyCount),
        staffSlowReplyCount: sanitizeInt(item.staffSlowReplyCount),
        commentImagePostedCount: sanitizeInt(item.commentImagePostedCount),
        commentImageNotPostedCount: sanitizeInt(
          item.commentImageNotPostedCount,
        ),
        note: item.note.trim().slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdList.push({
        id,
        batchId: sharedBatchId,
        date: input.date.slice(0, 10),
        staffId: input.staffId,
        pageId: item.pageId,
        createdByUid: uid,
        botAbandonedCount: sanitizeInt(item.botAbandonedCount),
        customerRepliedCount: sanitizeInt(item.customerRepliedCount),
        customerNoReplyCount: sanitizeInt(item.customerNoReplyCount),
        staffSlowReplyCount: sanitizeInt(item.staffSlowReplyCount),
        commentImagePostedCount: sanitizeInt(item.commentImagePostedCount),
        commentImageNotPostedCount: sanitizeInt(
          item.commentImageNotPostedCount,
        ),
        note: item.note.trim().slice(0, 500),
        updatedAt: nowIso,
      });
    }

    try {
      await batch.commit();
      if (createdList.length > 0) {
        void fireAutoSendOnSubmit(createdList, input.date.slice(0, 10));
      }
      return createdList;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'dailyMetrics');
    }
  };

  const updateEntry = async (
    id: string,
    patch: Partial<EntryInput>,
  ): Promise<DailyPageMetric> => {
    const existing = data.entries.find((e) => e.id === id);
    const isPrivileged =
      profile?.role === 'admin' || profile?.role === 'manager';
    const docPath = `dailyMetrics/${id}`;
    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };

    if (patch.date !== undefined) updatePayload.date = patch.date.slice(0, 10);
    if (isPrivileged && patch.staffId !== undefined) {
      updatePayload.staffId = patch.staffId;
    }
    if (isPrivileged && patch.pageId !== undefined) {
      updatePayload.pageId = patch.pageId;
    }
    if (patch.botAbandonedCount !== undefined) {
      updatePayload.botAbandonedCount = sanitizeInt(patch.botAbandonedCount);
    }
    if (patch.customerRepliedCount !== undefined) {
      updatePayload.customerRepliedCount = sanitizeInt(
        patch.customerRepliedCount,
      );
    }
    if (patch.customerNoReplyCount !== undefined) {
      updatePayload.customerNoReplyCount = sanitizeInt(
        patch.customerNoReplyCount,
      );
    }
    if (patch.staffSlowReplyCount !== undefined) {
      updatePayload.staffSlowReplyCount = sanitizeInt(
        patch.staffSlowReplyCount,
      );
    }
    if (patch.commentImagePostedCount !== undefined) {
      updatePayload.commentImagePostedCount = sanitizeInt(
        patch.commentImagePostedCount,
      );
    }
    if (patch.commentImageNotPostedCount !== undefined) {
      updatePayload.commentImageNotPostedCount = sanitizeInt(
        patch.commentImageNotPostedCount,
      );
    }
    if (patch.note !== undefined) {
      updatePayload.note = patch.note.trim().slice(0, 500);
    }

    try {
      await updateDoc(doc(db, 'dailyMetrics', id), updatePayload);
      return {
        ...(existing ?? {
          id,
          date: formatTodayDate(),
          staffId: '',
          pageId: '',
          botAbandonedCount: 0,
          customerRepliedCount: 0,
          customerNoReplyCount: 0,
          staffSlowReplyCount: 0,
          commentImagePostedCount: 0,
          commentImageNotPostedCount: 0,
          note: '',
        }),
        ...patch,
        id,
        updatedAt: new Date().toISOString(),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  };

  const deleteEntry = async (id: string): Promise<void> => {
    const docPath = `dailyMetrics/${id}`;
    try {
      await deleteDoc(doc(db, 'dailyMetrics', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  const createStaff = async (input: StaffInput): Promise<StaffMember> => {
    const uid = requireUid();
    const id = makeShortId('stf');
    const docPath = `staffMembers/${id}`;
    const payload = {
      id,
      name: input.name.trim().slice(0, 100),
      role: input.role.trim().slice(0, 120) || 'បុគ្គលិកលក់',
      phone: input.phone.trim().slice(0, 40),
      status: input.status === 'off' ? ('off' as const) : ('active' as const),
      assignedUid: input.assignedUid?.trim() ?? '',
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'staffMembers', id), payload);
      return {
        id,
        name: payload.name,
        role: payload.role,
        phone: payload.phone,
        status: payload.status,
        assignedUid: payload.assignedUid,
        createdByUid: uid,
        createdAt: new Date().toISOString(),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, docPath);
    }
  };

  const updateStaff = async (
    id: string,
    patch: Partial<StaffInput>,
  ): Promise<StaffMember> => {
    const existing = data.staff.find((s) => s.id === id);
    const docPath = `staffMembers/${id}`;
    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.name !== undefined) {
      updatePayload.name = patch.name.trim().slice(0, 100);
    }
    if (patch.role !== undefined) {
      updatePayload.role = patch.role.trim().slice(0, 120);
    }
    if (patch.phone !== undefined) {
      updatePayload.phone = patch.phone.trim().slice(0, 40);
    }
    if (patch.status !== undefined) {
      updatePayload.status = patch.status === 'off' ? 'off' : 'active';
    }
    if (patch.assignedUid !== undefined) {
      updatePayload.assignedUid = patch.assignedUid.trim();
    }

    try {
      await updateDoc(doc(db, 'staffMembers', id), updatePayload);
      return {
        ...(existing ?? {
          id,
          name: '',
          role: '',
          phone: '',
          status: 'active',
          createdAt: new Date().toISOString(),
        }),
        ...patch,
        id,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  };

  const deleteStaff = async (id: string): Promise<void> => {
    try {
      await deleteDoc(doc(db, 'staffMembers', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `staffMembers/${id}`);
    }
  };

  const createPage = async (input: PageInput): Promise<SalesPage> => {
    const uid = requireUid();
    const id = makeShortId('pg');
    const docPath = `salesPages/${id}`;
    const staffOwnerUid =
      input.assignedUid ??
      data.staff.find((s) => s.id === input.staffId)?.assignedUid ??
      '';
    const payload = {
      id,
      name: input.name.trim().slice(0, 120),
      platform: input.platform,
      staffId: input.staffId,
      assignedUid: staffOwnerUid,
      category: input.category.trim().slice(0, 120),
      isActive: input.isActive !== false,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'salesPages', id), payload);
      return {
        id,
        name: payload.name,
        platform: payload.platform,
        staffId: payload.staffId,
        assignedUid: payload.assignedUid,
        category: payload.category,
        isActive: payload.isActive,
        createdByUid: uid,
        createdAt: new Date().toISOString(),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, docPath);
    }
  };

  const updatePage = async (
    id: string,
    patch: Partial<PageInput>,
  ): Promise<SalesPage> => {
    const existing = data.pages.find((p) => p.id === id);
    const docPath = `salesPages/${id}`;
    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.name !== undefined) {
      updatePayload.name = patch.name.trim().slice(0, 120);
    }
    if (patch.platform !== undefined) {
      updatePayload.platform = patch.platform;
    }
    if (patch.staffId !== undefined) {
      updatePayload.staffId = patch.staffId;
      updatePayload.assignedUid =
        data.staff.find((s) => s.id === patch.staffId)?.assignedUid ?? '';
    }
    if (patch.assignedUid !== undefined) {
      updatePayload.assignedUid = patch.assignedUid.trim();
    }
    if (patch.category !== undefined) {
      updatePayload.category = patch.category.trim().slice(0, 120);
    }
    if (patch.isActive !== undefined) {
      updatePayload.isActive = Boolean(patch.isActive);
    }

    try {
      await updateDoc(doc(db, 'salesPages', id), updatePayload);
      return {
        ...(existing ?? {
          id,
          name: '',
          platform: 'Facebook',
          staffId: '',
          category: '',
          isActive: true,
          createdAt: new Date().toISOString(),
        }),
        ...patch,
        id,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  };

  const deletePage = async (id: string): Promise<void> => {
    try {
      await deleteDoc(doc(db, 'salesPages', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `salesPages/${id}`);
    }
  };

  // Admin-only RBAC user role + staff linkage update
  const updateUserRoleAndStaff = async (
    targetUid: string,
    role: AppUserRole,
    staffId?: string,
  ): Promise<void> => {
    requireUid();
    const targetUser = teamUsers.find((u) => u.uid === targetUid);
    const batch = writeBatch(db);
    const cleanStaffId = staffId?.trim() ?? '';

    batch.update(doc(db, 'users', targetUid), {
      role,
      staffId: cleanStaffId,
      updatedAt: serverTimestamp(),
    });

    if (targetUser?.staffId && targetUser.staffId !== cleanStaffId) {
      batch.update(doc(db, 'staffMembers', targetUser.staffId), {
        assignedUid: '',
        updatedAt: serverTimestamp(),
      });
      for (const pg of data.pages.filter(
        (p) => p.staffId === targetUser.staffId,
      )) {
        batch.update(doc(db, 'salesPages', pg.id), {
          assignedUid: '',
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (cleanStaffId) {
      batch.update(doc(db, 'staffMembers', cleanStaffId), {
        assignedUid: targetUid,
        updatedAt: serverTimestamp(),
      });
      for (const pg of data.pages.filter((p) => p.staffId === cleanStaffId)) {
        batch.update(doc(db, 'salesPages', pg.id), {
          assignedUid: targetUid,
          updatedAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
    }
  };

  // Explicit 1-click initial demo seeding for Admin (<= 10 docs, sequential batches for FK checks)
  const seedInitialDemoData = async (): Promise<void> => {
    const uid = requireUid();
    if (profile?.role !== 'admin') {
      throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលអាចបញ្ចូលទិន្នន័យគំរូបាន។');
    }

    const today = formatTodayDate();
    const staffBatch = writeBatch(db);
    const sampleStaff = [
      {
        id: 'stf_sokha',
        name: 'សុខា រស្មី',
        role: 'អ្នកគ្រប់គ្រង Page ជាន់ខ្ពស់',
        phone: '012 889 341',
        status: 'active' as const,
      },
      {
        id: 'stf_dara',
        name: 'ចាន់ ដារ៉ា',
        role: 'បុគ្គលិកឆ្លើយឆាត',
        phone: '096 441 290',
        status: 'active' as const,
      },
      {
        id: 'stf_vanna',
        name: 'កញ្ញា វណ្ណា',
        role: 'បុគ្គលិកប្រឹក្សាអតិថិជន',
        phone: '077 512 908',
        status: 'active' as const,
      },
    ];

    for (const s of sampleStaff) {
      staffBatch.set(doc(db, 'staffMembers', s.id), {
        ...s,
        assignedUid: '',
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await staffBatch.commit();

    const pagesBatch = writeBatch(db);
    const samplePages = [
      {
        id: 'pg_skincare',
        name: 'Aura Beauty Cambodia',
        platform: 'Facebook' as const,
        staffId: 'stf_sokha',
        category: 'គ្រឿងសម្អាង និងថែរក្សាស្បែក',
      },
      {
        id: 'pg_skincare_tt',
        name: 'Aura Beauty Official Shop',
        platform: 'TikTok' as const,
        staffId: 'stf_sokha',
        category: 'គ្រឿងសម្អាង និងថែរក្សាស្បែក',
      },
      {
        id: 'pg_gadget',
        name: 'Khmart Tech & Gadget',
        platform: 'Facebook' as const,
        staffId: 'stf_dara',
        category: 'គ្រឿងអេឡិចត្រូនិច',
      },
      {
        id: 'pg_fashion',
        name: 'Mekong Style Boutique',
        platform: 'Facebook' as const,
        staffId: 'stf_vanna',
        category: 'សម្លៀកបំពាក់ និងកាបូប',
      },
    ];

    for (const p of samplePages) {
      pagesBatch.set(doc(db, 'salesPages', p.id), {
        ...p,
        assignedUid: '',
        isActive: true,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await pagesBatch.commit();

    const metricsBatch = writeBatch(db);
    const sampleMetrics = [
      {
        id: `ent_${today}_pg_skincare`,
        batchId: `bat_${today}_stf_sokha`,
        staffId: 'stf_sokha',
        pageId: 'pg_skincare',
        botAbandonedCount: 14,
        customerRepliedCount: 46,
        customerNoReplyCount: 9,
        staffSlowReplyCount: 2,
        commentImagePostedCount: 12,
        commentImageNotPostedCount: 1,
        note: 'មានអតិថិជនសួរឈុតសេរ៉ូមច្រើននៅពេលល្ងាច',
      },
      {
        id: `ent_${today}_pg_skincare_tt`,
        batchId: `bat_${today}_stf_sokha`,
        staffId: 'stf_sokha',
        pageId: 'pg_skincare_tt',
        botAbandonedCount: 9,
        customerRepliedCount: 31,
        customerNoReplyCount: 7,
        staffSlowReplyCount: 1,
        commentImagePostedCount: 8,
        commentImageNotPostedCount: 2,
        note: 'Live ពេលថ្ងៃត្រង់ទទួលបានឆាតច្រើន',
      },
      {
        id: `ent_${today}_pg_gadget`,
        batchId: `bat_${today}_stf_dara`,
        staffId: 'stf_dara',
        pageId: 'pg_gadget',
        botAbandonedCount: 18,
        customerRepliedCount: 38,
        customerNoReplyCount: 13,
        staffSlowReplyCount: 5,
        commentImagePostedCount: 7,
        commentImageNotPostedCount: 4,
        note: 'ត្រូវបន្ថែមល្បឿនតបឆាតម៉ោង 12:00-14:00',
      },
    ];

    for (const m of sampleMetrics) {
      metricsBatch.set(doc(db, 'dailyMetrics', m.id), {
        ...m,
        date: today,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await metricsBatch.commit();
  };

  const updateTelegramAutoConfig = async (
    patch: Partial<TelegramAutoScheduleConfig>,
  ): Promise<TelegramAutoScheduleConfig> => {
    const uid = requireUid();
    const current = data.telegramAutoConfig ?? DEFAULT_TELEGRAM_CONFIG;
    const isReschedulingFutureTimeToday =
      typeof patch.sendTime === 'string' &&
      patch.sendTime !== current.sendTime &&
      patch.sendTime > getCambodiaNowClient().timeHHMM;

    const next: TelegramAutoScheduleConfig = {
      enabled:
        typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
      sendTime:
        typeof patch.sendTime === 'string' &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(patch.sendTime)
          ? patch.sendTime
          : current.sendTime,
      mode:
        patch.mode === 'combined' || patch.mode === 'per_staff'
          ? patch.mode
          : current.mode,
      scale: patch.scale === 2 || patch.scale === 3 ? patch.scale : current.scale,
      sendOnSubmit:
        typeof patch.sendOnSubmit === 'boolean'
          ? patch.sendOnSubmit
          : current.sendOnSubmit,
      skipIfEmpty:
        typeof patch.skipIfEmpty === 'boolean'
          ? patch.skipIfEmpty
          : current.skipIfEmpty,
      lastSentDate: isReschedulingFutureTimeToday
        ? ''
        : (patch.lastSentDate ?? current.lastSentDate),
      lastSentAt: patch.lastSentAt ?? current.lastSentAt,
      lastSentSummary: patch.lastSentSummary ?? current.lastSentSummary,
    };

    try {
      const writePayload: Record<string, unknown> = {
        enabled: next.enabled,
        sendTime: next.sendTime,
        mode: next.mode,
        scale: next.scale,
        sendOnSubmit: next.sendOnSubmit,
        skipIfEmpty: next.skipIfEmpty,
        updatedByUid: uid,
        updatedAt: serverTimestamp(),
      };
      if (next.lastSentDate !== undefined) {
        writePayload.lastSentDate = next.lastSentDate.slice(0, 20);
      }
      if (next.lastSentAt !== undefined) {
        writePayload.lastSentAt = next.lastSentAt.slice(0, 40);
      }
      if (next.lastSentSummary !== undefined) {
        writePayload.lastSentSummary = next.lastSentSummary.slice(0, 300);
      }

      await setDoc(doc(db, 'appSettings', 'telegram_auto'), writePayload);
      return next;
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        'appSettings/telegram_auto',
      );
    }
  };

  const triggerTelegramAutoSend = async (options?: {
    date?: string;
    mode?: TelegramAutoMode;
    scale?: 2 | 3;
  }): Promise<{
    ok: boolean;
    sentCount: number;
    date: string;
    summary: string;
    config: TelegramAutoScheduleConfig;
  }> => {
    const res = await fetch('/api/telegram/auto-send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(options ?? {}),
        storeSnapshot: {
          staff: data.staff,
          pages: data.pages,
          entries: data.entries,
        },
      }),
    });
    const body = (await res.json()) as {
      ok: boolean;
      sentCount: number;
      date: string;
      summary: string;
      error?: string;
      config?: TelegramAutoScheduleConfig;
    };
    if (!res.ok) {
      throw new Error(
        body.error || body.summary || 'ការផ្ញើស្វ័យប្រវត្តិបរាជ័យ។',
      );
    }
    const nextConfig: TelegramAutoScheduleConfig = {
      ...(data.telegramAutoConfig ?? DEFAULT_TELEGRAM_CONFIG),
      ...(body.config ?? {}),
      lastSentAt: new Date().toISOString(),
      lastSentSummary: body.summary,
    };
    if (profile?.role === 'admin') {
      await updateTelegramAutoConfig({
        lastSentAt: nextConfig.lastSentAt,
        lastSentSummary: nextConfig.lastSentSummary,
      }).catch(() => undefined);
    }
    return {
      ok: body.ok,
      sentCount: body.sentCount,
      date: body.date,
      summary: body.summary,
      config: nextConfig,
    };
  };

  const persistTelegramMetaSilent = useCallback(
    async (patch: Partial<TelegramAutoScheduleConfig>) => {
      if (latestProfileRef.current?.role !== 'admin') return;
      const uid = auth.currentUser?.uid;
      if (!uid) return;
      const current =
        latestDataRef.current.telegramAutoConfig ?? DEFAULT_TELEGRAM_CONFIG;
      const writePayload: Record<string, unknown> = {
        enabled: patch.enabled ?? current.enabled,
        sendTime: patch.sendTime ?? current.sendTime,
        mode: patch.mode ?? current.mode,
        scale: patch.scale ?? current.scale,
        sendOnSubmit: patch.sendOnSubmit ?? current.sendOnSubmit,
        skipIfEmpty: patch.skipIfEmpty ?? current.skipIfEmpty,
        updatedByUid: uid,
        updatedAt: serverTimestamp(),
      };
      const nextDate = patch.lastSentDate ?? current.lastSentDate;
      const nextAt = patch.lastSentAt ?? current.lastSentAt;
      const nextSummary = patch.lastSentSummary ?? current.lastSentSummary;
      if (nextDate !== undefined) {
        writePayload.lastSentDate = nextDate.slice(0, 20);
      }
      if (nextAt !== undefined) {
        writePayload.lastSentAt = nextAt.slice(0, 40);
      }
      if (nextSummary !== undefined) {
        writePayload.lastSentSummary = nextSummary.slice(0, 300);
      }
      await setDoc(doc(db, 'appSettings', 'telegram_auto'), writePayload).catch(
        () => undefined,
      );
    },
    [],
  );

  const fireAutoSendOnSubmit = useCallback(
    async (submittedEntries: DailyPageMetric[], entryDate: string) => {
      const cfg = latestDataRef.current.telegramAutoConfig;
      if (!cfg?.sendOnSubmit || submittedEntries.length === 0) return;

      try {
        const res = await fetch('/api/telegram/auto-send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date: entryDate,
            mode: 'per_staff',
            scale: cfg.scale,
            storeSnapshot: {
              staff: latestDataRef.current.staff,
              pages: latestDataRef.current.pages,
              entries: submittedEntries,
            },
          }),
        });
        const body = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          summary?: string;
          error?: string;
        };
        const summary = res.ok
          ? body.summary || `ផ្ញើ PNG ស្វ័យប្រវត្តិក្រោយរក្សាទុក Form Card (${entryDate})`
          : `បរាជ័យពេលផ្ញើស្វ័យប្រវត្តិ៖ ${body.error || 'Telegram error'}`;
        await persistTelegramMetaSilent({
          lastSentAt: new Date().toISOString(),
          lastSentSummary: summary,
        });
      } catch {
        // Non-blocking background send
      }
    },
    [persistTelegramMetaSilent],
  );

  const syncSnapshotNow = useCallback(
    async (overrideStore?: StoreData): Promise<{
      persisted: boolean;
      backend?: string;
    }> => {
      const user = latestUserRef.current;
      const prof = latestProfileRef.current;
      if (
        !user ||
        !prof ||
        (prof.role !== 'admin' && prof.role !== 'manager')
      ) {
        return { persisted: false };
      }

      const payload = overrideStore ?? latestDataRef.current;
      setSnapshotSyncState((prev) => ({ ...prev, status: 'syncing' }));
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/telegram/sync-snapshot', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(payload),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          persisted?: boolean;
          backend?: string;
        };
        if (!res.ok) {
          setSnapshotSyncState({ status: 'error' });
          return { persisted: false };
        }
        const nowIso = new Date().toISOString();
        setSnapshotSyncState({
          status: json.persisted ? 'persisted' : 'no_cloud_storage',
          backend: json.backend,
          lastSyncedAt: nowIso,
        });
        return {
          persisted: Boolean(json.persisted),
          backend: json.backend,
        };
      } catch {
        setSnapshotSyncState({ status: 'error' });
        return { persisted: false };
      }
    },
    [],
  );

  // 3. Automatic Snapshot Sync to Vercel/Server whenever Admin/Manager data changes
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile || loading) return;
    if (profile.role !== 'admin' && profile.role !== 'manager') return;

    const digest = JSON.stringify({
      staffCount: data.staff.length,
      pagesCount: data.pages.length,
      entriesCount: data.entries.length,
      latestEntry: data.entries[0]?.updatedAt ?? '',
      latestPage: data.pages[0]?.id ?? '',
      latestStaff: data.staff[0]?.id ?? '',
      cfg: data.telegramAutoConfig,
    });

    if (digest === lastSyncedDigestRef.current) return;

    const timer = window.setTimeout(() => {
      lastSyncedDigestRef.current = digest;
      void syncSnapshotNow(data);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [authReady, firebaseUser, profile, loading, data, syncSnapshotNow]);

  // 4. Browser-Open Admin Scheduler (fires automatically at configured Cambodia sendTime)
  useEffect(() => {
    if (!authReady || !firebaseUser || loading) return;
    if (profile?.role !== 'admin') return;
    const cfg = data.telegramAutoConfig;
    if (!cfg?.enabled) return;

    // Reset failure cooldown whenever schedule settings change
    schedulerCooldownRef.current = { key: '', until: 0 };

    const checkAndRunScheduledSend = async () => {
      if (schedulerBusyRef.current) return;
      const liveData = latestDataRef.current;
      const liveCfg = liveData.telegramAutoConfig;
      if (!liveCfg?.enabled) return;

      const { date: todayKh, timeHHMM } = getCambodiaNowClient();
      if (liveCfg.lastSentDate === todayKh) return;
      if (timeHHMM < liveCfg.sendTime) return;

      const attemptKey = `${todayKh}_${liveCfg.sendTime}`;
      if (
        schedulerCooldownRef.current.key === attemptKey &&
        Date.now() < schedulerCooldownRef.current.until
      ) {
        return;
      }

      schedulerBusyRef.current = true;
      try {
        const hasTodayEntries = liveData.entries.some((e) => e.date === todayKh);
        if (!hasTodayEntries) {
          const emptySummary = liveCfg.skipIfEmpty
            ? `រំលងការផ្ញើស្វ័យប្រវត្តិ (${todayKh})៖ មិនទាន់មានទិន្នន័យ`
            : `មិនមានទិន្នន័យសម្រាប់ថ្ងៃ ${todayKh} ដើម្បីផ្ញើស្វ័យប្រវត្តិទេ`;
          await persistTelegramMetaSilent({
            lastSentDate: todayKh,
            lastSentAt: new Date().toISOString(),
            lastSentSummary: emptySummary,
          });
          return;
        }

        const res = await fetch('/api/telegram/auto-send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date: todayKh,
            mode: liveCfg.mode,
            scale: liveCfg.scale,
            storeSnapshot: {
              staff: liveData.staff,
              pages: liveData.pages,
              entries: liveData.entries,
            },
          }),
        });
        const body = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          summary?: string;
          error?: string;
        };

        if (!res.ok || !body.ok) {
          schedulerCooldownRef.current = {
            key: attemptKey,
            until: Date.now() + 120_000,
          };
          const errMsg = body.error || body.summary || 'ការផ្ញើស្វ័យប្រវត្តិបរាជ័យ។';
          await persistTelegramMetaSilent({
            lastSentAt: new Date().toISOString(),
            lastSentSummary: `បរាជ័យ (${todayKh})៖ ${errMsg}`,
          });
          return;
        }

        const successSummary =
          body.summary ||
          `បានផ្ញើ PNG (${liveCfg.scale}x) ដោយស្វ័យប្រវត្តិសម្រាប់ថ្ងៃ ${todayKh} ដោយជោគជ័យ`;
        await persistTelegramMetaSilent({
          lastSentDate: todayKh,
          lastSentAt: new Date().toISOString(),
          lastSentSummary: successSummary,
        });
      } catch {
        schedulerCooldownRef.current = {
          key: attemptKey,
          until: Date.now() + 120_000,
        };
      } finally {
        schedulerBusyRef.current = false;
      }
    };

    void checkAndRunScheduledSend();
    const intervalId = window.setInterval(() => {
      void checkAndRunScheduledSend();
    }, 15_000);

    return () => window.clearInterval(intervalId);
  }, [
    authReady,
    firebaseUser,
    loading,
    profile?.role,
    data.telegramAutoConfig?.enabled,
    data.telegramAutoConfig?.sendTime,
    data.telegramAutoConfig?.mode,
    data.telegramAutoConfig?.scale,
    data.telegramAutoConfig?.skipIfEmpty,
    data.telegramAutoConfig?.lastSentDate,
    persistTelegramMetaSilent,
  ]);

  return {
    authReady,
    firebaseUser,
    profile,
    authBusy,
    authError,
    signIn: handleSignIn,
    signOut: handleSignOut,
    data,
    teamUsers,
    loading,
    error,
    wsConnected: Boolean(authReady && firebaseUser && profile),
    lastSyncAt,
    snapshotSyncState,
    syncSnapshotNow,
    refresh: async () => {
      setError(null);
    },
    createEntry,
    createEntriesBatch,
    updateEntry,
    deleteEntry,
    createStaff,
    updateStaff,
    deleteStaff,
    createPage,
    updatePage,
    deletePage,
    updateUserRoleAndStaff,
    seedInitialDemoData,
    updateTelegramAutoConfig,
    triggerTelegramAutoSend,
  };
}
