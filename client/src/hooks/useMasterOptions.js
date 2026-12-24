import { useEffect, useState, useCallback } from 'react';
import api from '../services/api';
import { EXCEL_PANEL_OPTIONS } from '../config/excelPanelOptions';
import { DEFAULT_INDUSTRY_OPTIONS, PACKING_OPTIONS } from '../config/marketingFormConfig';

function mergeUniqueStrings(primary = [], secondary = []) {
  const seen = new Set();
  const result = [];
  for (const raw of [...primary, ...secondary]) {
    const val = String(raw || '').trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(val);
    }
  }
  return result;
}

const EMPTY_OPTIONS = {
  customers: [],
  panels: EXCEL_PANEL_OPTIONS,
  panelTypes: [],
  industries: DEFAULT_INDUSTRY_OPTIONS,
  fabricators: [],
  packingTypes: PACKING_OPTIONS,
  transports: [],
  usersByDepartment: {
    marketing: [],
    design: [],
    mechanical: [],
    purchase: [],
    production: [],
    qcDispatch: []
  },
  allUsers: []
};

let cachedOptions = null;
let inFlightPromise = null;

export function clearMasterOptionsCache() {
  cachedOptions = null;
}

export default function useMasterOptions() {
  const [options, setOptions] = useState(cachedOptions || EMPTY_OPTIONS);
  const [loading, setLoading] = useState(!cachedOptions);

  const fetchOptions = useCallback(async (force = false) => {
    if (!force && cachedOptions) {
      setOptions(cachedOptions);
      setLoading(false);
      return cachedOptions;
    }
    setLoading(true);
    try {
      if (!inFlightPromise || force) {
        inFlightPromise = api.get('/jobs/options').then((res) => res.data || EMPTY_OPTIONS);
      }
      const data = await inFlightPromise;
      const normalized = {
        customers: Array.isArray(data.customers) ? data.customers : [],
        panels: mergeUniqueStrings(Array.isArray(data.panels) ? data.panels : [], EXCEL_PANEL_OPTIONS),
        panelTypes: Array.isArray(data.panelTypes) ? data.panelTypes : [],
        industries: mergeUniqueStrings(DEFAULT_INDUSTRY_OPTIONS, Array.isArray(data.industries) ? data.industries : []),
        fabricators: Array.isArray(data.fabricators) ? data.fabricators : [],
        packingTypes: mergeUniqueStrings(PACKING_OPTIONS, Array.isArray(data.packingTypes) ? data.packingTypes : []),
        transports: Array.isArray(data.transports) ? data.transports : [],
        usersByDepartment: {
          ...EMPTY_OPTIONS.usersByDepartment,
          ...(data.usersByDepartment || {})
        },
        allUsers: Array.isArray(data.allUsers) ? data.allUsers : []
      };
      cachedOptions = normalized;
      setOptions(normalized);
      return normalized;
    } catch (err) {
      console.error('Failed to load dynamic master options from database:', err);
      return EMPTY_OPTIONS;
    } finally {
      inFlightPromise = null;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOptions(false);
  }, [fetchOptions]);

  return {
    ...options,
    loading,
    reload: () => fetchOptions(true)
  };
}
