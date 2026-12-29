import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isAdminUser } from '../config/authUtils';
import { wmApi } from '../services/wmApi';

export default function EmployeesView() {
  const { user } = useAuth();
  const isAdmin = isAdminUser(user);
  const [employees, setEmployees] = useState([]);

  useEffect(() => {
    wmApi.getWorkspace().then((ws) => setEmployees(ws?.employees || [])).catch(() => {});
  }, []);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Employees &amp; Roles</h1>
          <p className="text-xs text-slate-500">Live from your existing PostgreSQL (pgAdmin) users table</p>
        </div>
        {isAdmin && (
          <Link to="/admin/users" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100">
            Manage Users <ExternalLink size={12} />
          </Link>
        )}
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
            <tr><th className="py-2.5 px-4">Employee Name</th><th className="py-2.5 px-3">Department</th><th className="py-2.5 px-3">Warehouse Role</th><th className="py-2.5 px-3">Email</th><th className="py-2.5 px-4 text-right">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {employees.map((e) => (
              <tr key={e.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-4 font-bold text-slate-900">{e.name}</td>
                <td className="py-2.5 px-3 text-slate-600">{e.department}</td>
                <td className="py-2.5 px-3 font-semibold text-blue-700">{e.role}</td>
                <td className="py-2.5 px-3 text-slate-500">{e.email}</td>
                <td className="py-2.5 px-4 text-right font-semibold text-emerald-700">{e.active ? 'Active' : 'Inactive'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
