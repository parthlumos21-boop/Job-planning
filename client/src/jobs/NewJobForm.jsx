import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, useSearchParams, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { ArrowLeft, Save, Loader2, Plus, Minus, CheckSquare, X, FolderKanban, Briefcase, CalendarCheck2, Clock, ChevronDown, ChevronRight, CheckCircle2, Building2, Eye } from 'lucide-react';
import ProjectJobTree from '../dashboard/components/job-planning/ProjectJobTree';
import JobPlanningDetailsPanel from '../dashboard/components/job-planning/JobPlanningDetailsPanel';
import JobPlanningListTable from '../dashboard/components/job-planning/JobPlanningListTable';
import ProjectMasterModal from '../dashboard/components/job-planning/ProjectMasterModal';
import NewJobPlanModal from '../dashboard/components/job-planning/NewJobPlanModal';
import ProjectDetailsModal from '../dashboard/components/job-planning/ProjectDetailsModal';
import JobDetailsModal from '../dashboard/components/job-planning/JobDetailsModal';
import AddJobsToProjectModal from '../dashboard/components/job-planning/AddJobsToProjectModal';
import { getProjectName, deriveJobPlanStatus } from '../dashboard/components/job-planning/jobPlanningUtils';
import { TRACKED_DEPARTMENTS, getNextTargetCompletionLabel } from '../config/workflowConfig';
import { isAdminUser, formatUserDisplayName } from '../config/authUtils';
import { isMarketingUser, PACKING_OPTIONS as MARKETING_PACKING_OPTIONS } from '../config/marketingFormConfig';
import { mergeCanonicalOptions } from './departmentUserOptions';
import SearchableUserSelect from './SearchableUserSelect';
import SearchableJobSelect from './SearchableJobSelect';
import SearchableCreatableSelect from '../components/common/SearchableCreatableSelect';
import useMasterOptions, { clearMasterOptionsCache } from '../hooks/useMasterOptions';
import { getAssociatedDateField } from './jobProgress';
import SimpleHandoverModal from './SimpleHandoverModal';
import JobExcelImportCard from './components/JobExcelImportCard';
import ElectricalDesignPriorityModal from './components/ElectricalDesignPriorityModal';
import { REVISION_COMMENT_OPTIONS } from './components/job-detail/ElectricalDesignPanel';

const DOC_TRACK_LABELS = {
  GA: 'GA',
  SLD: 'CS / SLD',
  BOQ: 'BOM / Indenting',
  CONTROL: 'CONTROL',
};

const getAllYearWeekOptions = (year = new Date().getFullYear()) => {
  const options = [];
  const fmt = (d) =>
    d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  const startOfYear = new Date(year, 0, 1);
  for (let w = 1; w <= 52; w++) {
    const start = new Date(startOfYear);
    start.setDate(startOfYear.getDate() + (w - 1) * 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    if (w === 52) {
      end.setFullYear(year, 11, 31);
    }
    const label = `Week ${String(w).padStart(2, '0')} (${fmt(start)} - ${fmt(end)})`;
    options.push(label);
  }
  return options;
};

const ALL_YEAR_WEEK_OPTIONS = getAllYearWeekOptions();

const getWeekLabelForDate = (isoDate) => {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  const year = Number(m[1]);
  const target = new Date(year, Number(m[2]) - 1, Number(m[3]));
  const startOfYear = new Date(year, 0, 1);
  const diffDays = Math.floor((target - startOfYear) / 86400000);
  const weekNum = Math.min(52, Math.max(1, Math.floor(diffDays / 7) + 1));
  const yearWeeks = year === new Date().getFullYear() ? ALL_YEAR_WEEK_OPTIONS : getAllYearWeekOptions(year);
  return yearWeeks[weekNum - 1] || '';
};

const getIsoDateFromWeekLabel = (weekLabel) => {
  if (!weekLabel || typeof weekLabel !== 'string') return '';
  const trimmed = weekLabel.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const m = trimmed.match(/^Week\s+(\d{1,2})\s+\(/i);
  if (!m) return '';
  const weekNum = Number(m[1]);
  if (!Number.isFinite(weekNum) || weekNum < 1 || weekNum > 52) return '';
  const year = new Date().getFullYear();
  const startOfYear = new Date(year, 0, 1);
  const end = new Date(startOfYear);
  end.setDate(startOfYear.getDate() + (weekNum - 1) * 7 + 6);
  if (weekNum === 52) end.setFullYear(year, 11, 31);
  return end.toLocaleDateString('en-CA');
};

const FIELD_DEPARTMENT_MAP = {
  marketing: ['Transportation', 'Packing', 'Inspection Call Required', 'Inspection Call date', 'Contact Number', 'Marketing Remarks'],
  design: [
    'Design Planned Date', 'Drawing Submission Date', 'Drawing Submission Engineer Name',
    'Rev R0 PDF', 'Rev R0 PDF Name of Person',
    'Rev R1 PDF', 'Rev R1 PDF Name of Person',
    'Rev R2 PDF', 'Rev R2 PDF Name of Person',
    'Final Approved Drawings Received Date', 'BOM Released To Purchase',
    'SO No. of ERP System', 'BOM Prepare Engnieer Name',
    'Fabrication Release Date', 'Swati / Oursource Fabricator Name',
    'Fabrication Prepare Engnieer Name', 'Door Details Sent Date',
    'Door Details Prepare Engineer Name', 'EXECUTION FILE DATE',
    'EXECUTION (PDF) PREPARED ENGINEER', 'AS BUILT SUBMISSION DATE',
    'AS BUILT PREPARED BY ENGINEER (PRODUCTION)',
    'AS BUILT(PDF) PREPARED BY ENGINEER (DESIGN)'
  ],
  purchase: ['Switchgear PO Number', 'Switchgear Date', 'Misc PO Number', 'Misc Date'],
  mechanical: [
    'Drawing start Date', 'Drawing Complete Date', 'Drawign Prepare',
    'Door and Service Plate', 'Door and Service Plate Prepare Engineer Name',
    'Drafting File Handover Date',
    'DFT Prepare Engineer', 'Release to programme', 'Programme Start date',
    'Programme End date', 'Programmer Engineer Name',
    'Programming release to punching & Laser date', 'Programming release to',
    'Puching & Laser Start', 'Puching & Laser End', 'Bending start date',
    'Bending complete', 'Welding start date', 'Welding complete',
    'Name of Fabricator', 'Name of Fabrication Engineer', 'Release to Painting',
    'Recived to painting', 'Name of painter', 'Panel Assembly Start',
    'Panel Assembly Complete', 'Name of Assembler',
    'Painting and Asembley Responsible Job engg. Name'
  ],
  production: [
    'Responsible Job Engineer', 'Busbar Work Start Date',
    'Busbar Work Complete Date', 'Responsible Fitter', 'Wiring Start Date',
    'Wiring Complete Date', 'Responsible Wireman', 'Testing Start Date',
    'Testing Complete Date', 'Testing Done By Engineer',
    'Actual Inspection Date', 'Compliance / Dispatch Clearance Date'
  ],
  dispatch: [
    'Packing Start Date', 'Packing Complete Date',
    'Name of Responsible Person Checked Before Packing', 'Dispatch Date', 'Dispatch Status'
  ]
};

const FIELD_TO_DEPARTMENT = Object.entries(FIELD_DEPARTMENT_MAP).reduce((acc, [dept, fields]) => {
  fields.forEach(field => {
    acc[field] = dept;
  });
  return acc;
}, {});

const departmentForField = (field, fallbackDept) => {
  if (/^Rev R\d+ /.test(field) || /^Client Submission Date R\d+$/.test(field)) {
    return 'design';
  }
  return FIELD_TO_DEPARTMENT[field] || fallbackDept;
};

const buildDepartmentPayload = (fields, fallbackDept, splitByDepartment) => {
  return Object.entries(fields).reduce((acc, [field, value]) => {
    if (value === undefined || value === null || value === '') return acc;
    const dept = splitByDepartment ? departmentForField(field, fallbackDept) : fallbackDept;
    acc[dept] = acc[dept] || {};
    acc[dept][field] = value;
    return acc;
  }, {});
};

const normalizeDatesInObject = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  const newObj = Array.isArray(obj) ? [...obj] : { ...obj };
  for (const key in newObj) {
    if (typeof newObj[key] === 'string') {
      const val = newObj[key];
      if (/^\d{2}\.\d{2}\.\d{4}$/.test(val)) {
        const [d, m, y] = val.split('.');
        newObj[key] = `${y}-${m}-${d}`;
      } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(val)) {
        const [d, m, y] = val.split('/');
        newObj[key] = `${y}-${m}-${d}`;
      } else if (/^\d{4}-\d{2}-\d{2}T/.test(val)) {
        newObj[key] = val.substring(0, 10);
      }
    } else if (typeof newObj[key] === 'object' && newObj[key] !== null) {
      newObj[key] = normalizeDatesInObject(newObj[key]);
    }
  }
  return newObj;
};

const getTodayIsoDate = () => new Date().toLocaleDateString('en-CA');

const isDateFieldKey = (field) => {
  const clean = String(field || '').trim();
  if (/^(packing|packing type|packing requirements|inspection call required|dispatch status|name of responsible person checked before packing)$/i.test(clean)) {
    return false;
  }
  if (/(engineer|engg|person|peson|fitter|fiter|wireman|fabricator|painter|assembler|prepare)/i.test(clean)) {
    return false;
  }
  return (
    /date|submission|received|recived|release|released|complete|start|end|inspection|dispatch|packing|door and service plate/i.test(clean) ||
    /^Rev R\d+ PDF$/i.test(clean)
  );
};

const REV_ZERO_DATE_KEYS = [
  'Rev R0 GA Start Date',
  'Rev R0 SLD Start Date',
  'Rev R0 BOQ Start Date',
  'Rev R0 CONTROL Start Date',
  'Rev R0 PDF', 'Client Submission Date R0'
];

const EMPTY_CORE = {
  panelName: '',
  jobNo: '',
  projectName: '',
  clientName: '',
  responsibleEnggName: '',
  assignedEngineerId: '',
  poDate: '',
  dataGivenToDesign: '',
  typeOfIndustries: '',
  qty: 1,
  incomerRating: '',
  typeOfPanel: '',
  complexity: 'medium',
  priority: 'normal',
  poNo: '',
  deliveryPeriod: '',
  deliveryDate: '',
  deliveryAddress: '',
  contactPerson: ''
};

const MARKETING_TRANSPORT_OPTIONS = ['Ex.works', 'FOR(Free On Road)'];

const buildDefaultCore = (currentUser = null) => {
  const today = getTodayIsoDate();
  const defaultEnggName = currentUser ? formatUserDisplayName(currentUser) : '';
  const defaultEnggId = currentUser?.id ? String(currentUser.id) : '';
  return {
    ...EMPTY_CORE,
    responsibleEnggName: defaultEnggName,
    assignedEngineerId: defaultEnggId,
    poDate: today,
    dataGivenToDesign: today
  };
};

const buildDefaultDeptFields = () => {
  const today = getTodayIsoDate();
  const initial = {};
  Object.values(FIELD_DEPARTMENT_MAP).flat().forEach((field) => {
    if (isDateFieldKey(field)) {
      initial[field] = today;
    }
  });
  REV_ZERO_DATE_KEYS.forEach((field) => {
    initial[field] = today;
  });
  return initial;
};

const hasValue = (value) => value !== undefined && value !== null && String(value).trim() !== '';

const valueByAliases = (source, aliases) => {
  if (!source || typeof source !== 'object') return '';
  for (const alias of aliases) {
    const exactValue = source[alias];
    if (hasValue(exactValue)) return exactValue;
    const looseKey = Object.keys(source).find((key) => key.trim().toLowerCase() === alias.trim().toLowerCase());
    if (looseKey && hasValue(source[looseKey])) return source[looseKey];
  }
  return '';
};

const firstValue = (...values) => values.find(hasValue) ?? '';

const normalizeDateValue = (value) => {
  if (!hasValue(value)) return '';
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const date = new Date(Math.round((value - 25569) * 86400 * 1000));
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
  }
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const match = text.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2,4})$/);
  if (!match) return text;
  const [, day, month, rawYear] = match;
  const year = rawYear.length === 2 ? `20${rawYear}` : rawYear;
  return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
};

