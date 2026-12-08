import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, AlertTriangle, Send, Lock, Globe, X } from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { isKevalUser } from '../../../config/authUtils';

const DEPT_LABEL_MAP = {
  marketing: 'Marketing',
  design: 'Electrical Design',
  mechanical: 'Mechanical Design',
  purchase: 'Procurement',
  production: 'Production & QC & Dispatch',
  dispatch: 'Dispatch',
  qc: 'QC',
  admin: 'Admin'
};

function formatDeptLabel(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return DEPT_LABEL_MAP[key] || (raw ? String(raw) : 'Department');
}

function formatCommentTime(iso) {
  if (!iso) return 'Just now';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Just now';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function CommentItemCard({ c }) {
  const sender = c.senderName || c.author || 'User';
  const isPrivate = String(c.visibility || 'public').toLowerCase() === 'private';

  return (
    <div className="rounded-lg border border-slate-200/80 bg-[#F8FAFC] p-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0 text-[11px]">
          <span className="font-bold text-slate-900 truncate">From: {sender}</span>
          {c.receiverName && (
            <span className="font-semibold text-[#0000AA] truncate">
              → To: {c.receiverName}
            </span>
          )}
        </div>
        {isPrivate ? (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 text-[10px] font-bold shrink-0">
            <Lock size={9} />
            <span>Private</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-slate-500 text-[10px] font-semibold shrink-0">
            <Globe size={9} />
            <span>Public</span>
          </span>
        )}
      </div>

      <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
        {c.message}
      </p>

      <p className="text-[11px] text-slate-500 font-medium">
        {formatDeptLabel(c.department)} comment · {formatCommentTime(c.createdAt)}
      </p>
    </div>
  );
}

