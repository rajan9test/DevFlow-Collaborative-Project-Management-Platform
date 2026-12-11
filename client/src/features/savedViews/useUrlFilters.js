import { useSearchParams } from 'react-router-dom';
import { readFilters, writeFilters } from './filters.js';

export function useUrlFilters(scope) {
  const [params, setParams] = useSearchParams();
  const result = readFilters(scope, params);
  function applyFilters(filters) {
    setParams(previous => writeFilters(scope, previous, filters));
  }
  return { ...result, applyFilters };
}