const marketingCoreFromJob = (job) => {
  const marketing = job?.marketingFields || job?.fields?.marketing || {};
  return {
    panelName: firstValue(job?.panelName, valueByAliases(marketing, ['Name of Panel', 'Panel Name'])),
    jobNo: firstValue(job?.jobNo, valueByAliases(marketing, ['Job No.', 'Job No', 'Job Number'])),
    projectName: firstValue(job?.projectName, valueByAliases(marketing, ['Project Name'])),
    clientName: firstValue(job?.clientName, valueByAliases(marketing, ['Customer Name', 'Client Name'])),
    responsibleEnggName: firstValue(job?.responsibleEnggName, valueByAliases(marketing, ['Responsible Engg. Name', 'Responsible Engineer'])),
    assignedEngineerId: job?.assignedEngineerId || '',
    poDate: normalizeDateValue(firstValue(job?.poDate, valueByAliases(marketing, ['Purchase Order Date']))),
    dataGivenToDesign: normalizeDateValue(firstValue(job?.dataGivenToDesign, valueByAliases(marketing, ['Data Given To Design', 'Data Given To Design Dept.']))),
    typeOfIndustries: firstValue(job?.typeOfIndustries, valueByAliases(marketing, ['Type of Industries', 'Industry Type'])),
    qty: firstValue(job?.qty, valueByAliases(marketing, ['Qty.', 'Qty', 'Quantity'])) || 1,
    incomerRating: firstValue(job?.incomerRating, valueByAliases(marketing, ['Incomer Rating'])),
    typeOfPanel: firstValue(job?.typeOfPanel, valueByAliases(marketing, ['Type of Panel', 'Type of Panel TTA/NON TTA'])),
    complexity: firstValue(job?.complexity, job?.fields?.complexity, 'medium'),
    priority: firstValue(job?.priority, 'normal'),
    poNo: firstValue(job?.poNo, valueByAliases(marketing, ['Purchase Order', 'Purchase Order Number'])),
    deliveryPeriod: firstValue(job?.deliveryPeriod, valueByAliases(marketing, ['Delivery Period', 'Delivery Period as per P.O'])),
    deliveryDate: normalizeDateValue(firstValue(job?.deliveryDate, valueByAliases(marketing, ['Delivery Date', 'Delivery Date as per P.O.']))),
    deliveryAddress: firstValue(job?.deliveryAddress, valueByAliases(marketing, ['Delivery Address'])),
    contactPerson: firstValue(job?.contactPerson, valueByAliases(marketing, ['Contact Person', 'Contact Person & Ph. No.']))
  };
};

const REQUIRED_CORE_FIELDS = [
  { key: 'jobNo', label: 'Job Number' },
  { key: 'typeOfIndustries', label: 'Industry Type' },
  { key: 'projectName', label: 'Project Name' },
  { key: 'responsibleEnggName', label: 'Responsible Engineer' }
];

const REQUIRED_DEPARTMENT_FIELDS = {
  design: [
    { key: 'BOM Prepare Engnieer Name', label: 'BOM Prepare Engnieer Name' },
    { key: 'Drawing Submission Engineer Name', label: 'Drawing Submission Engineer Name' },
    { key: 'Rev R0 GA Name of Peson', label: 'Rev R0 GA Name of Peson' }
  ],
  mechanical: [
    { key: 'Drawign Prepare', label: 'Drawign Prepare' },
    { key: 'Door and Service Plate Prepare Engineer Name', label: 'Door & Service Plate Prepare Engineer' },
    { key: 'DFT Prepare Engineer', label: 'DPT Prepare Engineer' },
    { key: 'Programmer Engineer Name', label: 'Programmer Engineer' },
    { key: 'Name of Fabricator', label: 'Name of Fabricator' },
    { key: 'Name of Fabrication Engineer', label: 'Name of Fabrication' },
    { key: 'Name of painter', label: 'Name of painter' },
    { key: 'Name of Assembler', label: 'Name of Assembler' },
    { key: 'Painting and Asembley Responsible Job engg. Name', label: 'Painting and Asembley' }
  ],
  production: [
    { key: 'Responsible Job Engineer', label: 'Responsible Job engg. Name' },
    { key: 'Responsible Fitter', label: 'Name of responsible Fiter' },
    { key: 'Responsible Wireman', label: 'Name of ressponsible wireman' },
    { key: 'Testing Done By Engineer', label: 'Testing done by engg.' }
  ],
  dispatch: [
    { key: 'Name of Responsible Person Checked Before Packing', label: 'Name of responsible person cheked' }
  ]
};

