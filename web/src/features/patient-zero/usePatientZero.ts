import { useQuery } from '@apollo/client';
import { PATIENT_ZERO_QUERY } from '../../graphql/documents';

export function usePatientZero() {
  const { data, loading, error, refetch } = useQuery(PATIENT_ZERO_QUERY);
  return { patientZero: data?.patientZero ?? null, loading, error, refetch };
}
