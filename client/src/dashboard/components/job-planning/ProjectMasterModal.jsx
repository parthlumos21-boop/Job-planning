import React, { useState, useEffect } from 'react';
import { X, Save, Loader2, FolderPlus } from 'lucide-react';
import api from '../../../services/api';
import SearchableCreatableSelect from '../../../components/common/SearchableCreatableSelect';
import SearchableUserSelect from '../../../jobs/SearchableUserSelect';
import useMasterOptions, { clearMasterOptionsCache } from '../../../hooks/useMasterOptions';

const INITIAL_FORM = {
  jobNo: '',
  panelName: '',
  qty: '1',
  typeOfIndustries: '',
  projectName: '',
  clientName: '',
  typeOfPanel: '',
  complexity: 'medium',
  priority: 'normal',
  responsibleEnggName: '',
  assignedEngineerId: '',
  poDate: '',
  dataGivenToDesign: '',
  poNo: '',
  contactPerson: '',
  contactNumber: '',
  deliveryPeriod: '',
  deliveryDate: '',
  transportation: '',
  packing: '',
  deliveryAddress: '',
  inspectionCallRequired: '',
  inspectionCallDate: '',
  marketingRemarks: '',
  projectDescription: '',
  projectStartDate: '',
  projectEndDate: '',
  projectStatus: 'Active'
};