export default function NewJobForm() {
  const {
    customers: CUSTOMER_NAME_OPTIONS,
    panels: PANEL_NAME_OPTIONS,
    panelTypes: PANEL_TYPE_OPTIONS,
    industries: INDUSTRY_OPTIONS,
    fabricators: FABRICATOR_VENDOR_OPTIONS,
    packingTypes: PACKING_OPTIONS,
    transports: TRANSPORT_OPTIONS,
    usersByDepartment: DEPARTMENT_USER_OPTIONS
  } = useMasterOptions();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submittingRef = useRef(false);

  const validDeptKeys = TRACKED_DEPARTMENTS.map((d) => d.key);
  const initialDeptParam = String(searchParams.get('department') || '').toLowerCase().trim();
  const [activeFormDept, setActiveFormDept] = useState(() =>
    validDeptKeys.includes(initialDeptParam) ? initialDeptParam : 'marketing'
  );
  
  const [jobs, setJobs] = useState([]);
  const [currentJob, setCurrentJob] = useState(null);
  const [showHandoverModal, setShowHandoverModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState(id || '');
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [missingRequired, setMissingRequired] = useState(new Set());

  const primaryDept = user?.departments?.[0] || 'marketing';
  const userDepts = (user?.departments || []).map(d => String(d).toLowerCase().trim());
  const userRole = (user?.role || '').toLowerCase().trim();
  const isAdmin = isAdminUser(user);
  const isMarketing = isMarketingUser(user);
  const isMarketingOrAdmin = isAdmin || isMarketing;
  const canEditCore = isMarketingOrAdmin;
  const isUnifiedMarketingUser = isMarketing && !isAdmin;
  const showMarketingSelection = isAdmin ? activeFormDept === 'marketing' : isMarketing;
  const hideMarketingPlanningButtons = isAdmin ? activeFormDept === 'marketing' : isMarketing;
  const isMechanicalView = isAdmin
    ? activeFormDept === 'mechanical'
    : String(primaryDept || '').toLowerCase().includes('mech');
  const showAllForms = isAdmin;
  const appliedUrlJobIdRef = useRef(false);
  const handleJobSelectRef = useRef(null);

  useEffect(() => {
    if (id || isAdmin) return;
    if (!searchParams.get('department')) {
      const targetDept = primaryDept === 'mechanical' ? 'mechanical' : primaryDept === 'design' ? 'design' : '';
      if (targetDept) {
        const next = new URLSearchParams(searchParams);
        next.set('department', targetDept);
        setSearchParams(next, { replace: true });
      }
    }
  }, [id, isAdmin, primaryDept, searchParams, setSearchParams]);

  useEffect(() => {
    const urlJobId = searchParams.get('jobId');
    if (!id && urlJobId && !appliedUrlJobIdRef.current && jobs.length > 0) {
      appliedUrlJobIdRef.current = true;
      handleJobSelectRef.current?.(urlJobId);
    }
  }, [id, searchParams, jobs]);

  useEffect(() => {
    if (isAdmin && (location.pathname === '/jobs/new' || location.pathname.startsWith('/jobs/edit/'))) {
      navigate(`/admin${location.pathname}${location.search}`, { replace: true });
    }
  }, [isAdmin, location.pathname, location.search, navigate]);

  useEffect(() => {
    fetchJobs();
  }, []);

  useEffect(() => {
    if (id) {
      const fetchJobForEdit = async () => {
        try {
          const res = await api.get(`/jobs/${id}`);
          const job = normalizeDatesInObject(res.data);
          setCurrentJob(job);
          setCore(marketingCoreFromJob(job));
          let loadedFields = {};
          if (showAllForms) {
            loadedFields = Object.assign({}, ...Object.values(job.fields || {}), ...Object.values(job.allDepartmentsData || {}));
          } else if (job.fields?.[primaryDept]) {
             loadedFields = job.fields[primaryDept];
          } else if (job.allDepartmentsData && job.allDepartmentsData[primaryDept]) {
             loadedFields = job.allDepartmentsData[primaryDept];
          }
          setDeptFields(loadedFields);

          // Auto-detect existing revisions from loaded fields per document type
          const docs = ['GA', 'SLD', 'BOQ', 'CONTROL'];
          const detectedDocs = { GA: [0], SLD: [0], BOQ: [0], CONTROL: [0], PDF: [0] };
          docs.forEach(doc => {
            const revSet = new Set([0]);
            Object.keys(loadedFields).forEach(k => {
              const m = k.match(new RegExp(`^Rev R(\\d+) ${doc}`, 'i'));
              if (m) revSet.add(parseInt(m[1], 10));
            });
            detectedDocs[doc] = Array.from(revSet).sort((a, b) => a - b);
          });
          const pdfSet = new Set([0]);
          Object.keys(loadedFields).forEach(k => {
            const m = k.match(/^Rev R(\d+) PDF/i) || k.match(/Client Submission Date R(\d+)/i) || k.match(/CLIENT SUBMISSION DATE R(\d+)/i);
            if (m) pdfSet.add(parseInt(m[1], 10));
          });
          detectedDocs.PDF = Array.from(pdfSet).sort((a, b) => a - b);
          if (job.fields?.myTask) {
            setMyTask({
              estimatedEffortHours: job.fields.myTask.estimatedEffortHours || '',
              taskStartDate: job.fields.myTask.taskStartDate || new Date().toISOString().split('T')[0],
              taskEndDate: job.fields.myTask.taskEndDate || '',
              taskTargetCompletionDate: job.fields.myTask.taskTargetCompletionDate || ''
            });
          }
        } catch (err) {
          console.error('Failed to fetch job for editing', err);
        }
      };
      fetchJobForEdit();
    }
  }, [id, primaryDept, showAllForms]);

  const fetchJobs = async () => {
    try {
      setLoading(true);
      const res = await api.get('/jobs/lookup');
      setJobs(Array.isArray(res.data) ? res.data : (res.data?.jobs || []));
    } catch (err) {
      console.error('Failed to load lookup jobs from database:', err);
    } finally {
      setLoading(false);
    }
  };

  const [core, setCore] = useState(() => (id ? EMPTY_CORE : buildDefaultCore(user)));

  // Ensure Responsible Engineer auto-fills once if user loads asynchronously on a new job
  useEffect(() => {
    if (id || !user) return;
    const displayName = formatUserDisplayName(user);
    if (!displayName || displayName === 'User') return;
    setCore((prev) => {
      if (prev.responsibleEnggName) return prev;
      return {
        ...prev,
        responsibleEnggName: displayName,
        assignedEngineerId: prev.assignedEngineerId || (user.id ? String(user.id) : ''),
      };
    });
  }, [id, user]);
  const [deptFields, setDeptFields] = useState(() => (id ? {} : buildDefaultDeptFields()));

  // Dynamically auto-fill logged-in user name into blank Mechanical fields on mount (never overwrites saved values)
  useEffect(() => {
    if (!isMechanicalView) return;
    const loggedInName = String(user?.name || user?.username || '').trim();
    if (!loggedInName) return;
    const mechAutoFields = [
      'Drawign Prepare',
      'Door and Service Plate Prepare Engineer Name',
      'DFT Prepare Engineer',
      'Programmer Engineer Name',
      'Name of Fabrication Engineer',
      'Name of Painter',
      'Name of Assembler',
      'Painting and Asembley Checked by Engineer',
    ];
    setDeptFields((prev) => {
      let changed = false;
      const next = { ...prev };
      mechAutoFields.forEach((fKey) => {
        if (!String(next[fKey] || '').trim()) {
          next[fKey] = loggedInName;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [isMechanicalView, user?.name, user?.username, selectedJobId]);
  const [docRevisions, setDocRevisions] = useState({
    GA: [0],
    SLD: [0],
    BOQ: [0],
    CONTROL: [0],
    PDF: [0]
  });

  // Own-Job Template Cards & Multi-Job (N Job Nos) State
  const [existingJobs, setExistingJobs] = useState([]);
  const [showPlanningModal, setShowPlanningModal] = useState(false);
  const [modalSelectedJob, setModalSelectedJob] = useState(null);
  const [editingPlanJob, setEditingPlanJob] = useState(null);
  const [projects, setProjects] = useState([]);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [editingProjectData, setEditingProjectData] = useState(null);
  const [viewingProject, setViewingProject] = useState(null);
  const [viewingJobDetail, setViewingJobDetail] = useState(null);
  const [successMessage, setSuccessMessage] = useState('');
  const [addJobsProject, setAddJobsProject] = useState('');
  const [marketingExpanded, setMarketingExpanded] = useState(true);
  const [showExistingProjectSelection, setShowExistingProjectSelection] = useState(false);
  const formTopRef = useRef(null);

  const openJobWithDepartment = (j) => {
    const dept = encodeURIComponent((j.currentDepartment || j.targetDepartment || 'marketing').toLowerCase());
    setShowPlanningModal(false);
    navigate(isAdmin ? `/admin/jobs/${j.id}?department=${dept}` : `/jobs/${j.id}?department=${dept}`);
  };

  const refreshProjectsAndJobs = async () => {
    try {
      const [pRes, jRes] = await Promise.all([
        api.get('/jobs/projects').catch(() => ({ data: { projects: [] } })),
        api.get('/jobs').catch(() => ({ data: [] }))
      ]);
      setProjects(Array.isArray(pRes.data?.projects) ? pRes.data.projects : []);
      const jList = Array.isArray(jRes.data) ? jRes.data : (jRes.data?.jobs || []);
      setExistingJobs(jList);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshProjectsAndJobs();
  }, []);

  useEffect(() => {
    if (id) return;
    let active = true;
    api.get('/jobs')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res.data) ? res.data : (res.data?.jobs || []);
        setExistingJobs(list);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [id]);

  // My Task Planning State (Regular Department Users & Admin)
  const defaultEndDate = id ? '' : getTodayIsoDate();
  const [myTask, setMyTask] = useState({
    estimatedEffortHours: '',
    taskStartDate: new Date().toISOString().split('T')[0],
    taskEndDate: defaultEndDate,
    taskTargetCompletionDate: ''
  });
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [taskModalDraft, setTaskModalDraft] = useState({
    estimatedEffortHours: '',
    taskStartDate: new Date().toISOString().split('T')[0],
    taskEndDate: defaultEndDate,
    taskTargetCompletionDate: ''
  });
  const [taskModalError, setTaskModalError] = useState('');
  const [isTaskConfigured, setIsTaskConfigured] = useState(Boolean(id));
  const [pendingPdfFile, setPendingPdfFile] = useState(null);
  const [excelPanelRows, setExcelPanelRows] = useState([]);
  const hasUploadedFile = excelPanelRows.length > 0 || Boolean(pendingPdfFile);
  const isJobNoRequired = canEditCore && !hasUploadedFile;
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isPriorityModalOpen, setIsPriorityModalOpen] = useState(false);
  const [priorityInitialProject, setPriorityInitialProject] = useState('');
  const [excelAutoFilled, setExcelAutoFilled] = useState(false);

  const handleImportExcelRow = (row) => {
    if (!row) return;
    setCore((prev) => ({
      ...prev,
      ...(row.jobNo ? { jobNo: row.jobNo } : {}),
      ...(row.panelName ? { panelName: row.panelName } : {}),
      ...(Number.isFinite(Number(row.qty)) ? { qty: Number(row.qty) } : {}),
      ...(row.customerName ? { clientName: row.customerName } : {}),
      ...(row.projectName ? { projectName: row.projectName } : {}),
    }));
    setExcelAutoFilled(true);
    setIsUploadModalOpen(false);
  };

  useEffect(() => {
    if (!isTaskModalOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsTaskModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTaskModalOpen]);

  const handleAddDocRevision = (docType) => {
    const currentList = docRevisions[docType] || [0];
    const nextRev = Math.max(...currentList, 0) + 1;
    setDocRevisions(prev => {
      const list = prev[docType] || [0];
      const next = Math.max(...list, 0) + 1;
      return {
        ...prev,
        [docType]: [...list, next]
      };
    });
    if (!id && !selectedJobId) {
      const today = getTodayIsoDate();
      setDeptFields(prev => {
        if (docType === 'PDF') {
          return {
            ...prev,
            [`Rev R${nextRev} PDF`]: prev[`Rev R${nextRev} PDF`] || today,
            [`Client Submission Date R${nextRev}`]: prev[`Client Submission Date R${nextRev}`] || today
          };
        }
        return {
          ...prev,
          [`Rev R${nextRev} ${docType} Start Date`]: prev[`Rev R${nextRev} ${docType} Start Date`] || today
        };
      });
    }
  };

  const handleRemoveDocRevision = (docType, revToRemove) => {
    if (revToRemove === 0) return;
    setDocRevisions(prev => ({
      ...prev,
      [docType]: (prev[docType] || [0]).filter(r => r !== revToRemove)
    }));
    setDeptFields(prev => {
      const updated = { ...prev };
      if (docType === 'PDF') {
        delete updated[`Rev R${revToRemove} PDF`];
        delete updated[`Rev R${revToRemove} PDF Name of Peson`];
        delete updated[`Rev R${revToRemove} PDF Name of Person`];
        delete updated[`Rev R${revToRemove} PDF Name`];
        delete updated[`Rev R${revToRemove} PDF Comment`];
        delete updated[`Client Submission Date R${revToRemove}`];
        delete updated[`CLIENT SUBMISSION DATE R${revToRemove}`];
      } else {
        delete updated[`Rev R${revToRemove} ${docType} START DATE`];
        delete updated[`Rev R${revToRemove} ${docType} Start Date`];
        delete updated[`Rev R${revToRemove} ${docType} END DATE`];
        delete updated[`Rev R${revToRemove} ${docType} End Date`];
        delete updated[`Rev R${revToRemove} ${docType} Name of Peson`];
        delete updated[`Rev R${revToRemove} ${docType} Name of Person`];
        delete updated[`Rev R${revToRemove} ${docType} Comment`];
      }
      return updated;
    });
  };

  const handleCoreChange = (field, value) => {
    let cleanVal = value;
    if (field === 'jobNo' && typeof cleanVal === 'string') {
      cleanVal = cleanVal.replace(/#/g, '');
    }
    setCore(prev => {
      const next = { ...prev, [field]: cleanVal };
      if (field === 'responsibleEnggName' && cleanVal && !prev.dataGivenToDesign) {
        next.dataGivenToDesign = new Date().toISOString().split('T')[0];
      }
      return next;
    });
    if (field === 'dataGivenToDesign' && cleanVal) {
      const isoEnd = /^\d{4}-\d{2}-\d{2}/.test(cleanVal) ? cleanVal.slice(0, 10) : cleanVal;
      setMyTask(prev => ({ ...prev, taskEndDate: isoEnd }));
      setTaskModalDraft(prev => ({ ...prev, taskEndDate: isoEnd }));
    }
  };

  const isDepartmentUserField = (field) => {
    const key = field.toLowerCase();
    const isPersonField = /(engg|engineer|person|peson|fitter|fiter|wireman|fabricator|painter|assembler|prepared by|done by|checked by)/.test(key)
      && !key.includes('panel name')
      && !key.includes('name of panel');
    return field === 'responsibleEnggName' || isPersonField;
  };

  const handleDeptChange = (field, value) => {
    setDeptFields(prev => {
      const newFields = { ...prev, [field]: value };

      // Auto-fill associated date field for both Admin (active tab) and regular users
      if (value && isDepartmentUserField(field)) {
        const today = new Date().toISOString().split('T')[0];
        const fallbackDept = isAdmin ? activeFormDept : primaryDept;
        const targetDept = departmentForField(field, fallbackDept);
        let dateField = getAssociatedDateField(targetDept, field);
        if (!dateField && targetDept === 'dispatch') {
          dateField = getAssociatedDateField('production', field);
        }
        if (!dateField) {
          const revMatch = field.match(/^Rev R(\d+) (GA|SLD|BOQ|CONTROL) Name/i);
          if (revMatch) {
            dateField = `Rev R${revMatch[1]} ${revMatch[2].toUpperCase()} Start Date`;
          } else {
            const pdfMatch = field.match(/^Rev R(\d+) PDF Name/i);
            if (pdfMatch) dateField = `Rev R${pdfMatch[1]} PDF`;
          }
        }
        if (dateField && !newFields[dateField]) {
          newFields[dateField] = today;
        }
      }

      return newFields;
    });
  };

  const requiredDepartments = () => {
    if (isAdmin) {
      if (activeFormDept === 'production' || activeFormDept === 'qc') return ['production'];
      if (activeFormDept === 'dispatch') return ['dispatch'];
      return REQUIRED_DEPARTMENT_FIELDS[activeFormDept] ? [activeFormDept] : [];
    }
    if (primaryDept === 'production' || primaryDept === 'qc') return ['production'];
    if (primaryDept === 'dispatch') return ['production', 'dispatch'];
    return REQUIRED_DEPARTMENT_FIELDS[primaryDept] ? [primaryDept] : [];
  };

  const hasAnyR0PersonFilled = () => {
    const r0Keys = [
      ...['GA', 'SLD', 'BOQ', 'CONTROL'].flatMap((doc) => [
        `Rev R0 ${doc} Name of Peson`,
        `Rev R0 ${doc} Name of Person`
      ]),
      'Rev R0 PDF Name of Peson',
      'Rev R0 PDF Name of Person',
      'Rev R0 PDF Name'
    ];
    return r0Keys.some((k) => hasValue(deptFields[k]));
  };

  const validateRequiredFields = () => {
    const missing = [];

    if (isMarketingOrAdmin && !(isMechanicalView && Boolean(selectedJobId))) {
      REQUIRED_CORE_FIELDS.forEach((field) => {
        if (field.key === 'jobNo' && hasUploadedFile) return;
        if (!hasValue(core[field.key])) missing.push({ id: `core:${field.key}`, label: field.label });
      });
    } else if (!selectedJobId) {
      missing.push({ id: 'job:selectedJobId', label: 'Select Existing Job' });
    }

    requiredDepartments().forEach((department) => {
      let fieldsToValidate = REQUIRED_DEPARTMENT_FIELDS[department] || [];
      if (department === 'design') {
        fieldsToValidate = hasAnyR0PersonFilled()
          ? []
          : [{ key: 'Rev R0 GA Name of Peson', label: 'Rev R0 GA Name of Peson', aliases: ['Rev R0 GA Name of Person'] }];
      }
      fieldsToValidate.forEach((field) => {
        const value = firstValue(deptFields[field.key], valueByAliases(deptFields, field.aliases || []));
        if (!hasValue(value)) missing.push({ id: `dept:${field.key}`, label: field.label });
      });
    });

    setMissingRequired(new Set(missing.map((field) => field.id)));
    if (missing.length > 0) {
      setError(`Please fill required fields: ${missing.map((field) => field.label).join(', ')}.`);
      return false;
    }
    return true;
  };

  const handleSubmit = async (e, shouldSubmitHandover = false) => {
    if (e && e.preventDefault) e.preventDefault();
    if (submittingRef.current || saving) return;
    if (!id && !selectedJobId && !isTaskConfigured) {
      setError('Please complete Planning / Task first before creating a job.');
      setTaskModalError('');
      setTaskModalDraft({ ...myTask });
      setIsTaskModalOpen(true);
      return;
    }
    setSubmitAttempted(true);
    setError('');
    if (!validateRequiredFields()) return;
    setSaving(true);
    submittingRef.current = true;

    try {
      let savedJobId;
      const existingDesignTargetId =
        id ||
        (selectedJobId &&
        (primaryDept === 'design' ||
          primaryDept === 'mechanical' ||
          (isAdmin && (activeFormDept === 'design' || activeFormDept === 'mechanical')))
          ? selectedJobId
          : '');
      if (existingDesignTargetId) {
        // Edit / Update Existing Job Mode (/jobs/edit/:id or Design Form /jobs/new?jobId=:id)
        savedJobId = existingDesignTargetId;
        const targetDeptForSave = isAdmin ? activeFormDept : primaryDept;
        for (const [field, value] of Object.entries(deptFields)) {
          await api.patch(`/jobs/${existingDesignTargetId}/field`, {
            department: targetDeptForSave,
            field,
            value
          });
        }
        if (myTask.estimatedEffortHours) {
          await api.patch(`/jobs/${existingDesignTargetId}/workflow/my-task`, {
            estimatedEffort: Number(myTask.estimatedEffortHours),
            targetedDate: myTask.taskTargetCompletionDate
          });
        }
        clearMasterOptionsCache();
        navigate(isAdmin ? `/admin/jobs/${savedJobId}?department=${targetDeptForSave}` : `/jobs/${savedJobId}?department=${targetDeptForSave}`);
        return;
      } else {
        // New Job Mode (/jobs/new): Supports single or N comma-separated Job Nos
        const targetDepartment = isAdmin
          ? (activeFormDept || 'marketing')
          : (primaryDept === 'admin' ? 'marketing' : primaryDept);
        const allDepartmentsData = buildDepartmentPayload(deptFields, targetDepartment, true);
        const rawJobNos = (core.jobNo || '')
          .split(/[\n,]+/)
          .map((s) => s.replace(/#/g, '').trim())
          .filter(Boolean);
        const firstUploadedJobNo = excelPanelRows
          .map((r) => String(r.jobNo || '').replace(/#/g, '').trim())
          .find(Boolean) || '';
        const jobNoList = rawJobNos.length > 0 ? rawJobNos : [firstUploadedJobNo];
        const basePayload = {
          ...core,
          assignedEngineerId: core.assignedEngineerId ? Number(core.assignedEngineerId) : null,
          date: new Date().toISOString().split('T')[0],
          targetDepartment,
          allDepartmentsData: excelPanelRows.length > 0
            ? {
                ...allDepartmentsData,
                marketing: {
                  ...(allDepartmentsData.marketing || {}),
                  excelPanelSchedule: excelPanelRows.map((r) => ({
                    jobNo: String(r.jobNo || '').trim(),
                    panelName: String(r.panelName || '').trim(),
                    qty: Number.isFinite(Number(r.qty)) ? Number(r.qty) : 0,
                    projectName: String(r.projectName || '').trim(),
                    customerName: String(r.customerName || '').trim(),
                  })),
                },
              }
            : allDepartmentsData,
          myTask: (myTask.taskStartDate || myTask.taskEndDate || myTask.taskTargetCompletionDate || myTask.estimatedEffortHours) ? myTask : undefined
        };

        if (jobNoList.length > 1) {
          for (const jNo of jobNoList) {
            await api.post('/jobs', { ...basePayload, jobNo: jNo });
          }
          clearMasterOptionsCache();
          navigate(isAdmin ? '/admin/dashboard' : '/my-tasks');
          return;
        }

        const res = await api.post('/jobs', {
          ...basePayload,
          jobNo: jobNoList[0]
        });
        savedJobId = res.data?.id || res.data?.external_id;
      }

      clearMasterOptionsCache();

      if (pendingPdfFile && savedJobId) {
        try {
          const pdfFormData = new FormData();
          pdfFormData.append('file', pendingPdfFile);
          await api.post(`/jobs/${savedJobId}/attachments`, pdfFormData, {
            headers: { 'Content-Type': 'multipart/form-data' }
          });
        } catch (pdfErr) {
          console.error('Failed to attach uploaded PDF:', pdfErr);
        }
      }

      if (shouldSubmitHandover && savedJobId) {
        await api.post(`/jobs/${savedJobId}/handover/submit`, {
          targetDepartment: 'planning',
          fromDepartment: primaryDept,
          checklist: {
            coreVerified: true,
            poVerified: true,
            engineerAssigned: Boolean(core.responsibleEnggName)
          },
          notes: 'Submitted for Planning from Job Form'
        });
        navigate(isAdmin ? '/admin/dashboard' : '/my-tasks');
      } else if (savedJobId) {
        navigate(isAdmin ? `/admin/jobs/${savedJobId}` : `/jobs/${savedJobId}`);
      } else {
        navigate(isAdmin ? '/admin/dashboard' : '/my-tasks');
      }
    } catch (err) {
      console.error(err);
      const detail = err.response?.data?.detail;
      const msg = Array.isArray(detail)
        ? detail.map((d) => d?.msg || JSON.stringify(d)).join(', ')
        : (detail || err.response?.data?.error || (typeof err.response?.data === 'string' && err.response.data.trim() ? err.response.data : ''));
      setError(msg || 'Failed to save job');
      setSaving(false);
      submittingRef.current = false;
    }
  };

  const inputClass = "mt-1 block w-full h-8 rounded-[7px] border-slate-300 text-slate-800 text-xs px-2.5 shadow-2xs border bg-white focus:border-[#C8102E] focus:ring-1 focus:ring-[#C8102E] transition-colors";
  const selectClass = "mt-1 block w-full h-8 rounded-[7px] border-slate-300 text-slate-800 text-xs px-2.5 shadow-2xs border bg-white focus:border-[#C8102E] focus:ring-1 focus:ring-[#C8102E] transition-colors";
  const textareaClass = "mt-1 block w-full h-14 rounded-[7px] border-slate-300 text-slate-800 text-xs p-2 shadow-2xs border bg-white focus:border-[#C8102E] focus:ring-1 focus:ring-[#C8102E] transition-colors resize-none";
  const labelClass = "block text-[11px] font-semibold text-slate-700 tracking-tight";
  const requiredLabelClass = (id) => `block text-[11px] font-semibold tracking-tight ${submitAttempted && missingRequired.has(id) ? 'text-red-700' : 'text-slate-700'}`;
  const isRequiredDeptMissing = (field, aliases = []) => !hasValue(firstValue(deptFields[field], valueByAliases(deptFields, aliases)));
  const requiredDeptLabelClass = (field, aliases = []) => `block text-[12px] font-semibold tracking-tight ${submitAttempted && isRequiredDeptMissing(field, aliases) ? 'text-red-700' : 'text-slate-700'}`;
  const requiredDeptSelectClass = (field, aliases = []) => `${selectClass} ${submitAttempted && isRequiredDeptMissing(field, aliases) ? 'border-red-400 ring-1 ring-red-200' : ''}`;
  const requiredMark = <span className="text-red-600">*</span>;


  const handleJobSelect = async (jobOrId) => {
    const jobId = jobOrId?.id || jobOrId;
    setSelectedJobId(jobId);
    if (!jobId) {
      setCore(buildDefaultCore(user));
      setDeptFields(buildDefaultDeptFields());
      setCurrentJob(null);
      return;
    }

    try {
      setLoading(true);
      const res = await api.get(`/jobs/${jobId}`);
      const job = normalizeDatesInObject(res.data);
      setCurrentJob(job);
      const coreData = marketingCoreFromJob(job);
      if (coreData.jobNo) {
        coreData.jobNo = coreData.jobNo.replace(/#/g, '').trim();
      }
      setCore(coreData);

      let loadedFields = {};
      if (showAllForms) {
        loadedFields = Object.assign({}, ...Object.values(job.fields || {}), ...Object.values(job.allDepartmentsData || {}));
      } else if (job.fields?.[primaryDept]) {
        loadedFields = job.fields[primaryDept];
      } else if (job.allDepartmentsData && job.allDepartmentsData[primaryDept]) {
        loadedFields = job.allDepartmentsData[primaryDept];
      } else if (job.fields && typeof job.fields === 'object') {
        loadedFields = Object.assign({}, ...Object.values(job.fields));
      }
      const finalLoadedFields = { ...(loadedFields || {}) };
      if (isMechanicalView) {
        const loggedInName = String(user?.name || user?.username || '').trim();
        if (loggedInName) {
          const mechAutoFields = [
            'Drawign Prepare',
            'Door and Service Plate Prepare Engineer Name',
            'DFT Prepare Engineer',
            'Programmer Engineer Name',
            'Name of Fabrication Engineer',
            'Name of Painter',
            'Name of Assembler',
            'Painting and Asembley Checked by Engineer',
          ];
          mechAutoFields.forEach((fKey) => {
            if (!String(finalLoadedFields[fKey] || '').trim()) {
              finalLoadedFields[fKey] = loggedInName;
            }
          });
        }
      }
      if (primaryDept === 'design' || (isAdmin && activeFormDept === 'design')) {
        const loggedInName = String(user?.name || user?.username || '').trim();
        if (loggedInName) {
          const designAutoFields = [
            'Drawing Submission Engineer Name',
            'BOM Prepare Engnieer Name',
            'Rev R0 GA Name of Peson',
            'Rev R0 SLD Name of Peson',
            'Rev R0 BOQ Name of Peson',
            'Rev R0 PDF Name of Peson',
          ];
          designAutoFields.forEach((fKey) => {
            if (!String(finalLoadedFields[fKey] || '').trim()) {
              finalLoadedFields[fKey] = loggedInName;
            }
          });
        }
      }
      setDeptFields(finalLoadedFields);

      // Auto-detect existing revisions
      const docs = ['GA', 'SLD', 'BOQ', 'CONTROL'];
      const detectedDocs = { GA: [0], SLD: [0], BOQ: [0], CONTROL: [0], PDF: [0] };
      docs.forEach(doc => {
        const revSet = new Set([0]);
        Object.keys(loadedFields || {}).forEach(k => {
          const m = k.match(new RegExp(`^Rev R(\\d+) ${doc}`, 'i'));
          if (m) revSet.add(parseInt(m[1], 10));
        });
        detectedDocs[doc] = Array.from(revSet).sort((a, b) => a - b);
      });
      const pdfSet = new Set([0]);
      Object.keys(loadedFields || {}).forEach(k => {
        const m = k.match(/^Rev R(\d+) PDF/i) || k.match(/Client Submission Date R(\d+)/i) || k.match(/CLIENT SUBMISSION DATE R(\d+)/i);
        if (m) pdfSet.add(parseInt(m[1], 10));
      });
      detectedDocs.PDF = Array.from(pdfSet).sort((a, b) => a - b);
      setDocRevisions(detectedDocs);

      if (job.fields?.myTask) {
        setMyTask({
          estimatedEffortHours: job.fields.myTask.estimatedEffortHours || '',
          taskStartDate: job.fields.myTask.taskStartDate || new Date().toISOString().split('T')[0],
          taskEndDate: job.fields.myTask.taskEndDate || '',
          taskTargetCompletionDate: job.fields.myTask.taskTargetCompletionDate || ''
        });
      }
      setIsTaskConfigured(true);
    } catch (err) {
      console.error('Failed to load selected job details:', err);
      setError('Could not load existing job details from database. Please try again.');
    } finally {
      setLoading(false);
    }
  };
  handleJobSelectRef.current = handleJobSelect;

  const renderCoreFieldsGrid = (extraFields = null) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 [&>*]:min-w-0">
      <div>
        <label className={canEditCore ? requiredLabelClass('core:jobNo') : labelClass}>
          Job Number {isJobNoRequired && requiredMark}
          {!id && canEditCore && hasUploadedFile && !hasValue(core.jobNo) && (
            <span className="ml-1.5 text-[10px] font-medium text-emerald-700">
              (Optional — file uploaded)
            </span>
          )}
          {!id && canEditCore && (() => {
            const count = (core.jobNo || '').split(/[\n,]+/).map(s => s.trim()).filter(Boolean).length;
            return count > 1 ? (
              <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">
                {count} jobs
              </span>
            ) : null;
          })()}
        </label>
        {canEditCore ? (
          <input
            required={isJobNoRequired}
            value={core.jobNo}
            onChange={e => handleCoreChange('jobNo', e.target.value)}
            className={inputClass}
            placeholder={
              !id
                ? (hasUploadedFile ? "Optional (using uploaded file)" : "e.g. RA101/01 or RA101/01, RA101/02")
                : "e.g. RA101/01"
            }
          />
        ) : (
          <input type="text" readOnly value={core.jobNo || '—'} className={`${inputClass} bg-gray-100 font-medium text-gray-800 cursor-not-allowed outline-none select-all`} />
        )}
      </div>
      <div>
        <label className={labelClass}>
          Panel Name (Name of Panel)
        </label>
        {canEditCore ? (
          <SearchableCreatableSelect
            value={core.panelName}
            onChange={val => handleCoreChange('panelName', val)}
            options={PANEL_NAME_OPTIONS}
            placeholder="Select or type panel name..."
            className={inputClass}
          />
        ) : (
          <input type="text" readOnly value={core.panelName || '—'} className={`${inputClass} bg-gray-100 font-medium text-gray-800 cursor-not-allowed outline-none`} />
        )}
      </div>
      <div>
        <label className={labelClass}>Quantity</label>
        {canEditCore ? (
          <input type="number" value={core.qty} onChange={e => handleCoreChange('qty', e.target.value)} className={inputClass} />
        ) : (
          <input type="text" readOnly value={core.qty || '1'} className={`${inputClass} bg-gray-100 font-medium text-gray-800 cursor-not-allowed outline-none`} />
        )}
      </div>
      <div>
        <label className={canEditCore ? requiredLabelClass('core:typeOfIndustries') : labelClass}>
          Industry Type {canEditCore && requiredMark}
        </label>
        {canEditCore ? (
          <SearchableCreatableSelect
            required
            value={core.typeOfIndustries}
            onChange={val => handleCoreChange('typeOfIndustries', val)}
            options={INDUSTRY_OPTIONS}
            placeholder="Select or type industry type..."
            className={inputClass}
          />
        ) : (
          <input type="text" readOnly value={core.typeOfIndustries || '—'} className={`${inputClass} bg-gray-100 font-medium text-gray-800 cursor-not-allowed outline-none`} />
        )}
      </div>
      <div>
        <label className={canEditCore ? requiredLabelClass('core:projectName') : labelClass}>
          Project Name {canEditCore && requiredMark}
        </label>
        {canEditCore ? (
          <input required value={core.projectName} onChange={e => handleCoreChange('projectName', e.target.value)} className={inputClass} placeholder="Project Name" />
        ) : (
          <input type="text" readOnly value={core.projectName || '—'} className={`${inputClass} bg-gray-100 font-medium text-gray-800 cursor-not-allowed outline-none select-all`} />
        )}
      </div>
      <div>
        <label className={labelClass}>Customer Name (Client)</label>
        {canEditCore ? (
          <SearchableCreatableSelect
            value={core.clientName}
            onChange={val => handleCoreChange('clientName', val)}
            options={CUSTOMER_NAME_OPTIONS}
            placeholder="Select or enter customer name..."
            className={inputClass}
          />
        ) : (
          <input type="text" readOnly value={core.clientName || '—'} className={`${inputClass} bg-gray-100 font-medium text-gray-800 cursor-not-allowed outline-none`} />
        )}
      </div>
      <div>
        <label className={labelClass}>Panel Type</label>
        {canEditCore ? (
          <SearchableCreatableSelect
            value={core.typeOfPanel}
            onChange={val => handleCoreChange('typeOfPanel', val)}
            options={PANEL_TYPE_OPTIONS}
            placeholder="Select or type panel type..."
            className={inputClass}
          />
        ) : (
          <input type="text" readOnly value={core.typeOfPanel || '—'} className={`${inputClass} bg-gray-100 font-medium text-gray-800 cursor-not-allowed outline-none`} />
        )}
      </div>
      <div>
        <label className={labelClass}>Project Complexity</label>
        {canEditCore ? (
          <select value={core.complexity || 'medium'} onChange={e => handleCoreChange('complexity', e.target.value)} className={selectClass}>
            <option value="low">Low Complexity (Standard)</option>
            <option value="medium">Medium Complexity (Normal)</option>
            <option value="high">High Complexity (Multi-tier)</option>
            <option value="critical">Critical (Special Inspection)</option>
          </select>
        ) : (
          <input type="text" readOnly value={core.complexity || 'medium'} className={`${inputClass} bg-gray-100 font-medium text-gray-800 cursor-not-allowed outline-none capitalize`} />
        )}
      </div>
      <div>
        <label className={labelClass}>Job Priority</label>
        {canEditCore ? (
          <select value={core.priority || 'normal'} onChange={e => handleCoreChange('priority', e.target.value)} className={selectClass}>
            <option value="urgent">Urgent (Fast-track Rush)</option>
            <option value="high">High Priority</option>
            <option value="normal">Normal / Medium</option>
            <option value="low">Low Priority</option>
          </select>
        ) : (
          <input type="text" readOnly value={core.priority || 'normal'} className={`${inputClass} bg-gray-100 font-medium text-gray-800 cursor-not-allowed outline-none capitalize`} />
        )}
      </div>
      <div>
        <label className={canEditCore ? requiredLabelClass('core:responsibleEnggName') : labelClass}>
          Responsible Engineer {canEditCore && requiredMark}
        </label>
        {canEditCore ? (
          <div className="mt-1">
            <SearchableUserSelect
              department="marketing"
              value={core.responsibleEnggName}
              assignedId={core.assignedEngineerId}
              placeholder="Select Responsible Engineer..."
              onChange={(name, id) => {
                handleCoreChange('responsibleEnggName', name);
                handleCoreChange('assignedEngineerId', id);
              }}
            />
          </div>
        ) : (
          <div className="mt-1 flex items-center gap-2 px-2.5 h-8 bg-gray-100 border border-slate-300 rounded-[7px] text-xs text-gray-800 font-medium cursor-not-allowed">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span>{core.responsibleEnggName || 'Not Assigned'}</span>
          </div>
        )}
      </div>
      <div>
        <label className={labelClass}>Purchase Order Date</label>
        {canEditCore ? (
          <input type="date" value={core.poDate} onChange={e => handleCoreChange('poDate', e.target.value)} className={inputClass} />
        ) : (
          <input type="text" readOnly value={core.poDate || '—'} className={`${inputClass} bg-gray-100 text-gray-800 cursor-not-allowed outline-none`} />
        )}
      </div>
      <div>
        <label className={labelClass}>Data Given to Design</label>
        {canEditCore ? (
          <input type="date" value={core.dataGivenToDesign} onChange={e => handleCoreChange('dataGivenToDesign', e.target.value)} className={inputClass} />
        ) : (
          <input type="text" readOnly value={core.dataGivenToDesign || '—'} className={`${inputClass} bg-gray-100 text-gray-800 cursor-not-allowed outline-none`} />
        )}
      </div>
      {extraFields}
    </div>
  );

  return (
    <div className="w-full space-y-4 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center space-x-3">
          <button onClick={() => navigate('/')} className="text-gray-500 hover:text-gray-700 cursor-pointer">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-lg font-bold text-gray-900 capitalize">
              {!isAdmin && primaryDept === 'design'
                ? 'Design Form'
                : !isAdmin && primaryDept === 'mechanical'
                  ? 'Mechanical Form'
                  : 'New Job'}
            </h1>
          </div>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs shrink-0">
          <span className="font-bold text-slate-900">{formatUserDisplayName(user)}</span>
          <span className="text-slate-300">&bull;</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#C8102E]/10 text-[#C8102E] border border-[#C8102E]/20 capitalize">
            {isAdmin ? 'Admin' : (primaryDept || 'User')}
          </span>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-[7px] text-xs">
          {error}
        </div>
      )}

      {/* Project & Job Management Header + 4 Summary Cards */}
      <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900">
              Project &amp; Job Management
            </h1>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {(() => {
            const list = existingJobs.length > 0 ? existingJobs : jobs;
            const projSet = new Set(projects.map((p) => (p.name || '').trim()).filter(Boolean));
            let planned = 0;
            let inProg = 0;
            list.forEach((j) => {
              projSet.add(getProjectName(j));
              const st = deriveJobPlanStatus(j);
              if (st === 'Planned') planned += 1;
              if (st === 'In Progress') inProg += 1;
            });
            const isDesignView = primaryDept === 'design' || (isAdmin && activeFormDept === 'design');
            const cards = [
              { label: 'Total Projects', value: projSet.size, Icon: FolderKanban, cls: 'bg-slate-100 text-slate-700' },
              { label: 'Total Jobs', value: list.length, Icon: Briefcase, cls: 'bg-red-50 text-[#C8102E]' },
              { label: 'Planned Jobs', value: planned, Icon: CalendarCheck2, cls: 'bg-slate-100 text-slate-700' },
              ...(!isDesignView
                ? [{ label: 'In Progress Jobs', value: inProg, Icon: Clock, cls: 'bg-[#F1F5F9] text-[#C8102E]' }]
                : [])
            ];
            return cards.map(({ label, value, Icon, cls }) => (
              <div key={label} className="rounded-xl border border-slate-200/90 bg-slate-50/60 px-3.5 py-2.5 min-h-[64px] flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold text-slate-500 block truncate">{label}</span>
                  <span className="text-lg font-bold text-slate-900 tabular-nums leading-tight block">{value}</span>
                </div>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${cls}`}>
                  <Icon size={15} />
                </div>
              </div>
            ));
          })()}
        </div>
      </div>

      {successMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2.5 rounded-[7px] text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage('')}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Universal Existing Job Pre-Fill Selector (All Users & Departments) */}
      <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 px-3 py-2 overflow-visible relative z-20 max-w-xl">
        <SearchableJobSelect
          jobs={
            isMechanicalView && !isAdmin
              ? jobs.filter((j) => {
                  const mechStatus = String(j?.departmentStatus?.mechanical || '').toLowerCase();
                  const lifeStatus = String(j?.status || j?.lifecycleStatus || '').toLowerCase();
                  return mechStatus !== 'completed' && lifeStatus !== 'completed';
                })
              : jobs
          }
          selectedJobId={selectedJobId}
          onSelectJob={(job) => {
            handleJobSelect(job.id);
            setShowExistingProjectSelection(false);
            if (!id && !hideMarketingPlanningButtons) {
              setPriorityInitialProject(getProjectName(job) || '');
              setIsPriorityModalOpen(true);
            }
          }}
          onClear={() => {
            setSelectedJobId('');
            setCore(buildDefaultCore(user));
            setDeptFields(buildDefaultDeptFields());
            setCurrentJob(null);
          }}
          loading={loading}
        />
      </div>

      {/* Read-Only Electrical Design — GA Details (Mechanical View Only, Shown After Selecting a Job) */}
      {isMechanicalView && Boolean(selectedJobId) && Boolean(currentJob) && (() => {
        const designData = currentJob?.fields?.design || currentJob?.allDepartmentsData?.design || {};
        const getCI = (key) => {
          if (designData[key] !== undefined && designData[key] !== null && String(designData[key]).trim() !== '') {
            return String(designData[key]).trim();
          }
          const lower = key.toLowerCase();
          const matchKey = Object.keys(designData).find((k) => k.toLowerCase() === lower);
          if (matchKey && designData[matchKey] !== undefined && designData[matchKey] !== null && String(designData[matchKey]).trim() !== '') {
            return String(designData[matchKey]).trim();
          }
          return '';
        };
        const gaRevs = [];
        for (let r = 0; r <= 10; r += 1) {
          const startDate = getCI(`Rev R${r} GA Start Date`);
          const endDate = getCI(`Rev R${r} GA End Date`);
          const person = getCI(`Rev R${r} GA Name of Peson`);
          const comment = getCI(`Rev R${r} GA Comment`);
          if (r === 0 || startDate || endDate || person || comment) {
            gaRevs.push({ r, startDate, endDate, person, comment });
          }
        }
        return (
          <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Electrical Design — GA Details
              </h3>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold border border-slate-200">
                Read-Only
              </span>
            </div>
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pb-3 border-b border-slate-100">
                <div>
                  <span className="block text-[11px] font-semibold text-slate-500">Planned Date</span>
                  <span className="text-xs font-semibold text-slate-900">{getCI('Design Planned Date') || '—'}</span>
                </div>
                <div>
                  <span className="block text-[11px] font-semibold text-slate-500">Drawing Submission Eng.</span>
                  <span className="text-xs font-semibold text-slate-900">{getCI('Drawing Submission Engineer Name') || '—'}</span>
                </div>
                <div>
                  <span className="block text-[11px] font-semibold text-slate-500">SO No. (ERP)</span>
                  <span className="text-xs font-semibold text-slate-900">{getCI('SO No. of ERP System') || '—'}</span>
                </div>
                <div>
                  <span className="block text-[11px] font-semibold text-slate-500">BOM Prep Eng.</span>
                  <span className="text-xs font-semibold text-slate-900">{getCI('BOM Prepare Engnieer Name') || '—'}</span>
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  GA Revisions
                </span>
                <div className="flex flex-wrap gap-3">
                    {gaRevs.map((rev) => (
                      <div key={rev.r} className="w-[260px] max-w-full rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 space-y-1.5">
                        <span className="inline-block text-[11px] font-bold text-[#C8102E]">
                          Rev R{rev.r}
                        </span>
                        <div className="space-y-1 text-xs">
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500 font-medium">Start Date:</span>
                            <span className="text-slate-900 font-semibold">{rev.startDate || '—'}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500 font-medium">End Date:</span>
                            <span className="text-slate-900 font-semibold">{rev.endDate || '—'}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500 font-medium">Person:</span>
                            <span className="text-slate-900 font-semibold">{rev.person || '—'}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500 font-medium">Comments:</span>
                            <span className="text-slate-900 font-semibold">{rev.comment || '—'}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <form ref={formTopRef} onSubmit={handleSubmit} className="space-y-4">

        {/* 1. Core Job Details (Shown once: inside Marketing section when on Marketing tab, or here for other department tabs) */}
        {!isUnifiedMarketingUser && !(isAdmin && activeFormDept === 'marketing') && (
        <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 overflow-visible">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 rounded-t-[9px] flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Core Job Details</h3>
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
              canEditCore ? 'bg-red-50 text-[#9E0B22] border border-red-200' : 'bg-slate-100 text-slate-600 border border-slate-200'
            }`}>
              {canEditCore ? 'Editable (Admin Only)' : 'Read-Only (Admin Only)'}
            </span>
          </div>
          <div className="p-4 sm:p-5">
            {renderCoreFieldsGrid()}
          </div>
        </div>
        )}

        {/* Department-Wise Form Switcher (Admin Only — Right After Core Job Details) */}
        {isAdmin && (
          <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {TRACKED_DEPARTMENTS.map((dept) => {
                const isSelected = activeFormDept === dept.key;
                return (
                  <button
                    key={dept.key}
                    type="button"
                    onClick={() => setActiveFormDept(dept.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                      isSelected
                        ? 'bg-[#C8102E] text-white shadow-xs'
                        : 'bg-slate-50 text-slate-600 hover:bg-[#F8FAFC] hover:text-[#C8102E] border border-slate-200/80'
                    }`}
                  >
                    {dept.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Planning / Task Step 1 Bar + Saved Summary (Must be completed before Form) */}
        <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <CheckSquare size={15} className="text-[#C8102E] shrink-0" />
              <h3 className="text-sm font-bold text-slate-900">Planning / Task</h3>
              <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${
                isTaskConfigured
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-100 text-[#C8102E] border-[#C8102E]/30'
              }`}>
                {isTaskConfigured ? 'Completed' : 'Step 1 Required'}
              </span>
            </div>
            {isTaskConfigured ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span>
                  <strong className="text-slate-800">Start Date:</strong> {myTask.taskStartDate || '-'}
                </span>
                <span>
                  <strong className="text-slate-800">{getNextTargetCompletionLabel(isAdmin ? activeFormDept : primaryDept)}:</strong>{' '}
                  {myTask.taskTargetCompletionDate || '-'}
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Complete Planning / Task first (Start Date &amp; Target Completion) to unlock and start the form.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setTaskModalError('');
              setTaskModalDraft({ ...myTask });
              setIsTaskModalOpen(true);
            }}
            className="h-8 px-3.5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <CheckSquare size={13} />
            <span>{isTaskConfigured ? 'Edit Planning / Task' : 'Set Planning / Task'}</span>
          </button>
        </div>

        {isTaskConfigured && (
        <>
        {/* Marketing New Form (Full Width — Upload Excel / PDF opens in Pop-Up) */}
        {(isAdmin ? activeFormDept === 'marketing' : isMarketing) && !showExistingProjectSelection && (
        <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 overflow-visible">
          <div className="w-full px-4 py-2.5 border-b border-slate-200 bg-slate-50 rounded-t-[9px] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMarketingExpanded((p) => !p)}
              className="flex items-center gap-2 min-w-0 cursor-pointer"
            >
              {marketingExpanded ? <ChevronDown size={15} className="text-slate-600 shrink-0" /> : <ChevronRight size={15} className="text-slate-600 shrink-0" />}
              <h3 className="text-sm font-bold text-slate-900 truncate">Marketing New Form</h3>
              {excelAutoFilled && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold shrink-0">
                  <CheckCircle2 size={10} />
                  <span>Auto-filled from Excel</span>
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setIsUploadModalOpen(true)}
              className="h-8 px-3 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 shadow-2xs"
            >
              <Plus size={13} />
              <span>Upload Excel / PDF</span>
              {(excelPanelRows.length > 0 || pendingPdfFile) && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-white text-[#C8102E] text-[10px] font-black leading-none">
                  {excelPanelRows.length > 0 ? excelPanelRows.length : 'PDF'}
                </span>
              )}
            </button>
          </div>

          {marketingExpanded && (
          <div className="p-4 sm:p-5">
            {renderCoreFieldsGrid(
              <>
                <div>
                  <label className={labelClass}>Purchase Order Number</label>
                  <input value={core.poNo} onChange={e => handleCoreChange('poNo', e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Contact Person</label>
                  <input value={core.contactPerson} onChange={e => handleCoreChange('contactPerson', e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Contact Number</label>
                  <input value={deptFields['Contact Number'] || ''} onChange={e => handleDeptChange('Contact Number', e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Delivery Period</label>
                  <input value={core.deliveryPeriod} onChange={e => handleCoreChange('deliveryPeriod', e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Delivery Date</label>
                  <input type="date" value={core.deliveryDate} onChange={e => handleCoreChange('deliveryDate', e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Transportation Details</label>
                  <select
                    value={deptFields['Transportation'] || ''}
                    onChange={e => handleDeptChange('Transportation', e.target.value)}
                    className={selectClass}
                  >
                    <option value="">Select transportation...</option>
                    {deptFields['Transportation'] &&
                      !MARKETING_TRANSPORT_OPTIONS.includes(deptFields['Transportation']) && (
                        <option value={deptFields['Transportation']}>
                          {deptFields['Transportation']}
                        </option>
                      )}
                    {MARKETING_TRANSPORT_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Packing Requirements</label>
                  <select
                    value={
                      deptFields['Packing'] && !/^\d{4}-\d{2}-\d{2}$/.test(String(deptFields['Packing']).trim())
                        ? deptFields['Packing']
                        : ''
                    }
                    onChange={e => handleDeptChange('Packing', e.target.value)}
                    className={selectClass}
                  >
                    <option value="">Select packing...</option>
                    {deptFields['Packing'] &&
                      !/^\d{4}-\d{2}-\d{2}$/.test(String(deptFields['Packing']).trim()) &&
                      !MARKETING_PACKING_OPTIONS.includes(deptFields['Packing']) && (
                        <option value={deptFields['Packing']}>
                          {deptFields['Packing']}
                        </option>
                      )}
                    {MARKETING_PACKING_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Inspection Call Required</label>
                  <select value={deptFields['Inspection Call Required'] || ''} onChange={e => handleDeptChange('Inspection Call Required', e.target.value)} className={selectClass}>
                    <option value="">Select...</option>
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Inspection Call Date</label>
                  <input type="date" value={deptFields['Inspection Call date'] || ''} onChange={e => handleDeptChange('Inspection Call date', e.target.value)} className={inputClass} />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Delivery Address</label>
                  <textarea
                    rows={2}
                    value={core.deliveryAddress}
                    onChange={e => handleCoreChange('deliveryAddress', e.target.value)}
                    className={textareaClass}
                    placeholder="Enter delivery address..."
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Marketing Remarks</label>
                  <textarea
                    rows={2}
                    value={deptFields['Marketing Remarks'] || ''}
                    onChange={e => handleDeptChange('Marketing Remarks', e.target.value)}
                    className={textareaClass}
                    placeholder="Enter marketing remarks..."
                  />
                </div>
              </>
            )}
          </div>
          )}
        </div>
        )}

        {(isAdmin ? activeFormDept === 'design' : primaryDept === 'design') && (
          <div className="space-y-4">
            <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 bg-emerald-50">
                <h3 className="text-sm font-bold text-emerald-900">Electrical Form</h3>
              </div>
              <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 [&>*]:min-w-0">
              <div>
                <label className={labelClass}>Planned Date</label>
                <input type="date" value={deptFields['Design Planned Date'] || ''} onChange={e => handleDeptChange('Design Planned Date', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Drawing Submission Date</label>
                <input type="date" value={deptFields['Drawing Submission Date'] || ''} onChange={e => handleDeptChange('Drawing Submission Date', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={requiredDeptLabelClass('Drawing Submission Engineer Name')}>Drawing Submission Engineer Name {requiredMark}</label>
                <select value={deptFields['Drawing Submission Engineer Name'] || ''} onChange={e => handleDeptChange('Drawing Submission Engineer Name', e.target.value)} className={requiredDeptSelectClass('Drawing Submission Engineer Name')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.design.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div>
                <label className={labelClass}>Final Approved Drawings Received Date</label>
                <input type="date" value={deptFields['Final Approved Drawings Received Date'] || ''} onChange={e => handleDeptChange('Final Approved Drawings Received Date', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>BOM Released To Purchase</label>
                <input type="date" value={deptFields['BOM Released To Purchase'] || deptFields['BOM Released To ERP System'] || ''} onChange={e => handleDeptChange('BOM Released To Purchase', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>SO No. of ERP System</label>
                <input type="text" value={deptFields['SO No. of ERP System'] || ''} onChange={e => handleDeptChange('SO No. of ERP System', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={requiredDeptLabelClass('BOM Prepare Engnieer Name')}>BOM Prepare Engnieer Name {requiredMark}</label>
                <select value={deptFields['BOM Prepare Engnieer Name'] || ''} onChange={e => handleDeptChange('BOM Prepare Engnieer Name', e.target.value)} className={requiredDeptSelectClass('BOM Prepare Engnieer Name')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.design.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 bg-emerald-100/70 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-emerald-950">Drawing Submission Date and Engineer Name</h3>
                <p className="text-[11px] text-emerald-800 mt-0.5">Manage revisions (+ / -) independently for GA, CS / SLD, BOM / Indenting, and CONTROL</p>
              </div>
            </div>

            <div className="p-3.5 sm:p-4 space-y-3">
              {['GA', 'SLD', 'BOQ', 'CONTROL'].map(doc => {
                const revs = docRevisions[doc] || [0];
                const maxRev = Math.max(...revs, 0);
                const docLabel = DOC_TRACK_LABELS[doc] || doc;

                return (
                  <div key={doc} className="p-4 border border-gray-200 rounded-xl bg-gray-50/70 space-y-3">
                    <div className="flex items-center justify-between border-b border-gray-200/80 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-sm text-green-900 bg-green-200 px-2.5 py-0.5 rounded-md">
                          {docLabel}
                        </span>
                        <span className="text-xs text-gray-500 font-medium">
                          Revisions: {revs.map(r => `R${r}`).join(', ')}
                        </span>
                      </div>
                    </div>

                    {revs.map(rev => {
                      const startKey = `Rev R${rev} ${doc} START DATE`;
                      const endKey = `Rev R${rev} ${doc} END DATE`;
                      const personKey = `Rev R${rev} ${doc} Name of Peson`;
                      const commentKey = `Rev R${rev} ${doc} Comment`;
                      const oldStartKey = `Rev R${rev} ${doc} Start Date`;
                      const oldEndKey = `Rev R${rev} ${doc} End Date`;
                      const oldPersonKey = `Rev R${rev} ${doc} Name of Person`;

                      return (
                        <div
                          key={rev}
                          className={`grid grid-cols-1 md:grid-cols-[90px_repeat(2,minmax(0,1fr))_minmax(0,1.1fr)_minmax(0,1fr)_auto] gap-3 items-end p-3 rounded-lg border transition-all ${
                            rev === 0 ? 'bg-white border-gray-200' : 'bg-green-50/60 border-green-200'
                          }`}
                        >
                          <div className="md:pb-2.5">
                            <span className={`inline-flex items-center text-xs font-bold px-2.5 py-1 rounded-full ${
                              rev === 0 ? 'bg-gray-100 text-gray-700' : 'bg-green-700 text-white'
                            }`}>
                              Rev R{rev}
                            </span>
                          </div>

                          <div>
                            <label className={labelClass}>Rev R{rev} {docLabel} START DATE</label>
                            <input
                              type="date"
                              value={deptFields[startKey] || deptFields[oldStartKey] || ''}
                              onChange={e => handleDeptChange(startKey, e.target.value)}
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className={doc === 'GA' && rev === 0 && !hasAnyR0PersonFilled() ? requiredDeptLabelClass(personKey, [oldPersonKey]) : labelClass}>
                              Name of Peson {doc === 'GA' && rev === 0 ? requiredMark : null}
                            </label>
                            <select
                              value={deptFields[personKey] || deptFields[oldPersonKey] || ''}
                              onChange={e => handleDeptChange(personKey, e.target.value)}
                              className={doc === 'GA' && rev === 0 && !hasAnyR0PersonFilled() ? requiredDeptSelectClass(personKey, [oldPersonKey]) : selectClass}
                            >
                              <option value="">-- Select --</option>
                              {DEPARTMENT_USER_OPTIONS.design.map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className={labelClass}>Comments</label>
                            <select
                              value={deptFields[commentKey] || ''}
                              onChange={e => handleDeptChange(commentKey, e.target.value)}
                              className={selectClass}
                            >
                              <option value="">-- Select --</option>
                              {REVISION_COMMENT_OPTIONS.map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>

                          {/* + and - Action Buttons for this document row */}
                          <div className="flex items-center gap-1.5 md:pb-1">
                            {rev > 0 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveDocRevision(doc, rev)}
                                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-bold text-red-700 bg-red-100 hover:bg-red-200 border border-red-300 rounded-lg transition-colors cursor-pointer shadow-xs"
                                title={`Remove Rev R${rev} for ${docLabel}`}
                              >
                                <Minus size={14} className="stroke-[2.5]" />
                                <span>-</span>
                              </button>
                            )}

                            {rev === maxRev && (
                              <button
                                type="button"
                                onClick={() => handleAddDocRevision(doc)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-green-900 bg-green-200 hover:bg-green-300 border border-green-400 rounded-lg transition-colors cursor-pointer shadow-xs"
                                title={`Add Rev R${rev + 1} for ${docLabel}`}
                              >
                                <Plus size={14} className="stroke-[2.5]" />
                                <span>+ {docLabel} R{rev + 1}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              {/* PDF and Client Submission Section with Revisions */}
              <div className="p-4 border border-green-200 rounded-xl bg-green-50/50 space-y-3">
                <div className="flex items-center justify-between border-b border-green-200/80 pb-2">
                  <span className="font-extrabold text-sm text-green-900">PDF & Client Submission</span>
                  <span className="text-xs text-gray-500 font-medium">
                    Revisions: {(docRevisions.PDF || [0]).map(r => `R${r}`).join(', ')}
                  </span>
                </div>

                {(docRevisions.PDF || [0]).map(rev => {
                  const maxPdfRev = Math.max(...(docRevisions.PDF || [0]), 0);
                  return (
                    <div
                      key={rev}
                      className="grid grid-cols-1 md:grid-cols-[90px_repeat(5,minmax(0,1fr))_auto] gap-3 items-end p-3 rounded-lg border border-green-200/80 bg-white"
                    >
                      <div className="md:pb-2.5">
                        <span className={`inline-flex items-center text-xs font-bold px-2.5 py-1 rounded-full ${
                          rev === 0 ? 'bg-gray-100 text-gray-700' : 'bg-green-700 text-white'
                        }`}>
                          Rev R{rev}
                        </span>
                      </div>

                      <div>
                        <label className={labelClass}>Rev R{rev} PDF</label>
                        <input
                          type="date"
                          value={deptFields[`Rev R${rev} PDF`] || ''}
                          onChange={e => handleDeptChange(`Rev R${rev} PDF`, e.target.value)}
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className={labelClass}>
                          Name of Peson
                        </label>
                        <select
                          value={deptFields[`Rev R${rev} PDF Name of Peson`] || deptFields[`Rev R${rev} PDF Name of Person`] || deptFields[`Rev R${rev} PDF Name`] || ''}
                          onChange={e => handleDeptChange(`Rev R${rev} PDF Name of Peson`, e.target.value)}
                          className={selectClass}
                        >
                          <option value="">-- Select --</option>
                          {DEPARTMENT_USER_OPTIONS.design.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className={labelClass}>Rev R{rev} PDF Status</label>
                        <select
                          value={deptFields[`Rev R${rev} PDF Status`] || ''}
                          onChange={e => handleDeptChange(`Rev R${rev} PDF Status`, e.target.value)}
                          className={selectClass}
                        >
                          <option value="">Select...</option>
                          <option value="Submitted">Submitted</option>
                          <option value="Approved">Approved</option>
                          <option value="N/A">N/A</option>
                        </select>
                      </div>

                      <div>
                        <label className={labelClass}>Comments</label>
                        <select
                          value={deptFields[`Rev R${rev} PDF Comment`] || ''}
                          onChange={e => handleDeptChange(`Rev R${rev} PDF Comment`, e.target.value)}
                          className={selectClass}
                        >
                          <option value="">-- Select --</option>
                          {REVISION_COMMENT_OPTIONS.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-1.5 md:pb-1">
                        {rev > 0 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDocRevision('PDF', rev)}
                            className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-bold text-red-700 bg-red-100 hover:bg-red-200 border border-red-300 rounded-lg transition-colors cursor-pointer shadow-xs"
                            title={`Remove Rev R${rev} PDF`}
                          >
                            <Minus size={14} className="stroke-[2.5]" />
                            <span>-</span>
                          </button>
                        )}

                        {rev === maxPdfRev && (
                          <button
                            type="button"
                            onClick={() => handleAddDocRevision('PDF')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-green-900 bg-green-200 hover:bg-green-300 border border-green-400 rounded-lg transition-colors cursor-pointer shadow-xs"
                            title={`Add Rev R${rev + 1} PDF`}
                          >
                            <Plus size={14} className="stroke-[2.5]" />
                            <span>+ PDF R{rev + 1}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 bg-emerald-50">
              <h3 className="text-sm font-bold text-emerald-900">Fabrication Release, Door Details, Execution &amp; As-Built</h3>
            </div>
            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 [&>*]:min-w-0">
              <div>
                <label className={labelClass}>Fabrication Release Date</label>
                <input type="date" value={deptFields['Fabrication Release Date'] || ''} onChange={e => handleDeptChange('Fabrication Release Date', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Swati / Oursource Fabricator Name</label>
                <select value={deptFields['Swati / Oursource Fabricator Name'] || deptFields['Swati / Outsource'] || ''} onChange={e => handleDeptChange('Swati / Oursource Fabricator Name', e.target.value)} className={selectClass}>
                  <option value="">-- Select --</option>
                  {mergeCanonicalOptions(
                    FABRICATOR_VENDOR_OPTIONS,
                    [deptFields['Swati / Oursource Fabricator Name'] || deptFields['Swati / Outsource']],
                    { filterCombos: false }
                  ).map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div>
                <label className={requiredDeptLabelClass('Fabrication Prepare Engnieer Name')}>Fabrication Prepare Engnieer Name {requiredMark}</label>
                <select value={deptFields['Fabrication Prepare Engnieer Name'] || ''} onChange={e => handleDeptChange('Fabrication Prepare Engnieer Name', e.target.value)} className={requiredDeptSelectClass('Fabrication Prepare Engnieer Name')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.design.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div>
                <label className={labelClass}>Door Details Sent Date</label>
                <input type="date" value={deptFields['Door Details Sent Date'] || ''} onChange={e => handleDeptChange('Door Details Sent Date', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={requiredDeptLabelClass('Door Details Prepare Engineer Name')}>Door Details Prepare Engineer {requiredMark}</label>
                <select value={deptFields['Door Details Prepare Engineer Name'] || ''} onChange={e => handleDeptChange('Door Details Prepare Engineer Name', e.target.value)} className={requiredDeptSelectClass('Door Details Prepare Engineer Name')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.design.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div>
                <label className={labelClass}>EXECUTION FILE DATE</label>
                <input type="date" value={deptFields['EXECUTION FILE DATE'] || deptFields['Execution File Date'] || ''} onChange={e => handleDeptChange('EXECUTION FILE DATE', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={requiredDeptLabelClass('EXECUTION (PDF) PREPARED ENGINEER', ['Execution (PDF)'])}>EXECUTION (PDF) PREPARED ENGINEER {requiredMark}</label>
                <select value={deptFields['EXECUTION (PDF) PREPARED ENGINEER'] || deptFields['Execution (PDF)'] || ''} onChange={e => handleDeptChange('EXECUTION (PDF) PREPARED ENGINEER', e.target.value)} className={requiredDeptSelectClass('EXECUTION (PDF) PREPARED ENGINEER', ['Execution (PDF)'])}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.design.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div>
                <label className={labelClass}>AS BUILT SUBMISSION DATE</label>
                <input type="date" value={deptFields['AS BUILT SUBMISSION DATE'] || deptFields['As Built Submission'] || ''} onChange={e => handleDeptChange('AS BUILT SUBMISSION DATE', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={requiredDeptLabelClass('AS BUILT PREPARED BY ENGINEER (PRODUCTION)', ['As Built Prepared By'])}>AS BUILT PREPARED BY ENGINEER (PRODUCTION) {requiredMark}</label>
                <select value={deptFields['AS BUILT PREPARED BY ENGINEER (PRODUCTION)'] || deptFields['As Built Prepared By'] || ''} onChange={e => handleDeptChange('AS BUILT PREPARED BY ENGINEER (PRODUCTION)', e.target.value)} className={requiredDeptSelectClass('AS BUILT PREPARED BY ENGINEER (PRODUCTION)', ['As Built Prepared By'])}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.production.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div>
                <label className={requiredDeptLabelClass('AS BUILT(PDF) PREPARED BY ENGINEER (DESIGN)', ['As Built (PDF) Prepared By'])}>AS BUILT(PDF) PREPARED BY ENGINEER (DESIGN) {requiredMark}</label>
                <select value={deptFields['AS BUILT(PDF) PREPARED BY ENGINEER (DESIGN)'] || deptFields['As Built (PDF) Prepared By'] || ''} onChange={e => handleDeptChange('AS BUILT(PDF) PREPARED BY ENGINEER (DESIGN)', e.target.value)} className={requiredDeptSelectClass('AS BUILT(PDF) PREPARED BY ENGINEER (DESIGN)', ['As Built (PDF) Prepared By'])}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.design.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
            </div>
          </div>
        </div>
        )}

        {(isAdmin ? activeFormDept === 'purchase' : primaryDept === 'purchase') && (
          <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 bg-purple-50">
              <h3 className="text-sm font-bold text-purple-900">Procurement Details</h3>
            </div>
            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 [&>*]:min-w-0">
              <div>
                <label className={labelClass}>Switchgear PO Number</label>
                <input type="text" value={deptFields['Switchgear PO Number'] || ''} onChange={e => handleDeptChange('Switchgear PO Number', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Switchgear Date</label>
                <input type="date" value={deptFields['Switchgear Date'] || ''} onChange={e => handleDeptChange('Switchgear Date', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Misc PO Number</label>
                <input type="text" value={deptFields['Misc PO Number'] || ''} onChange={e => handleDeptChange('Misc PO Number', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Misc Date</label>
                <input type="date" value={deptFields['Misc Date'] || ''} onChange={e => handleDeptChange('Misc Date', e.target.value)} className={inputClass} />
              </div>
            </div>
          </div>
        )}

        {(isAdmin ? activeFormDept === 'mechanical' : primaryDept === 'mechanical') && (
          <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 bg-amber-50">
              <h3 className="text-sm font-bold text-amber-900">Design - Mechanical</h3>
            </div>
            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 [&>*]:min-w-0">
              
              <div className="col-span-full border-b border-amber-100 pb-1.5 mb-1">
                <h4 className="text-xs font-bold text-amber-900 uppercase tracking-wide">Drawing & Programming</h4>
              </div>
              
              <div><label className={labelClass}>Drawing start Date</label><input type="date" value={deptFields['Drawing start Date'] || ''} onChange={e => handleDeptChange('Drawing start Date', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Drawing Complete Date and Release to Programme</label><input type="date" value={deptFields['Drawing Complete Date'] || ''} onChange={e => handleDeptChange('Drawing Complete Date', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={requiredDeptLabelClass('Drawign Prepare')}>Drawing Prepare {requiredMark}</label>
                <select value={deptFields['Drawign Prepare'] || ''} onChange={e => handleDeptChange('Drawign Prepare', e.target.value)} className={requiredDeptSelectClass('Drawign Prepare')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.mechanical.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              
              <div><label className={labelClass}>Door and Service Plate Programing Date</label><input type="date" value={deptFields['Door and Service Plate'] || ''} onChange={e => handleDeptChange('Door and Service Plate', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={requiredDeptLabelClass('Door and Service Plate Prepare Engineer Name')}>Door & Service Plate Prepare Engineer {requiredMark}</label>
                <select value={deptFields['Door and Service Plate Prepare Engineer Name'] || ''} onChange={e => handleDeptChange('Door and Service Plate Prepare Engineer Name', e.target.value)} className={requiredDeptSelectClass('Door and Service Plate Prepare Engineer Name')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.mechanical.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div><label className={labelClass}>Drafting File Handover Date</label><input type="date" value={deptFields['Drafting File Handover Date'] || ''} onChange={e => handleDeptChange('Drafting File Handover Date', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={requiredDeptLabelClass('DFT Prepare Engineer')}>DFT Prepare Engineer {requiredMark}</label>
                <select value={deptFields['DFT Prepare Engineer'] || ''} onChange={e => handleDeptChange('DFT Prepare Engineer', e.target.value)} className={requiredDeptSelectClass('DFT Prepare Engineer')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.mechanical.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              
              <div><label className={labelClass}>Release to programme</label><input type="date" value={deptFields['Release to programme'] || ''} onChange={e => handleDeptChange('Release to programme', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Programme Start date</label><input type="date" value={deptFields['Programme Start date'] || ''} onChange={e => handleDeptChange('Programme Start date', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Programme End date</label><input type="date" value={deptFields['Programme End date'] || ''} onChange={e => handleDeptChange('Programme End date', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={requiredDeptLabelClass('Programmer Engineer Name')}>Programmer Engineer {requiredMark}</label>
                <select value={deptFields['Programmer Engineer Name'] || ''} onChange={e => handleDeptChange('Programmer Engineer Name', e.target.value)} className={requiredDeptSelectClass('Programmer Engineer Name')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.mechanical.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              
              <div><label className={labelClass}>Programming release to punching & Laser date</label><input type="date" value={deptFields['Programming release to punching & Laser date'] || deptFields['Programming release to'] || ''} onChange={e => { handleDeptChange('Programming release to punching & Laser date', e.target.value); handleDeptChange('Programming release to', e.target.value); }} className={inputClass} /></div>
              <div><label className={labelClass}>Puching & Laser Start</label><input type="date" value={deptFields['Puching & Laser Start'] || ''} onChange={e => handleDeptChange('Puching & Laser Start', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Puchnig & Laser End</label><input type="date" value={deptFields['Puching & Laser End'] || ''} onChange={e => handleDeptChange('Puching & Laser End', e.target.value)} className={inputClass} /></div>

              <div className="col-span-full border-t border-orange-100 pt-4 mt-2">
                <h4 className="text-sm font-bold text-orange-900 uppercase tracking-wide">Fabrication</h4>
              </div>

              <div><label className={labelClass}>Bending start date</label><input type="date" value={deptFields['Bending start date'] || ''} onChange={e => handleDeptChange('Bending start date', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Bending complete</label><input type="date" value={deptFields['Bending complete'] || ''} onChange={e => handleDeptChange('Bending complete', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Welding start date</label><input type="date" value={deptFields['Welding start date'] || ''} onChange={e => handleDeptChange('Welding start date', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Welding complete</label><input type="date" value={deptFields['Welding complete'] || ''} onChange={e => handleDeptChange('Welding complete', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={requiredDeptLabelClass('Name of Fabricator')}>Name of Fabricator {requiredMark}</label>
                <select value={deptFields['Name of Fabricator'] || ''} onChange={e => handleDeptChange('Name of Fabricator', e.target.value)} className={requiredDeptSelectClass('Name of Fabricator')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.mechanical.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div>
                <label className={requiredDeptLabelClass('Name of Fabrication Engineer')}>Name of Fabrication {requiredMark}</label>
                <select value={deptFields['Name of Fabrication Engineer'] || ''} onChange={e => handleDeptChange('Name of Fabrication Engineer', e.target.value)} className={requiredDeptSelectClass('Name of Fabrication Engineer')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.mechanical.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div><label className={labelClass}>Release to Painting</label><input type="date" value={deptFields['Release to Painting'] || ''} onChange={e => handleDeptChange('Release to Painting', e.target.value)} className={inputClass} /></div>

              <div><label className={labelClass}>Recived to painting</label><input type="date" value={deptFields['Recived to painting'] || ''} onChange={e => handleDeptChange('Recived to painting', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={requiredDeptLabelClass('Name of painter')}>Name of painter {requiredMark}</label>
                <select value={deptFields['Name of painter'] || ''} onChange={e => handleDeptChange('Name of painter', e.target.value)} className={requiredDeptSelectClass('Name of painter')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.mechanical.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div><label className={labelClass}>Panel Assembly Start Date</label><input type="date" value={deptFields['Panel Assembly Start'] || ''} onChange={e => handleDeptChange('Panel Assembly Start', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Panel Assembly Complete Date</label><input type="date" value={deptFields['Panel Assembly Complete'] || ''} onChange={e => handleDeptChange('Panel Assembly Complete', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={requiredDeptLabelClass('Name of Assembler')}>Name of Assembler {requiredMark}</label>
                <select value={deptFields['Name of Assembler'] || ''} onChange={e => handleDeptChange('Name of Assembler', e.target.value)} className={requiredDeptSelectClass('Name of Assembler')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.mechanical.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div>
                <label className={requiredDeptLabelClass('Painting and Asembley Responsible Job engg. Name')}>Painting and Asembley {requiredMark}</label>
                <select value={deptFields['Painting and Asembley Responsible Job engg. Name'] || ''} onChange={e => handleDeptChange('Painting and Asembley Responsible Job engg. Name', e.target.value)} className={requiredDeptSelectClass('Painting and Asembley Responsible Job engg. Name')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.mechanical.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
            </div>
          </div>
        )}

        {(isAdmin ? activeFormDept === 'production' : (primaryDept === 'production' || primaryDept === 'dispatch' || primaryDept === 'qc')) && (
          <div className="bg-white rounded-[9px] shadow-2xs border border-slate-200 overflow-hidden space-y-4">
            <div className="px-4 py-2.5 border-b border-slate-200 bg-emerald-50">
              <h3 className="text-sm font-bold text-emerald-900">Production, QC & Dispatch Details</h3>
            </div>
            
            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 [&>*]:min-w-0">
              <div>
                <label className={requiredDeptLabelClass('Responsible Job Engineer')}>Responsible Job engg. Name {requiredMark}</label>
                <select value={deptFields['Responsible Job Engineer'] || ''} onChange={e => handleDeptChange('Responsible Job Engineer', e.target.value)} className={requiredDeptSelectClass('Responsible Job Engineer')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.production.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div><label className={labelClass}>Busbar work start date</label><input type="date" value={deptFields['Busbar Work Start Date'] || ''} onChange={e => handleDeptChange('Busbar Work Start Date', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Busbar work complete</label><input type="date" value={deptFields['Busbar Work Complete Date'] || ''} onChange={e => handleDeptChange('Busbar Work Complete Date', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={requiredDeptLabelClass('Responsible Fitter')}>Name of responsible Fiter {requiredMark}</label>
                <select value={deptFields['Responsible Fitter'] || ''} onChange={e => handleDeptChange('Responsible Fitter', e.target.value)} className={requiredDeptSelectClass('Responsible Fitter')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.production.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div><label className={labelClass}>Wiring start Date</label><input type="date" value={deptFields['Wiring Start Date'] || ''} onChange={e => handleDeptChange('Wiring Start Date', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Wiring Complete Date</label><input type="date" value={deptFields['Wiring Complete Date'] || ''} onChange={e => handleDeptChange('Wiring Complete Date', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={requiredDeptLabelClass('Responsible Wireman')}>Name of ressponsible wireman {requiredMark}</label>
                <select value={deptFields['Responsible Wireman'] || ''} onChange={e => handleDeptChange('Responsible Wireman', e.target.value)} className={requiredDeptSelectClass('Responsible Wireman')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.production.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div><label className={labelClass}>Testing start date</label><input type="date" value={deptFields['Testing Start Date'] || ''} onChange={e => handleDeptChange('Testing Start Date', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Testing completedate</label><input type="date" value={deptFields['Testing Complete Date'] || ''} onChange={e => handleDeptChange('Testing Complete Date', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={requiredDeptLabelClass('Testing Done By Engineer')}>Testing done by engg. {requiredMark}</label>
                <select value={deptFields['Testing Done By Engineer'] || ''} onChange={e => handleDeptChange('Testing Done By Engineer', e.target.value)} className={requiredDeptSelectClass('Testing Done By Engineer')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.qcDispatch.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div><label className={labelClass}>Actual Inspection date</label><input type="date" value={deptFields['Actual Inspection Date'] || ''} onChange={e => handleDeptChange('Actual Inspection Date', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Compliance/ Dispatch clearence Date</label><input type="date" value={deptFields['Compliance / Dispatch Clearance Date'] || ''} onChange={e => handleDeptChange('Compliance / Dispatch Clearance Date', e.target.value)} className={inputClass} /></div>
              
              <div className="col-span-full border-t border-gray-100 pt-4 mt-2">
                <h4 className="font-bold text-gray-700 mb-4">Dispatch Planning</h4>
              </div>
              <div><label className={labelClass}>Packing start date</label><input type="date" value={deptFields['Packing Start Date'] || ''} onChange={e => handleDeptChange('Packing Start Date', e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Packing complete date</label><input type="date" value={deptFields['Packing Complete Date'] || ''} onChange={e => handleDeptChange('Packing Complete Date', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={requiredDeptLabelClass('Name of Responsible Person Checked Before Packing')}>Name of responsible person cheked {requiredMark}</label>
                <select value={deptFields['Name of Responsible Person Checked Before Packing'] || ''} onChange={e => handleDeptChange('Name of Responsible Person Checked Before Packing', e.target.value)} className={requiredDeptSelectClass('Name of Responsible Person Checked Before Packing')}>
                  <option value="">-- Select --</option>
                  {DEPARTMENT_USER_OPTIONS.qcDispatch.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
              <div><label className={labelClass}>Dispatch date</label><input type="date" value={deptFields['Dispatch Date'] || ''} onChange={e => handleDeptChange('Dispatch Date', e.target.value)} className={inputClass} /></div>
              <div>
                <label className={labelClass}>Dispatch Status</label>
                <select value={deptFields['Dispatch Status'] || ''} onChange={e => handleDeptChange('Dispatch Status', e.target.value)} className={selectClass}>
                  <option value="">Select...</option>
                  <option value="Planned">Planned</option>
                  <option value="Dispatched">Dispatched</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Compact Action Footer */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-full sm:w-auto px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-[7px] text-xs font-semibold transition-colors text-center cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={(e) => handleSubmit(e, false)}
            disabled={saving}
            className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-5 py-2 bg-[#C8102E] hover:bg-[#9E0B22] text-white rounded-[7px] text-xs font-semibold disabled:opacity-50 transition-all shadow-xs cursor-pointer"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            <span>{saving ? 'Creating Job...' : 'Create Job'}</span>
          </button>
        </div>
        </>
        )}
      </form>

      {/* Simple & Unique Handover Modal */}
      {showHandoverModal && currentJob && (
        <SimpleHandoverModal
          job={currentJob}
          isOpen={showHandoverModal}
          onClose={() => setShowHandoverModal(false)}
          onSuccess={(updatedJob) => {
            setCurrentJob(updatedJob);
          }}
        />
      )}

      {/* Planning / Task Pop-Up Modal */}
      {/* Electrical Design Priority Popup (New Job Registration only, hidden for Marketing) */}
      {!id && !hideMarketingPlanningButtons && (
        <ElectricalDesignPriorityModal
          isOpen={isPriorityModalOpen}
          onClose={() => setIsPriorityModalOpen(false)}
          projects={projects}
          jobs={existingJobs.length > 0 ? existingJobs : jobs}
          initialProjectName={priorityInitialProject}
          onSaved={(updatedMap) => {
            if (!updatedMap || Object.keys(updatedMap).length === 0) return;
            setExistingJobs((prev) =>
              prev.map((j) => updatedMap[String(j.id ?? j.externalId)] || j)
            );
            setJobs((prev) =>
              prev.map((j) => updatedMap[String(j.id ?? j.externalId)] || j)
            );
          }}
        />
      )}

      {/* Upload Excel / PDF Pop-Up Modal (after filling New Job form) */}
      {isUploadModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-3 sm:p-5"
          onClick={() => setIsUploadModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Upload Excel or PDF"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200 shrink-0">
              <h3 className="text-sm font-bold text-slate-900">
                Upload Excel / PDF Schedule
              </h3>
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 cursor-pointer"
                aria-label="Close upload modal"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-3 sm:p-4 overflow-y-auto">
              <JobExcelImportCard
                onImportRow={handleImportExcelRow}
                onRowsChange={setExcelPanelRows}
                pdfFile={pendingPdfFile}
                onPdfChange={setPendingPdfFile}
              />
            </div>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(false)}
                className="h-8 px-4 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload / Task Modal Backdrop */}
      {isTaskModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Planning / Task"
          onClick={() => setIsTaskModalOpen(false)}
          className="fixed inset-0 z-[999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/50 backdrop-blur-[1px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-2xl sm:rounded-xl shadow-2xl border border-slate-200 max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg bg-[#C8102E] text-white shrink-0">
                  <CheckSquare size={16} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    Planning / Task
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium truncate">
                    Configure start date, end week &amp; target completion
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTaskModalOpen(false)}
                aria-label="Close"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/50 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {taskModalError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs font-semibold">
                  {taskModalError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 [&>*]:min-w-0">
                {/* 1. Start Date (Date Picker) */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Start Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={taskModalDraft.taskStartDate}
                    onChange={(e) => setTaskModalDraft(prev => ({ ...prev, taskStartDate: e.target.value }))}
                    className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-[#C8102E]"
                  />
                </div>
              </div>

              {/* 3. Dynamic Target Completion Week */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {getNextTargetCompletionLabel(isAdmin ? activeFormDept : primaryDept)} <span className="text-rose-500">*</span>
                </label>
                <select
                  value={taskModalDraft.taskTargetCompletionDate}
                  onChange={(e) => setTaskModalDraft(prev => ({ ...prev, taskTargetCompletionDate: e.target.value }))}
                  className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-[#C8102E]"
                >
                  <option value="">Select target week...</option>
                  {taskModalDraft.taskTargetCompletionDate && !ALL_YEAR_WEEK_OPTIONS.includes(taskModalDraft.taskTargetCompletionDate) && (
                    <option value={taskModalDraft.taskTargetCompletionDate}>{taskModalDraft.taskTargetCompletionDate}</option>
                  )}
                  {ALL_YEAR_WEEK_OPTIONS.map((wLabel) => (
                    <option key={wLabel} value={wLabel}>{wLabel}</option>
                  ))}
                </select>
                <span className="text-[11px] text-slate-400 mt-1 block">Kept strictly separate from project delivery date</span>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsTaskModalOpen(false)}
                className="h-8 px-4 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!taskModalDraft.taskStartDate) {
                    setTaskModalError('Start Date is required.');
                    return;
                  }
                  if (!taskModalDraft.taskTargetCompletionDate) {
                    setTaskModalError('Target Completion week is required.');
                    return;
                  }
                  const normalizedEnd = taskModalDraft.taskEndDate
                    ? (/^\d{4}-\d{2}-\d{2}/.test(taskModalDraft.taskEndDate)
                        ? taskModalDraft.taskEndDate.slice(0, 10)
                        : (getIsoDateFromWeekLabel(taskModalDraft.taskEndDate) || taskModalDraft.taskEndDate))
                    : '';
                  const nextTask = { ...taskModalDraft, taskEndDate: normalizedEnd };
                  setMyTask(nextTask);
                  const weekIso = taskModalDraft.taskTargetCompletionDate
                    ? (/^\d{4}-\d{2}-\d{2}/.test(taskModalDraft.taskTargetCompletionDate)
                        ? taskModalDraft.taskTargetCompletionDate.slice(0, 10)
                        : (getIsoDateFromWeekLabel(taskModalDraft.taskTargetCompletionDate) || ''))
                    : '';
                  const dataGivenIso = weekIso || (normalizedEnd && /^\d{4}-\d{2}-\d{2}$/.test(normalizedEnd) ? normalizedEnd : '');
                  if ((showMarketingSelection || isAdmin) && dataGivenIso) {
                    setCore(prev => ({ ...prev, dataGivenToDesign: dataGivenIso }));
                  }
                  setIsTaskConfigured(true);
                  setIsTaskModalOpen(false);
                }}
                className="h-8 px-5 bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold rounded-lg transition-all shadow-xs cursor-pointer"
              >
                Save Task Info
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Project Planning Pop-Up Modal (hidden for Marketing & Mechanical Design) */}
      {showPlanningModal && !hideMarketingPlanningButtons && !isMechanicalView && !(primaryDept === 'design' || (isAdmin && activeFormDept === 'design')) && (
        <div className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[94vh] sm:max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FolderKanban size={16} className="text-[#C8102E] shrink-0" />
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  Project Job Planning
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {modalSelectedJob && (
                  <button
                    type="button"
                    onClick={() => {
                      setCore({ ...mapJobToCore(modalSelectedJob), jobNo: '' });
                      setDeptFields(buildDefaultDeptFields(modalSelectedJob.allDepartmentsData?.[primaryDept] || modalSelectedJob.fields?.[primaryDept] || {}));
                      setShowPlanningModal(false);
                    }}
                    className="h-7 px-3 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold cursor-pointer"
                  >
                    Use as Template
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPlanningModal(false)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-4 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-5 min-w-0">
                  <ProjectJobTree
                    jobs={existingJobs.length > 0 ? existingJobs : jobs}
                    projects={projects}
                    selectedJobId={modalSelectedJob?.id}
                    onSelectJob={setModalSelectedJob}
                    onAddJobToProject={(projectName) => {
                      setAddJobsProject(projectName);
                    }}
                  />
                </div>
                <div className="lg:col-span-7 min-w-0">
                  <JobPlanningDetailsPanel
                    job={modalSelectedJob}
                    onViewDetails={openJobWithDepartment}
                    onEditPlan={(j) => setEditingPlanJob(j)}
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <JobPlanningListTable
                  jobs={existingJobs.length > 0 ? existingJobs : jobs}
                  onSelectJob={setModalSelectedJob}
                  onViewDetails={openJobWithDepartment}
                  onEditPlan={(j) => setEditingPlanJob(j)}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Job Plan Modal (Backend-backed) */}
      <NewJobPlanModal
        isOpen={Boolean(editingPlanJob)}
        onClose={() => setEditingPlanJob(null)}
        jobs={existingJobs.length > 0 ? existingJobs : jobs}
        initialJob={editingPlanJob}
        onSaved={async () => {
          await refreshProjectsAndJobs();
          setEditingPlanJob(null);
        }}
      />

      {/* Project Master Modal */}
      <ProjectMasterModal
        isOpen={showProjectModal}
        onClose={() => {
          setShowProjectModal(false);
          setEditingProjectData(null);
        }}
        initialProject={editingProjectData?.project || null}
        initialJob={editingProjectData?.job || null}
        onSaved={async ({ project, job }) => {
          await refreshProjectsAndJobs();
          if (project?.name) {
            setCore((p) => ({ ...p, projectName: project.name }));
            setSuccessMessage(
              `Project "${project.name}"${job?.jobNo ? ` (Job #${String(job.jobNo).replace(/#/g, '')})` : ''} saved successfully.`
            );
          }
        }}
      />

      {/* Project Details Modal */}
      <ProjectDetailsModal
        isOpen={Boolean(viewingProject)}
        onClose={() => setViewingProject(null)}
        project={viewingProject}
        priorityInfo={null}
        projectJobs={
          viewingProject
            ? (existingJobs.length > 0 ? existingJobs : jobs).filter(
                (j) => getProjectName(j).toLowerCase() === (viewingProject.name || '').trim().toLowerCase()
              )
            : []
        }
        onEditProject={(proj, primaryJob) => {
          setViewingProject(null);
          setEditingProjectData({ project: proj, job: primaryJob });
          setShowProjectModal(true);
        }}
        onViewJobDetails={(jobItem) => {
          setViewingJobDetail(jobItem);
        }}
        onAddJobToProject={(projectName) => {
          setViewingProject(null);
          setSelectedJobId('');
          setCore({ ...buildDefaultCore(), projectName });
          setDeptFields(buildDefaultDeptFields());
          setCurrentJob(null);
        }}
      />

      {/* Individual Job Details Modal */}
      <JobDetailsModal
        isOpen={Boolean(viewingJobDetail)}
        onClose={() => setViewingJobDetail(null)}
        job={viewingJobDetail}
        onOpenFullPage={(j) => {
          setViewingJobDetail(null);
          setViewingProject(null);
          navigate(isAdmin ? `/admin/jobs/${j.id}` : `/jobs/${j.id}`);
        }}
      />

      {/* Add Job(s) to Project Pop-Up */}
      <AddJobsToProjectModal
        isOpen={Boolean(addJobsProject)}
        onClose={() => setAddJobsProject('')}
        projectName={addJobsProject}
        existingJobs={existingJobs.length > 0 ? existingJobs : jobs}
        onSaved={async () => {
          await refreshProjectsAndJobs();
          setSuccessMessage(`Job(s) added to Project "${addJobsProject}" successfully.`);
        }}
      />
    </div>
  );
}