export default function ClarificationCommentsCard({
  jobId,
  activeDeptKey,
  onCommentAdded
}) {
  const { user } = useAuth();
  const isKeval = isKevalUser(user);

  const [clarifications, setClarifications] = useState([]);
  const [comments, setComments] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [receiverValue, setReceiverValue] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [submitting, setSubmitting] = useState(false);
  const [viewAllOpen, setViewAllOpen] = useState(false);

  const fetchComments = async () => {
    if (!jobId) return;
    try {
      const res = await api.get(`/jobs/${jobId}/comments`);
      setClarifications(Array.isArray(res.data?.clarifications) ? res.data.clarifications : []);
      setComments(Array.isArray(res.data?.comments) ? res.data.comments : []);
    } catch (err) {
      console.error('Failed to load clarification & comments:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchComments();
  }, [jobId]);

  useEffect(() => {
    if (!isKeval) return;
    let cancelled = false;
    api
      .get('/users')
      .then((res) => {
        if (!cancelled && Array.isArray(res.data)) {
          setUsersList(res.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isKeval]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || submitting) return;

    let selectedReceiver = null;
    if (isKeval && receiverValue) {
      selectedReceiver = usersList.find(
        (u) => String(u.id ?? u.username ?? u.name) === String(receiverValue)
      );
    }

    try {
      setSubmitting(true);
      await api.post(`/jobs/${jobId}/comments`, {
        message: trimmed,
        department: activeDeptKey || undefined,
        type: 'comment',
        ...(isKeval
          ? {
              visibility,
              receiverId: selectedReceiver?.id || null,
              receiverName: selectedReceiver?.name || selectedReceiver?.username || null
            }
          : {})
      });
      setMessage('');
      if (isKeval) {
        setReceiverValue('');
        setVisibility('public');
      }
      await fetchComments();
      if (onCommentAdded) onCommentAdded();
    } catch (err) {
      alert('Failed to add comment: ' + (err.response?.data?.detail || err.message));
    } finally {
      setSubmitting(false);
    }
  };

  const totalCount = clarifications.length + comments.length;
  const recentComments = comments.slice(0, 3);

  return (
    <div className="bg-white rounded-xl border border-[#DCE4F2] shadow-2xs p-4 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare size={15} className="text-[#0000AA] shrink-0" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 truncate">
            Clarification &amp; Comments
          </h3>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EEF4FF] text-[#0000AA] border border-[#0000AA]/20 shrink-0">
            {totalCount} {totalCount === 1 ? 'Comment' : 'Comments'}
          </span>
        </div>
        {totalCount > 0 && (
          <button
            type="button"
            onClick={() => setViewAllOpen(true)}
            className="text-[11px] font-bold text-[#0000AA] hover:underline shrink-0 cursor-pointer"
          >
            View All
          </button>
        )}
      </div>

      {/* Clarification Required Section */}
      {clarifications.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
            <AlertTriangle size={12} className="text-amber-600 shrink-0" />
            <span>Clarification Required</span>
          </div>
          {clarifications.slice(0, 2).map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 space-y-1"
            >
              <p className="text-xs text-slate-800 font-medium leading-relaxed whitespace-pre-wrap">
                {item.message}
              </p>
              <p className="text-[11px] font-semibold text-amber-800">
                Requested by {item.senderName ? `${item.senderName} · ` : ''}{formatDeptLabel(item.department)}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Comments Feed */}
      <div className="space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Comments
        </div>
        {loading ? (
          <p className="text-[11px] text-slate-400 py-1">Loading comments...</p>
        ) : recentComments.length === 0 ? (
          <p className="text-[11px] text-slate-400 py-1">No comments yet.</p>
        ) : (
          <div className="space-y-2 max-h-[220px] overflow-y-auto pr-0.5">
            {recentComments.map((c) => (
              <CommentItemCard key={c.id} c={c} />
            ))}
          </div>
        )}
      </div>

      {/* Add Comment Form */}
      <form onSubmit={handleSubmit} className="space-y-2 pt-2 border-t border-slate-100">
        {isKeval && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
            <div className="sm:col-span-7 flex items-center gap-1.5 bg-[#F4F7FC] border border-[#DCE4F2] rounded-lg px-2 h-8">
              <span className="text-[11px] font-bold text-slate-600 shrink-0">To :</span>
              <select
                value={receiverValue}
                onChange={(e) => setReceiverValue(e.target.value)}
                className="w-full bg-transparent text-[11px] font-semibold text-slate-800 focus:outline-none cursor-pointer truncate"
              >
                <option value="">All Team (Public)</option>
                {usersList.map((u) => {
                  const key = String(u.id ?? u.username ?? u.name);
                  const deptText = Array.isArray(u.departments) && u.departments.length > 0
                    ? ` (${u.departments.join(', ')})`
                    : '';
                  return (
                    <option key={key} value={key}>
                      {u.name || u.username}{deptText}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="sm:col-span-5 flex items-center rounded-lg border border-[#DCE4F2] bg-[#F4F7FC] p-0.5 h-8">
              {[
                { key: 'public', label: 'Public', Icon: Globe },
                { key: 'private', label: 'Private', Icon: Lock }
              ].map((opt) => {
                const Icon = opt.Icon;
                const active = visibility === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setVisibility(opt.key)}
                    className={`flex-1 h-full rounded-md text-[10.5px] font-bold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      active
                        ? opt.key === 'private'
                          ? 'bg-amber-600 text-white'
                          : 'bg-[#0000AA] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon size={10} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <textarea
          rows={2}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Write a clarification or comment..."
          className="w-full px-3 py-2 bg-slate-50 border border-[#DCE4F2] rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0000AA] focus:border-[#0000AA] resize-none"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || !message.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0000AA] hover:bg-[#000088] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            <Send size={12} />
            <span>{submitting ? 'Adding...' : 'Add Comment'}</span>
          </button>
        </div>
      </form>

      {/* View All Clarification & Comments Modal */}
      {viewAllOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setViewAllOpen(false)}
          >
            <div
              className="bg-white rounded-2xl border border-[#DCE4F2] shadow-xl max-w-xl w-full max-h-[82vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquare size={15} className="text-[#0000AA]" />
                  <h4 className="text-sm font-bold text-slate-900">
                    All Clarifications &amp; Comments ({totalCount})
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setViewAllOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-4 space-y-3 overflow-y-auto">
                {clarifications.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                      <AlertTriangle size={12} className="text-amber-600" />
                      <span>Clarifications ({clarifications.length})</span>
                    </div>
                    {clarifications.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-1"
                      >
                        <p className="text-xs text-slate-800 font-medium leading-relaxed whitespace-pre-wrap">
                          {item.message}
                        </p>
                        <p className="text-[11px] font-semibold text-amber-800">
                          Requested by {item.senderName ? `${item.senderName} · ` : ''}{formatDeptLabel(item.department)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Comments ({comments.length})
                  </div>
                  {comments.length === 0 ? (
                    <p className="text-xs text-slate-400">No comments yet.</p>
                  ) : (
                    comments.map((c) => <CommentItemCard key={c.id} c={c} />)
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
