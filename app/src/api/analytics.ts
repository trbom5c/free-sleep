import axios from './api';
import { useQuery } from '@tanstack/react-query';

export interface SideScore {
  side: string;
  entered_bed_at: string;
  left_bed_at: string;
  duration_hours: number;
  times_exited_bed: number;
  not_present_intervals: number;
  avg_heart_rate: number | null;
  avg_hrv: number | null;
  total_movement: number;
  vitals_samples: number;
  components: Record<string, number>;
  score: number;
  grade: string;
}

export interface AnalyticsReport {
  reportDate: string;
  generatedAt: string;
  sides: Record<string, SideScore | { status: string }>;
}

export const useLatestAnalytics = () => useQuery<AnalyticsReport | null>({
  queryKey: ['useLatestAnalytics'],
  queryFn: async () => {
    const response = await axios.get<AnalyticsReport | null>('/analytics/latest');
    return response.data;
  },
});

export const useAnalyticsHistory = (limit = 30) => useQuery<AnalyticsReport[]>({
  queryKey: ['useAnalyticsHistory', limit],
  queryFn: async () => {
    const response = await axios.get<AnalyticsReport[]>(`/analytics/history?limit=${limit}`);
    return response.data;
  },
});
