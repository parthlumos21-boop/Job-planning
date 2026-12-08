import { useEffect, useState, useCallback } from 'react';
import api from '../services/api';

const EMPTY_OPTIONS = {
  customers: [],
  panels: [],
  panelTypes: [],
  industries: [],
  fabricators: [],
  packingTypes: [],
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
        panels: Array.isArray(data.panels) ? data.panels : [],
        panelTypes: Array.isArray(data.panelTypes) ? data.panelTypes : [],
        industries: Array.isArray(data.industries) ? data.industries : [],
        fabricators: Array.isArray(data.fabricators) ? data.fabricators : [],
        packingTypes: Array.isArray(data.packingTypes) ? data.packingTypes : [],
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
