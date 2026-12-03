const PERSON_NAME_ALIASES = {
  'jay pandya': 'Jay Pandya',
  dishant: 'DISHANT PANCHAL',
  disant: 'DISHANT PANCHAL',
  'dishant panchal': 'DISHANT PANCHAL',
  tejash: 'Tejas',
  tejas: 'Tejas',
  narendar: 'NARENDRA',
  narendra: 'NARENDRA',
  'vir vijay': 'VIRVIJAY',
  virvijay: 'VIRVIJAY',
  nirmal: 'NIRMAL'
};

export const isPlaceholderOrComboName = (value) => {
  const cleaned = String(value || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return true;
  const lower = cleaned.toLowerCase();
  if (lower === 'n.a.' || lower === 'na' || lower === 'n/a' || lower === '-') return true;
  return /[/&]/.test(cleaned);
};

export const normalizePersonName = (value) => {
  const cleaned = String(value || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return PERSON_NAME_ALIASES[cleaned.toLowerCase()] || cleaned;
};

export const mergeCanonicalOptions = (primary = [], secondary = [], { filterCombos = true } = {}) => {
  const seen = new Set();
  return [...primary, ...secondary].reduce((acc, value) => {
    const raw = String(value || '').replace(/\s+/g, ' ').trim();
    if (!raw) return acc;
    if (filterCombos && isPlaceholderOrComboName(raw)) return acc;
    const canonical = normalizePersonName(raw);
    const key = canonical.toLowerCase();
    if (seen.has(key)) return acc;
    seen.add(key);
    acc.push(canonical);
    return acc;
  }, []);
};

export const FABRICATOR_VENDOR_OPTIONS = [
  'SWATI',
  'VIRVIJAY',
  'JAY BRAHMANI',
  'JAY KHODIYAR',
  'SSIPL'
];

const uniqueNames = (values) => mergeCanonicalOptions(values, [], { filterCombos: true });

const RAW_DEPARTMENT_USER_OPTIONS = {
  marketing: [
    'Jay', 'HKC', 'Naim Vhora', 'Nita Bhavsar', 'Krunal Panel', 'Hasmukh',
    'Jigar Patel', 'Krunal Patel', 'JAGRUTI PARMAR', 'Bhavesh prajapati',
    'ATISH', 'Jay Pandya', 'Vaibhavi Patel', 'Tajammul Solkar', 'RAJESHREE PARMAR'
  ],
  design: [
    'ROHIT', 'JANAK', 'PRINCE', 'AASIF', 'JAIVIK', 'KEYUR', 'KINJAL', 'MEET'
  ],
  mechanical: [
    'HITESH', 'MAHETAB', 'DISHANT PANCHAL'
  ],
  purchase: [],
  production: [
    'Shailesh', 'MIT', 'Tejas', 'Rajveer', 'SHAILESH CHAUHAN', 'Bhim',
    'Jagat Doriya', 'Gore lal', 'Imtyaz', 'Shubham pandey', 'SUSHIL',
    'Mahesh', 'Jignesh', 'Pandi ji', 'SAURABH NIGAM', 'Chirag Panchal',
    'NAVAL', 'PIYUSH GAJERA', 'Ravinder Kalu', 'Praveen', 'VIPUL'
  ],
  qcDispatch: [
    'MIT', 'VIPUL', 'Tejas', 'Shailesh'
  ]
};

export const DEPARTMENT_USER_OPTIONS = Object.fromEntries(
  Object.entries(RAW_DEPARTMENT_USER_OPTIONS).map(([department, names]) => [
    department,
    uniqueNames(names)
  ])
);

export const ALL_DEPARTMENT_USER_OPTIONS = uniqueNames([
  ...DEPARTMENT_USER_OPTIONS.marketing,
  ...DEPARTMENT_USER_OPTIONS.design,
  ...DEPARTMENT_USER_OPTIONS.mechanical,
  ...DEPARTMENT_USER_OPTIONS.purchase,
  ...DEPARTMENT_USER_OPTIONS.production,
  ...DEPARTMENT_USER_OPTIONS.qcDispatch
]);

export const departmentUsersForField = (row) => {
  const label = `${row?.field || ''} ${row?.label || ''}`.toLowerCase();
  const dept = row?.sectionDepartment || row?.department;

  if (label.includes('responsible eng')) {
    return DEPARTMENT_USER_OPTIONS.marketing;
  }

  if (/as built prepared by engineer \(production\)|as built prepared by/.test(label)) {
    return uniqueNames([...DEPARTMENT_USER_OPTIONS.production, 'MEET']);
  }

  if (/as built\(pdf\) prepared by engineer \(design\)|as built pdf prepared by engineer \(design\)|as built \(pdf\) prepared by/.test(label)) {
    return DEPARTMENT_USER_OPTIONS.design;
  }

  if (dept === 'production') {
    if (/testing|inspection|compliance|clearance|qc/.test(label)) {
      return DEPARTMENT_USER_OPTIONS.qcDispatch;
    }
    return DEPARTMENT_USER_OPTIONS.production;
  }

  if (dept === 'dispatch') {
    return DEPARTMENT_USER_OPTIONS.qcDispatch;
  }

  return DEPARTMENT_USER_OPTIONS[dept] || [];
};

export const departmentUsersForSection = (sectionKey) => {
  if (sectionKey === 'production') {
    return uniqueNames([
      ...DEPARTMENT_USER_OPTIONS.production,
      ...DEPARTMENT_USER_OPTIONS.qcDispatch
    ]);
  }
  return DEPARTMENT_USER_OPTIONS[sectionKey] || [];
};
