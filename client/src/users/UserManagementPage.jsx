import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { isKevalUser } from '../config/authUtils';
import { normalizeDepartmentKey } from '../config/workflowConfig';
import {
  Users, UserPlus, Search, X, CheckCircle2, AlertCircle,
  Eye, EyeOff, Loader2, Check, Pencil, Trash2, Mail, Download, GitBranch
} from 'lucide-react';
import { exportRowsToExcel } from '../utils/excelExport';
import DepartmentsWorkflowTab from './DepartmentsWorkflowTab';
import {
  ROLE_PLAIN_SCREENS,
  USER_PERMISSION_ITEMS,
  resolvePermissionsForUser,
} from './departmentWorkflowConfig';

const ITEMS_PER_PAGE = 12;

export default function UserManagementPage() {
  const { user: currentUser } = useAuth();
  const canManageUsers = isKevalUser(currentUser);

  const [searchParams, setSearchParams] = useSearchParams();
  const [usersList, setUsersList] = useState([]);
  const [departmentsList, setDepartmentsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [warehouseFilter, setWarehouseFilter] = useState('all');
  const [activeView, setActiveView] = useState('users'); // 'users' | 'workflow'
  const [overrideNote, setOverrideNote] = useState('');
  const rawDeptParam = searchParams.get('department');
  const deptFilter = rawDeptParam ? normalizeDepartmentKey(rawDeptParam) : 'all';

  const setDeptFilter = (nextDept) => {
    const clean = !nextDept || nextDept === 'all' ? 'all' : normalizeDepartmentKey(nextDept);
    const next = new URLSearchParams(searchParams);
    if (clean === 'all') {
      next.delete('department');
    } else {
      next.set('department', clean);
    }
    setSearchParams(next, { replace: true });
  };

  // Password visibility map: { [uniqueKey]: boolean }
  const [showPasswordMap, setShowPasswordMap] = useState({});

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);

  // Add / Edit user modal state
  const [addUserModalOpen, setAddUserModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState(null);
  const [submittingUser, setSubmittingUser] = useState(false);
  const [userSuccessMessage, setUserSuccessMessage] = useState('');
  const [userErrorMessage, setUserErrorMessage] = useState('');

  // Add / Edit user modal form fields
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserDepts, setNewUserDepts] = useState(['marketing']);
  const [newUserRole, setNewUserRole] = useState('user');
  const [newUserWarehouseRole, setNewUserWarehouseRole] = useState('Auto');
  const [newUserPermissions, setNewUserPermissions] = useState(() => resolvePermissionsForUser('user', {}));
  const [newUserCreateAccount, setNewUserCreateAccount] = useState(true);
  const [newUserPassword, setNewUserPassword] = useState('password123');
  const [showModalPassword, setShowModalPassword] = useState(false);

  // Dynamic department lookup map & options from PostgreSQL (/api/departments)
  const AVAILABLE_DEPTS_OPTIONS = useMemo(() => {
    return (departmentsList || []).map((d) => ({
      key: d.key,
      label: d.name,
      tabLabel: d.name
    }));
  }, [departmentsList]);

  const DEPT_DISPLAY_NAMES = useMemo(() => {
    const map = {};
    (departmentsList || []).forEach((d) => {
      if (d?.key) map[String(d.key).toLowerCase()] = d.name || d.key;
    });
    return map;
  }, [departmentsList]);

  // Fetch users and departments dynamically from backend
  const fetchUsers = async () => {
    try {
      setLoading(true);
      const [usersRes, deptsRes] = await Promise.allSettled([
        api.get('/users'),
        api.get('/departments')
      ]);
      if (usersRes.status === 'fulfilled') {
        setUsersList(Array.isArray(usersRes.value.data) ? usersRes.value.data : []);
      }
      if (deptsRes.status === 'fulfilled') {
        setDepartmentsList(Array.isArray(deptsRes.value.data) ? deptsRes.value.data : []);
      }
    } catch (err) {
      console.error('Failed to load users:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  // Department counts
  const deptUserCounts = useMemo(() => {
    const counts = { total: usersList.length };
    AVAILABLE_DEPTS_OPTIONS.forEach(d => { counts[normalizeDepartmentKey(d.key)] = 0; });
    usersList.forEach(u => {
      (u.departments || []).forEach(dept => {
        const clean = normalizeDepartmentKey(dept);
        if (counts[clean] !== undefined) counts[clean]++;
      });
    });
    return counts;
  }, [usersList, AVAILABLE_DEPTS_OPTIONS]);

  // Filtered users
  const filteredUsers = useMemo(() => {
    return usersList.filter(u => {
      const q = searchTerm.toLowerCase().trim();
      const nameMatch =
        !q ||
        (u.name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.departments || []).some(d => {
          const dk = String(d || '').toLowerCase();
          return dk.includes(q) || (DEPT_DISPLAY_NAMES[dk] || '').toLowerCase().includes(q);
        });
      const deptMatch =
        deptFilter === 'all' ||
        (u.departments || []).some(d => normalizeDepartmentKey(d) === deptFilter);
      const roleMatch =
        roleFilter === 'all' ||
        String(u.role || 'user').toLowerCase() === roleFilter;
      const whMatch =
        warehouseFilter === 'all' ||
        String(u.warehouseRole || 'Management') === warehouseFilter;
      return nameMatch && deptMatch && roleMatch && whMatch;
    });
  }, [usersList, searchTerm, deptFilter, roleFilter, warehouseFilter, DEPT_DISPLAY_NAMES]);

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, deptFilter, roleFilter, warehouseFilter]);

  // Pagination calculations
  const totalPages = Math.ceil(filteredUsers.length / ITEMS_PER_PAGE) || 1;

  const paginatedUsers = useMemo(() => {
    const startIdx = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredUsers.slice(startIdx, startIdx + ITEMS_PER_PAGE);
  }, [filteredUsers, currentPage]);

  // Generate page numbers to show
  const visiblePageNumbers = useMemo(() => {
    const pages = [];
    const maxVisible = 5;
    let start = Math.max(1, currentPage - 2);
    let end = Math.min(totalPages, start + maxVisible - 1);
    if (end - start < maxVisible - 1) {
      start = Math.max(1, end - maxVisible + 1);
    }
    for (let p = start; p <= end; p++) {
      pages.push(p);
    }
    return pages;
  }, [currentPage, totalPages]);

  // Toggle password visibility for a card
  const togglePassword = (uniqueKey) => {
    setShowPasswordMap(prev => ({
      ...prev,
      [uniqueKey]: !prev[uniqueKey]
    }));
  };

  // Open modal in create mode
  const handleOpenCreate = () => {
    setEditingUserId(null);
    setNewUserName('');
    setNewUserEmail('');
    setNewUserDepts(['marketing']);
    setNewUserRole('user');
    setNewUserWarehouseRole('Auto');
    setNewUserPermissions(resolvePermissionsForUser('user', {}));
    setOverrideNote('');
    setNewUserPassword('password123');
    setNewUserCreateAccount(true);
    setUserErrorMessage('');
    setAddUserModalOpen(true);
  };

  // Open modal in edit mode (reuses existing form!)
  const handleOpenEdit = (user) => {
    setEditingUserId(user.id);
    setNewUserName(user.name || user.username || '');
    setNewUserEmail(user.email || '');
    const cleanJobDepts = (user.departments || []).filter(
      (d) => !['warehouse 1', 'wh1', 'w1', 'warehouse 2', 'wh2', 'w2'].includes(String(d || '').toLowerCase())
    );
    const nextRole = (user.role || 'user').toLowerCase();
    setNewUserDepts(cleanJobDepts.length > 0 ? cleanJobDepts : ['marketing']);
    setNewUserRole(nextRole);
    setNewUserWarehouseRole(user.accessProfile?.warehouseRole || 'Auto');
    setNewUserPermissions(
      user.permissions && typeof user.permissions === 'object'
        ? { ...resolvePermissionsForUser(nextRole, user.accessProfile), ...user.permissions }
        : resolvePermissionsForUser(nextRole, user.accessProfile)
    );
    setOverrideNote(user.accessProfile?.note || '');
    setNewUserPassword(user.password || 'password123');
    setNewUserCreateAccount(true);
    setUserErrorMessage('');
    setAddUserModalOpen(true);
  };

  // Quick card-wise On/Off toggle handler (Keval Sir only)
  const handleQuickTogglePermission = async (user, permKey) => {
    if (!canManageUsers) return;
    const basePerms = user.permissions || resolvePermissionsForUser(user.role, user.accessProfile);
    const nextPerms = { ...basePerms, [permKey]: !basePerms[permKey] };
    const prevList = [...usersList];
    setUsersList((prev) =>
      prev.map((u) =>
        u.id === user.id
          ? {
              ...u,
              permissions: nextPerms,
              accessProfile: { ...(u.accessProfile || {}), permissions: nextPerms },
            }
          : u
      )
    );
    try {
      await api.put(`/users/${user.id}`, {
        accessProfile: {
          ...(user.accessProfile || {}),
          permissions: nextPerms,
        },
      });
      await fetchUsers();
      setUserSuccessMessage(`Updated access for '${user.name || user.username}'.`);
      setTimeout(() => setUserSuccessMessage(''), 3000);
    } catch (err) {
      setUsersList(prevList);
      setUserErrorMessage(err.response?.data?.detail || 'Failed to update permission.');
    }
  };

  // Delete user handler
  const handleDeleteUser = async (user) => {
    const confirmName = user.name || user.username || 'this user';
    if (!window.confirm(`Are you sure you want to delete '${confirmName}' from PostgreSQL?`)) {
      return;
    }
    const prevList = [...usersList];
    setUsersList(prev => prev.filter(u => u.id !== user.id));
    try {
      await api.delete(`/users/${user.id}`);
      setUserSuccessMessage(`User '${confirmName}' successfully deleted from PostgreSQL!`);
      setTimeout(() => setUserSuccessMessage(''), 5000);
    } catch (err) {
      console.error('Failed to delete user:', err);
      setUsersList(prevList);
      setUserErrorMessage(err.response?.data?.detail || `Failed to delete user '${confirmName}'`);
    }
  };

  // Submit Handler: Add or Edit User
  const handleAddUserSubmit = async (e) => {
    e.preventDefault();
    const cleanName = newUserName.trim();
    if (!cleanName) {
      setUserErrorMessage('Please enter a valid user or engineer name.');
      return;
    }
    if (newUserDepts.length === 0) {
      setUserErrorMessage('Please select at least one department.');
      return;
    }

    // EDIT MODE
    if (editingUserId) {
      try {
        setSubmittingUser(true);
        const res = await api.put(`/users/${editingUserId}`, {
          name: cleanName,
          email: newUserEmail.trim(),
          departments: newUserDepts,
          role: newUserRole,
          warehouseRole: newUserWarehouseRole,
          accessProfile: {
            note: overrideNote.trim(),
            permissions: newUserPermissions,
          },
          password: newUserPassword || 'password123'
        });
        const updated = res.data?.user;
        if (updated) {
          await fetchUsers();
        }
        setAddUserModalOpen(false);
        setEditingUserId(null);
        setUserSuccessMessage(`User '${cleanName}' updated successfully in PostgreSQL!`);
        setTimeout(() => setUserSuccessMessage(''), 5000);
      } catch (err) {
        console.error('Failed to update user in PostgreSQL:', err);
        setUserErrorMessage(err.response?.data?.detail || 'Failed to update user in PostgreSQL. Please try again.');
      } finally {
        setSubmittingUser(false);
      }
      return;
    }

    // CREATE MODE
    const tempKey = `optimistic_${Date.now()}`;
    const optimisticUser = {
      id: tempKey,
      externalId: tempKey,
      name: cleanName,
      username: cleanName,
      email: newUserEmail.trim(),
      departments: [...newUserDepts],
      role: newUserRole === 'admin' ? 'Admin' : 'User',
      password: newUserPassword || 'password123',
      userType: newUserCreateAccount ? 'account' : 'user',
      uniqueKey: tempKey,
      isOptimistic: true
    };

    // 1. Optimistic UI update: Insert immediately at the top
    setUsersList(prev => [optimisticUser, ...prev]);
    setAddUserModalOpen(false);
    setUserErrorMessage('');
    setUserSuccessMessage(`User '${cleanName}' added (Syncing with PostgreSQL...)`);

    // Reset inputs
    setNewUserName('');
    setNewUserEmail('');
    setNewUserDepts(['marketing']);
    setNewUserRole('user');
    setNewUserPassword('password123');
    setNewUserCreateAccount(true);

    // 2. Perform background API call
    try {
      setSubmittingUser(true);
      const res = await api.post('/users', {
        name: cleanName,
        email: newUserEmail.trim() || undefined,
        departments: newUserDepts,
        role: newUserRole,
        warehouseRole: newUserWarehouseRole === 'Auto' ? undefined : newUserWarehouseRole,
        accessProfile: {
          ...(overrideNote.trim() ? { note: overrideNote.trim() } : {}),
          permissions: newUserPermissions,
        },
        createAccount: newUserCreateAccount,
        password: newUserPassword || 'password123'
      });

      const confirmedUser = res.data?.user;
      if (confirmedUser) {
        await fetchUsers();
      }
      setUserSuccessMessage(`User '${cleanName}' successfully saved in PostgreSQL!`);
      setTimeout(() => setUserSuccessMessage(''), 5000);
    } catch (err) {
      console.error('Failed to save user in PostgreSQL:', err);
      // Rollback optimistic item on failure
      setUsersList(prev => prev.filter(u => u.uniqueKey !== tempKey));
      setUserSuccessMessage('');
      setUserErrorMessage(err.response?.data?.detail || 'Failed to save user in PostgreSQL. Please try again.');
    } finally {
      setSubmittingUser(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-12">
      {/* Header Banner */}
      <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-[#C8102E] shadow-2xs shrink-0">
            <Users size={22} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Job Planning Users & Team Management
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Direct user assignment, credentials, and departmental permissions
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[7px] border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveView('users')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] cursor-pointer transition-colors ${
                activeView === 'users' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Users size={13} /> Users Directory
            </button>
            <button
              type="button"
              onClick={() => setActiveView('workflow')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] cursor-pointer transition-colors ${
                activeView === 'workflow' ? 'bg-white text-[#C8102E] shadow-2xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <GitBranch size={13} /> Departments &amp; Workflow
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                filteredUsers.map((u) => ({
                  Name: u.name || u.username || '',
                  Email: u.email || '',
                  Departments: (u.departments || []).map((d) => DEPT_DISPLAY_NAMES[String(d).toLowerCase()] || d).join(', '),
                  Role: u.role || 'User',
                  WarehouseAccess: u.warehouseRole || 'Management',
                  AccessScope: `${u.accessSummary?.scopePercent ?? 0}% (${u.accessSummary?.level || u.role || 'User'})`,
                  Type: u.userType || 'user',
                })),
                'Users_List.xlsx',
                'Users'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[7px] border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
          >
            <Download size={14} /> Export Users
          </button>

          {canManageUsers && (
            <button
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-2 bg-[#C8102E] hover:bg-[#9E0B22] text-white font-semibold px-4 py-2 rounded-[7px] text-xs shadow-xs hover:shadow transition-all shrink-0 cursor-pointer"
            >
              <UserPlus size={15} />
              <span>+ Add User to Job Planning</span>
            </button>
          )}
        </div>
      </div>

      {/* Notifications */}
      {userSuccessMessage && (
        <div className="bg-emerald-50 border border-emerald-200 px-4 py-3 rounded-[7px] flex items-center justify-between text-emerald-800 text-xs font-semibold animate-in fade-in duration-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span>{userSuccessMessage}</span>
          </div>
          <button onClick={() => setUserSuccessMessage('')} className="text-emerald-600 hover:text-emerald-800 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {userErrorMessage && (
        <div className="bg-rose-50 border border-rose-200 px-4 py-3 rounded-[7px] flex items-center justify-between text-rose-800 text-xs font-semibold animate-in fade-in duration-200">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span>{userErrorMessage}</span>
          </div>
          <button onClick={() => setUserErrorMessage('')} className="text-rose-600 hover:text-rose-800 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {activeView === 'workflow' && (
        <DepartmentsWorkflowTab
          usersList={usersList}
          canManageUsers={canManageUsers}
          onEditUser={handleOpenEdit}
          onFilterByDept={(deptKey) => {
            setDeptFilter(deptKey);
            setActiveView('users');
          }}
          onAddUserForDept={(deptKey) => {
            handleOpenCreate();
            setNewUserDepts([deptKey]);
          }}
        />
      )}

      {/* Roster Controls: Search & Department Tabs */}
      {activeView === 'users' && (
      <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 max-w-lg">
          <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name, @username, or department..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-[36px] pl-9 pr-8 text-xs bg-white border border-slate-300 rounded-[7px] focus:outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E] font-medium text-slate-800"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-[36px] px-2.5 rounded-[7px] border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-[#C8102E]"
          >
            <option value="all">All Roles</option>
            <option value="user">User</option>
            <option value="executive">Executive</option>
            <option value="admin">Admin</option>
          </select>
          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="h-[36px] px-2.5 rounded-[7px] border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-[#C8102E]"
          >
            <option value="all">All Warehouse Access</option>
            <option value="Warehouse Admin">Warehouse Admin</option>
            <option value="Warehouse 1 User">Warehouse 1 User</option>
            <option value="Warehouse 2 User">Warehouse 2 User</option>
            <option value="Management">Management (Read-Only)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pb-1 sm:pb-0">
          <button
            onClick={() => setDeptFilter('all')}
            className={`px-3 py-1.5 rounded-[7px] text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
              deptFilter === 'all'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            All ({deptUserCounts.total})
          </button>
          {AVAILABLE_DEPTS_OPTIONS.map(d => {
            const normKey = normalizeDepartmentKey(d.key);
            return (
              <button
                key={d.key}
                onClick={() => setDeptFilter(normKey)}
                className={`px-2.5 py-1.5 rounded-[7px] text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
                  deptFilter === normKey
                    ? 'bg-[#C8102E] text-white shadow-2xs'
                    : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {d.tabLabel || d.label} ({deptUserCounts[normKey] || 0})
              </button>
            );
          })}
        </div>
      </div>

      {/* Responsive Cards Grid */}
      {loading ? (
        <div className="bg-white rounded-[9px] border border-slate-200 p-12 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
          <Loader2 size={16} className="animate-spin text-[#C8102E]" />
          <span>Loading Job Planning team members...</span>
        </div>
      ) : paginatedUsers.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {paginatedUsers.map((user, idx) => {
            const depts = user.departments || [];
            const initial = (user.name || user.username || 'U').charAt(0).toUpperCase();
            const isRevealed = Boolean(showPasswordMap[user.uniqueKey]);
            const formattedDepts = depts.length > 0
              ? depts.map(d => DEPT_DISPLAY_NAMES[d.toLowerCase()] || d).join(', ')
              : 'Unassigned';

            // Distinct globally unique key to eliminate React duplicate key warnings
            const safeKey = user.uniqueKey || `${user.userType || 'u'}_${user.id}_${user.username || idx}`;

            return (
              <div
                key={safeKey}
                className="bg-white rounded-[9px] border border-slate-200 p-4 shadow-2xs hover:shadow-xs hover:border-[#C8102E]/50 transition-all flex flex-col justify-between"
              >
                <div>
                  {/* Top: Avatar, Name, @username */}
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#C8102E] to-[#9E0B22] text-white flex items-center justify-center font-bold text-sm shadow-2xs shrink-0">
                      {initial}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold text-slate-900 truncate">
                        {user.name}
                      </h3>
                      <p className="text-xs text-slate-400 truncate">
                        @{user.username || user.name}
                      </p>
                      {user.email && (
                        <p className="text-[11px] text-[#C8102E] font-medium truncate inline-flex items-center gap-1 max-w-full" title={user.email}>
                          <Mail size={10} className="shrink-0" />
                          <span className="truncate">{user.email}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Department, Role & Password Details */}
                  <div className="space-y-1.5 pt-2.5 border-t border-slate-100 text-xs">
                    <div className="flex items-baseline gap-1 text-slate-600">
                      <span className="font-semibold text-slate-500 shrink-0">Department:</span>
                      <span className="font-medium text-slate-800 truncate" title={formattedDepts}>
                        {formattedDepts}
                      </span>
                    </div>

                    <div className="flex items-baseline gap-1 text-slate-600">
                      <span className="font-semibold text-slate-500 shrink-0">Role:</span>
                      <span className="font-medium text-slate-800">
                        {user.role || 'User'}
                      </span>
                      {user.isOptimistic && (
                        <span className="ml-2 px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 animate-pulse">
                          Syncing...
                        </span>
                      )}
                    </div>

                    {/* User-Wise Access Scope */}
                    <div className="pt-1.5 mt-1 border-t border-slate-100 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-500">Access Scope:</span>
                        <span className="font-mono font-bold text-slate-800 tabular-nums">
                          {user.accessSummary?.scopePercent ?? (String(user.role || '').toLowerCase() === 'admin' ? 90 : 35)}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            (user.accessSummary?.scopePercent ?? 0) >= 90 ? 'bg-[#C8102E]' : 'bg-blue-600'
                          }`}
                          style={{ width: `${user.accessSummary?.scopePercent ?? (String(user.role || '').toLowerCase() === 'admin' ? 90 : 35)}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                          {user.warehouseRole || 'Management'}
                        </span>
                        {user.accessProfile?.note && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-medium truncate max-w-full" title={user.accessProfile.note}>
                            {user.accessProfile.note}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Card-Wise 7 Access Toggles */}
                    {(() => {
                      const cardPerms = user.permissions || resolvePermissionsForUser(user.role, user.accessProfile);
                      const enabledCnt = USER_PERMISSION_ITEMS.filter((it) => cardPerms[it.key]).length;
                      const isKevalCard = String(user.name || user.username || '').toLowerCase().includes('keval');
                      return (
                        <div className="pt-2 mt-1.5 border-t border-slate-100 space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500">
                            <span>Permissions</span>
                            <span className="font-mono text-slate-700">{enabledCnt}/{USER_PERMISSION_ITEMS.length} ON</span>
                          </div>
                          <div className="space-y-1">
                            {USER_PERMISSION_ITEMS.map((item) => {
                              const on = Boolean(cardPerms[item.key]);
                              return (
                                <div key={item.key} className="flex items-center justify-between gap-2 text-[10px]">
                                  <span className="text-slate-600 truncate" title={item.label}>{item.label}</span>
                                  {canManageUsers && !isKevalCard && !user.isOptimistic ? (
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={on}
                                      onClick={() => handleQuickTogglePermission(user, item.key)}
                                      className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                        on ? 'bg-emerald-600' : 'bg-slate-300'
                                      }`}
                                      title={`${item.label}: ${on ? 'ON' : 'OFF'}`}
                                    >
                                      <span
                                        className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                                          on ? 'translate-x-3.5' : 'translate-x-0.5'
                                        }`}
                                      />
                                    </button>
                                  ) : (
                                    <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold shrink-0 ${
                                      on ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-400'
                                    }`}>
                                      {on ? 'ON' : 'OFF'}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Password Field inside Department and Role section */}
                    <div className="flex items-center gap-1 text-slate-600 pt-0.5">
                      <span className="font-semibold text-slate-500 shrink-0">Password:</span>
                      <span className="font-mono text-xs font-bold text-slate-800 bg-slate-50 px-2 py-0.5 rounded-[5px] border border-slate-200 select-all truncate">
                        {isRevealed ? (user.password || 'password123') : '••••••••'}
                      </span>
                      <button
                        type="button"
                        onClick={() => togglePassword(user.uniqueKey)}
                        className="p-1 text-slate-400 hover:text-[#C8102E] rounded hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                        title={isRevealed ? "Hide password" : "Show real password from PostgreSQL"}
                      >
                        {isRevealed ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Bottom Action Row: Delete & Edit Pencil (Keval V Shah only) */}
                {canManageUsers && (
                  <div className="mt-4 pt-2.5 border-t border-slate-100 flex items-center justify-end text-xs">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(user)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        title={`Delete ${user.name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(user)}
                        className="p-1.5 text-slate-400 hover:text-[#C8102E] hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        title={`Edit ${user.name}`}
                      >
                        <Pencil size={15} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-[9px] border border-slate-200 p-12 text-center text-slate-400 text-xs">
          No team members found matching your search.
        </div>
      )}

      {/* Pagination Controls */}
      {filteredUsers.length > 0 && (
        <div className="bg-white rounded-[9px] border border-slate-200 p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <span className="text-slate-500 font-medium">
            Showing <strong>{(currentPage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, filteredUsers.length)}</strong> of <strong>{filteredUsers.length}</strong> users • Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong>
          </span>

          <div className="flex items-center gap-1.5">
            {/* First Button */}
            <button
              onClick={() => setCurrentPage(1)}
              disabled={currentPage === 1}
              className="px-3 py-1.5 rounded-[7px] font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              First
            </button>

            {/* Numbered Page Buttons */}
            {visiblePageNumbers.map(pageNum => (
              <button
                key={pageNum}
                onClick={() => setCurrentPage(pageNum)}
                className={`min-w-[32px] h-[32px] px-2 rounded-[7px] font-semibold text-xs transition-colors cursor-pointer ${
                  currentPage === pageNum
                    ? 'bg-[#C8102E] text-white shadow-2xs'
                    : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {pageNum}
              </button>
            ))}

            {/* Last Button */}
            <button
              onClick={() => setCurrentPage(totalPages)}
              disabled={currentPage === totalPages || totalPages === 0}
              className="px-3 py-1.5 rounded-[7px] font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              Last
            </button>
          </div>
        </div>
      )}
      </>
      )}

      {/* Add / Edit User Modal (Keval V Shah only) */}
      {canManageUsers && addUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-[#C8102E] text-white">
                  {editingUserId ? <Pencil size={16} /> : <UserPlus size={16} />}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {editingUserId ? 'Edit User Details' : 'Add User to Job Planning'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {editingUserId
                      ? 'Directly updates record in PostgreSQL tables'
                      : 'Directly adds record to PostgreSQL tables'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddUserModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/50 transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleAddUserSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-3.5">
              <div>
                <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                  Full Name / Engineer Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ramesh Patel"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  className="w-full h-[38px] px-3 rounded-[7px] border border-slate-300 text-xs font-semibold text-slate-800 outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                  Email ID (for Email Login)
                </label>
                <input
                  type="email"
                  placeholder="e.g. jay@swatiswitchgears.com"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  className="w-full h-[38px] px-3 rounded-[7px] border border-slate-300 text-xs font-medium text-slate-800 outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                  Departments <span className="text-red-600">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-[7px]">
                  {AVAILABLE_DEPTS_OPTIONS.map(dept => {
                    const checked = newUserDepts.includes(dept.key);
                    return (
                      <label key={dept.key} className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setNewUserDepts(prev => [...prev, dept.key]);
                            } else {
                              setNewUserDepts(prev => prev.filter(d => d !== dept.key));
                            }
                          }}
                          className="rounded border-slate-300 text-[#C8102E] focus:ring-[#C8102E]"
                        />
                        <span>{dept.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    System Role
                  </label>
                  <select
                    value={newUserRole}
                    onChange={(e) => {
                      const nextR = e.target.value;
                      setNewUserRole(nextR);
                      setNewUserPermissions(resolvePermissionsForUser(nextR, {}));
                    }}
                    className="w-full h-[38px] px-3 rounded-[7px] border border-slate-300 text-xs font-semibold text-slate-800 outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E] bg-white cursor-pointer"
                  >
                    <option value="user">User</option>
                    <option value="admin">Administrator</option>
                    <option value="executive">Executive</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    Password <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showModalPassword ? 'text' : 'password'}
                      required
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      className="w-full h-[38px] pl-3 pr-8 rounded-[7px] border border-slate-300 text-xs font-semibold text-slate-800 outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E] font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowModalPassword(!showModalPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showModalPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                  Warehouse &amp; Map Access
                </label>
                <select
                  value={newUserWarehouseRole}
                  onChange={(e) => setNewUserWarehouseRole(e.target.value)}
                  className="w-full h-[38px] px-3 rounded-[7px] border border-slate-300 text-xs font-semibold text-slate-800 outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E] bg-white cursor-pointer"
                >
                  <option value="Auto">Auto (Derived from System Role &amp; Departments)</option>
                  <option value="Warehouse Admin">Warehouse Admin (Full + Edit Map Locations)</option>
                  <option value="Warehouse 1 User">Warehouse 1 User (Main Store + Send Handovers)</option>
                  <option value="Warehouse 2 User">Warehouse 2 User (Production + Confirm Receipt)</option>
                  <option value="Management">Management (View Only)</option>
                </select>
              </div>

              </div>

              <div className="space-y-3.5">
                {/* User Access Controls (On / Off Switches) */}
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">User Access Controls (On / Off)</span>
                  <button
                    type="button"
                    onClick={() => setNewUserPermissions(resolvePermissionsForUser(newUserRole, {}))}
                    className="text-[10px] font-bold text-[#C8102E] hover:underline cursor-pointer"
                  >
                    Reset to Role Default
                  </button>
                </div>
                <div className="space-y-1.5">
                  {USER_PERMISSION_ITEMS.map((item) => {
                    const on = Boolean(newUserPermissions[item.key]);
                    return (
                      <div key={item.key} className="flex items-center justify-between gap-2 bg-white rounded border border-slate-200 px-2.5 py-1.5">
                        <span className="text-slate-700 font-medium">{item.label}</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          onClick={() => setNewUserPermissions((prev) => ({ ...prev, [item.key]: !on }))}
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            on ? 'bg-emerald-600' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                              on ? 'translate-x-4.5' : 'translate-x-0.5'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {(ROLE_PLAIN_SCREENS[newUserRole] || ROLE_PLAIN_SCREENS.user).map((scr) => (
                    <span
                      key={scr}
                      className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600 font-semibold text-[10px]"
                    >
                      {scr}
                    </span>
                  ))}
                </div>
                <input
                  type="text"
                  value={overrideNote}
                  onChange={(e) => setOverrideNote(e.target.value)}
                  placeholder="Optional override note (special warehouse, screen, or approval exception)..."
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-[11px] focus:outline-none focus:border-[#C8102E]"
                />
              </div>
              </div>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 shrink-0 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setAddUserModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-[7px] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingUser}
                  className="px-5 py-2 bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-semibold rounded-[7px] shadow-xs disabled:opacity-50 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  {submittingUser ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>{submittingUser ? 'Saving...' : (editingUserId ? 'Save Changes' : 'Add User')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