export default function ProjectMasterModal({
  isOpen,
  onClose,
  initialProject = null,
  initialJob = null,
  onSaved
}) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const {
    panels: PANEL_NAME_OPTIONS,
    industries: INDUSTRY_OPTIONS,
    customers: CUSTOMER_NAME_OPTIONS,
    panelTypes: PANEL_TYPE_OPTIONS,
    transports: TRANSPORT_OPTIONS,
    packingTypes: PACKING_OPTIONS
  } = useMasterOptions();

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    const today = new Date().toISOString().split('T')[0];
    if (initialProject || initialJob) {
      const mkt = initialJob?.fields?.marketing || initialJob?.allDepartmentsData?.marketing || {};
      setForm({
        jobNo: initialJob?.jobNo ? String(initialJob.jobNo).replace(/#/g, '') : '',
        panelName: initialJob?.panelName || '',
        qty: String(initialJob?.qty || initialJob?.quantity || '1'),
        typeOfIndustries: initialJob?.typeOfIndustries || '',
        projectName: initialProject?.name || initialJob?.projectName || '',
        clientName: initialJob?.clientName || '',
        typeOfPanel: initialJob?.typeOfPanel || '',
        complexity: initialJob?.complexity || 'medium',
        priority: initialJob?.priority || 'normal',
        responsibleEnggName: initialJob?.responsibleEnggName || '',
        assignedEngineerId: initialJob?.assignedEngineerId || '',
        poDate: (initialJob?.poDate || '').slice(0, 10),
        dataGivenToDesign: (initialJob?.dataGivenToDesign || '').slice(0, 10),
        poNo: initialJob?.poNo || '',
        contactPerson: initialJob?.contactPerson || '',
        contactNumber: mkt['Contact Number'] || initialJob?.contactNumber || '',
        deliveryPeriod: initialJob?.deliveryPeriod || '',
        deliveryDate: (initialJob?.deliveryDate || '').slice(0, 10),
        transportation: mkt['Transportation'] || '',
        packing: mkt['Packing'] || '',
        deliveryAddress: initialJob?.deliveryAddress || '',
        inspectionCallRequired: mkt['Inspection Call Required'] || '',
        inspectionCallDate: (mkt['Inspection Call date'] || '').slice(0, 10),
        marketingRemarks: mkt['Marketing Remarks'] || '',
        projectDescription: initialProject?.description || '',
        projectStartDate: initialProject?.startDate || '',
        projectEndDate: initialProject?.endDate || '',
        projectStatus: initialProject?.status || 'Active'
      });
    } else {
      setForm({
        ...INITIAL_FORM,
        poDate: today,
        dataGivenToDesign: today
      });
    }
  }, [isOpen, initialProject, initialJob]);

  if (!isOpen) return null;

  const setField = (key, val) => setForm((prev) => ({ ...prev, [key]: val }));

  const isEditProject = Boolean(initialProject);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.projectName.trim()) {
      setError('Project Name is required.');
      return;
    }
    if (!isEditProject && !initialJob) {
      if (!form.jobNo.trim()) {
        setError('Job Number is required.');
        return;
      }
      if (!form.panelName.trim()) {
        setError('Panel Name (Name of Panel) is required.');
        return;
      }
      if (!form.typeOfIndustries.trim()) {
        setError('Industry Type is required.');
        return;
      }
      if (!form.responsibleEnggName.trim()) {
        setError('Responsible Engineer is required.');
        return;
      }
    }

    setSaving(true);
    setError('');
    try {
      const projectPayload = {
        name: form.projectName.trim(),
        description: form.projectDescription.trim(),
        startDate: form.projectStartDate,
        endDate: form.projectEndDate,
        status: form.projectStatus || 'Active',
        isEdit: Boolean(initialProject)
      };
      await api.post('/jobs/projects', projectPayload);

      const marketingFields = {
        'Contact Number': form.contactNumber,
        Transportation: form.transportation,
        Packing: form.packing,
        'Inspection Call Required': form.inspectionCallRequired,
        'Inspection Call date': form.inspectionCallDate,
        'Marketing Remarks': form.marketingRemarks
      };

      let savedJob = initialJob;
      if (!isEditProject && initialJob?.id) {
        const coreUpdates = [
          ['panelName', form.panelName],
          ['qty', form.qty],
          ['typeOfIndustries', form.typeOfIndustries],
          ['clientName', form.clientName],
          ['typeOfPanel', form.typeOfPanel],
          ['complexity', form.complexity],
          ['priority', form.priority],
          ['responsibleEnggName', form.responsibleEnggName],
          ['poDate', form.poDate],
          ['dataGivenToDesign', form.dataGivenToDesign],
          ['poNo', form.poNo],
          ['contactPerson', form.contactPerson],
          ['deliveryPeriod', form.deliveryPeriod],
          ['deliveryDate', form.deliveryDate],
          ['deliveryAddress', form.deliveryAddress]
        ];
        for (const [f, v] of [...coreUpdates, ...Object.entries(marketingFields)]) {
          await api.patch(`/jobs/${initialJob.id}/field`, {
            department: 'marketing',
            field: f,
            value: v ?? ''
          });
        }
      } else if (form.jobNo.trim()) {
        const res = await api.post('/jobs', {
          jobNo: form.jobNo.replace(/#/g, '').trim(),
          panelName: form.panelName.trim(),
          qty: Number(form.qty || 1),
          typeOfIndustries: form.typeOfIndustries.trim(),
          projectName: form.projectName.trim(),
          clientName: form.clientName.trim(),
          typeOfPanel: form.typeOfPanel.trim(),
          complexity: form.complexity || 'medium',
          priority: form.priority || 'normal',
          responsibleEnggName: form.responsibleEnggName.trim(),
          assignedEngineerId: form.assignedEngineerId || undefined,
          poDate: form.poDate,
          dataGivenToDesign: form.dataGivenToDesign,
          poNo: form.poNo,
          contactPerson: form.contactPerson,
          deliveryPeriod: form.deliveryPeriod,
          deliveryDate: form.deliveryDate,
          deliveryAddress: form.deliveryAddress,
          date: new Date().toISOString().split('T')[0],
          targetDepartment: 'marketing',
          allDepartmentsData: { marketing: marketingFields }
        });
        savedJob = res.data;
      }

      clearMasterOptionsCache();
      if (onSaved) {
        await onSaved({ project: projectPayload, job: savedJob });
      }
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || err.response?.data?.error || 'Failed to save project.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'mt-1 w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-[#C8102E] focus:outline-none';
  const labelCls = 'block text-[11px] font-semibold text-slate-600';
  const reqMark = <span className="text-rose-500">*</span>;

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className={`bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-2xl w-full ${
        isEditProject ? 'max-w-lg' : 'max-w-4xl'
      } max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden`}>
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderPlus size={16} className="text-[#C8102E]" />
            <h2 className="text-sm font-bold text-slate-900">
              {initialProject ? `Edit Project: ${initialProject.name}` : 'Create New Project (Project Master)'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-2.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* Project Master Details */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Project Master Information
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Project Name {reqMark}</label>
                <input
                  type="text"
                  required
                  readOnly={Boolean(initialProject)}
                  value={form.projectName}
                  onChange={(e) => setField('projectName', e.target.value)}
                  placeholder="e.g. ABB"
                  className={`${inputCls} ${initialProject ? 'bg-slate-100 cursor-not-allowed' : ''}`}
                />
              </div>
              <div>
                <label className={labelCls}>Project Status</label>
                <select
                  value={form.projectStatus}
                  onChange={(e) => setField('projectStatus', e.target.value)}
                  className={inputCls}
                >
                  <option value="Active">Active</option>
                  <option value="Planned">Planned</option>
                  <option value="On Hold">On Hold</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Project Start Date</label>
                <input
                  type="date"
                  value={form.projectStartDate}
                  onChange={(e) => setField('projectStartDate', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Project End Date</label>
                <input
                  type="date"
                  value={form.projectEndDate}
                  onChange={(e) => setField('projectEndDate', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Project Description</label>
                <textarea
                  rows={2}
                  value={form.projectDescription}
                  onChange={(e) => setField('projectDescription', e.target.value)}
                  placeholder="Brief project scope..."
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#C8102E] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* A. Basic Commercial & Job Details (only when creating a new Project + initial Job) */}
          {!isEditProject && (
          <>
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Basic Commercial &amp; Initial Job Information
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Job Number {reqMark}</label>
                <input
                  type="text"
                  required={!initialJob}
                  readOnly={Boolean(initialJob)}
                  value={form.jobNo}
                  onChange={(e) => setField('jobNo', e.target.value)}
                  placeholder="e.g. JOB-555"
                  className={`${inputCls} ${initialJob ? 'bg-slate-100 cursor-not-allowed' : ''}`}
                />
              </div>
              <div>
                <label className={labelCls}>Panel Name (Name of Panel) {reqMark}</label>
                <SearchableCreatableSelect
                  required={!initialJob}
                  value={form.panelName}
                  onChange={(val) => setField('panelName', val)}
                  options={PANEL_NAME_OPTIONS}
                  placeholder="Select or type panel name..."
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Quantity</label>
                <input
                  type="number"
                  min="1"
                  value={form.qty}
                  onChange={(e) => setField('qty', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Industry Type {reqMark}</label>
                <SearchableCreatableSelect
                  required={!initialJob}
                  value={form.typeOfIndustries}
                  onChange={(val) => setField('typeOfIndustries', val)}
                  options={INDUSTRY_OPTIONS}
                  placeholder="Select or type industry type..."
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Customer Name (Client)</label>
                <SearchableCreatableSelect
                  value={form.clientName}
                  onChange={(val) => setField('clientName', val)}
                  options={CUSTOMER_NAME_OPTIONS}
                  placeholder="Select or enter customer name..."
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Panel Type</label>
                <SearchableCreatableSelect
                  value={form.typeOfPanel}
                  onChange={(val) => setField('typeOfPanel', val)}
                  options={PANEL_TYPE_OPTIONS}
                  placeholder="Select or type panel type..."
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* B. Complexity, Priority & C. Responsibility */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Complexity &amp; Priority &bull; Responsibility &amp; Engineering
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Project Complexity</label>
                <select value={form.complexity} onChange={(e) => setField('complexity', e.target.value)} className={inputCls}>
                  <option value="low">Low Complexity (Standard)</option>
                  <option value="medium">Medium Complexity (Normal)</option>
                  <option value="high">High Complexity (Multi-tier)</option>
                  <option value="critical">Critical (Special Inspection)</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Job Priority</label>
                <select value={form.priority} onChange={(e) => setField('priority', e.target.value)} className={inputCls}>
                  <option value="urgent">Urgent (Fast-track Rush)</option>
                  <option value="high">High Priority</option>
                  <option value="normal">Normal / Medium</option>
                  <option value="low">Low Priority</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Responsible Engineer {reqMark}</label>
                <div className="mt-1">
                  <SearchableUserSelect
                    department="marketing"
                    value={form.responsibleEnggName}
                    assignedId={form.assignedEngineerId}
                    placeholder="Select Responsible Engineer..."
                    onChange={(name, uid) => {
                      setField('responsibleEnggName', name);
                      setField('assignedEngineerId', uid);
                    }}
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>Data Given to Design</label>
                <input
                  type="date"
                  value={form.dataGivenToDesign}
                  onChange={(e) => setField('dataGivenToDesign', e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* D. Purchase Order & G. Contact Information */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Purchase Order &bull; Contact Information
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Purchase Order Date</label>
                <input
                  type="date"
                  value={form.poDate}
                  onChange={(e) => setField('poDate', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Purchase Order Number</label>
                <input
                  type="text"
                  value={form.poNo}
                  onChange={(e) => setField('poNo', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Contact Person</label>
                <input
                  type="text"
                  value={form.contactPerson}
                  onChange={(e) => setField('contactPerson', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Contact Number</label>
                <input
                  type="text"
                  value={form.contactNumber}
                  onChange={(e) => setField('contactNumber', e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* E. Delivery & Transportation & F. Inspection & H. Remarks */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Delivery &amp; Transportation &bull; Inspection &bull; Remarks
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Delivery Period</label>
                <input
                  type="text"
                  value={form.deliveryPeriod}
                  onChange={(e) => setField('deliveryPeriod', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Delivery Date</label>
                <input
                  type="date"
                  value={form.deliveryDate}
                  onChange={(e) => setField('deliveryDate', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Transportation Details</label>
                <SearchableCreatableSelect
                  value={form.transportation}
                  onChange={(val) => setField('transportation', val)}
                  options={TRANSPORT_OPTIONS}
                  placeholder="Select or type transportation..."
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Packing Requirements</label>
                <SearchableCreatableSelect
                  value={form.packing}
                  onChange={(val) => setField('packing', val)}
                  options={PACKING_OPTIONS}
                  placeholder="Select or type packing..."
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Inspection Call Required</label>
                <select
                  value={form.inspectionCallRequired}
                  onChange={(e) => setField('inspectionCallRequired', e.target.value)}
                  className={inputCls}
                >
                  <option value="">Select...</option>
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                  <option value="Pending">Pending</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Inspection Call Date</label>
                <input
                  type="date"
                  value={form.inspectionCallDate}
                  onChange={(e) => setField('inspectionCallDate', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Delivery Address</label>
                <textarea
                  rows={2}
                  value={form.deliveryAddress}
                  onChange={(e) => setField('deliveryAddress', e.target.value)}
                  placeholder="Enter delivery address..."
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#C8102E] focus:outline-none"
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Marketing Remarks</label>
                <textarea
                  rows={2}
                  value={form.marketingRemarks}
                  onChange={(e) => setField('marketingRemarks', e.target.value)}
                  placeholder="Enter marketing remarks..."
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#C8102E] focus:outline-none"
                />
              </div>
            </div>
          </div>
          </>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-4 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-8 px-4 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              <span>{saving ? 'Saving...' : 'Save Project'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
