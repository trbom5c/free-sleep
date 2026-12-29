import { Alert, Box, Card, CardContent, Chip, Paper, Typography } from '@mui/material';
import { useLatestAnalytics, useAnalyticsHistory, SideScore } from '@api/analytics';
import PageContainer from '../../PageContainer.tsx';
import PageHeader from '@components/PageHeader.tsx';
import ErrorBoundary from '@components/ErrorBoundary.tsx';

function scoreColor(score: number): 'success' | 'info' | 'warning' | 'error' {
  if (score >= 85) return 'success';
  if (score >= 70) return 'info';
  if (score >= 50) return 'warning';
  return 'error';
}

function SideCard({ title, result }: { title: string; result: SideScore | { status: string } }) {
  if (!('score' in result)) {
    return (
      <Card>
        <CardContent>
          <Typography variant="h6">{ title }</Typography>
          <Typography color="text.secondary">No completed sleep period recorded.</Typography>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardContent>
        <Box sx={ { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } }>
          <Typography variant="h6">{ title }</Typography>
          <Chip label={ `${result.score} · ${result.grade}` } color={ scoreColor(result.score) } />
        </Box>
        <Typography variant="body2" color="text.secondary">
          { new Date(result.entered_bed_at).toLocaleString() } → { new Date(result.left_bed_at).toLocaleString() }
        </Typography>
        <Box sx={ { mt: 2, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1 } }>
          <Typography variant="body2">Duration: <b>{ result.duration_hours }h</b></Typography>
          <Typography variant="body2">Exits: <b>{ result.times_exited_bed }</b></Typography>
          <Typography variant="body2">Avg HR: <b>{ result.avg_heart_rate ?? '—' }</b></Typography>
          <Typography variant="body2">Avg HRV: <b>{ result.avg_hrv ?? '—' }</b></Typography>
          <Typography variant="body2">Movement: <b>{ result.total_movement }</b></Typography>
          <Typography variant="body2">Gaps: <b>{ result.not_present_intervals }</b></Typography>
        </Box>
        <Box sx={ { mt: 1.5 } }>
          { Object.entries(result.components).map(([key, value]) => (
            <Typography key={ key } variant="caption" component="div" color="text.secondary">
              { key }: { value }
            </Typography>
          )) }
        </Box>
      </CardContent>
    </Card>
  );
}

export default function InsightsPage() {
  const { data: latest, isLoading } = useLatestAnalytics();
  const { data: history } = useAnalyticsHistory(14);

  return (
    <PageContainer sx={ { maxWidth: 760, gap: 2.5 } }>
      <PageHeader title="Insights" />
      <ErrorBoundary componentName="Insights">
        { isLoading && <Typography color="text.secondary">Loading…</Typography> }
        { !isLoading && !latest && (
          <Alert severity="info">
            No analytics report yet. The nightly job runs at 06:30 and needs a completed sleep period.
          </Alert>
        ) }
        { latest && (
          <>
            <Typography variant="body2" color="text.secondary">
              Report for { latest.reportDate } · generated { new Date(latest.generatedAt).toLocaleString() }
            </Typography>
            <Box sx={ { display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 } }>
              <SideCard title="Left" result={ latest.sides.left } />
              <SideCard title="Right" result={ latest.sides.right } />
            </Box>
            { (history ?? []).length > 1 && (
              <Paper sx={ { p: 2 } }>
                <Typography variant="h6" sx={ { mb: 1 } }>Trend (last { history?.length } reports)</Typography>
                { [...(history ?? [])].reverse().map(report => (
                  <Box key={ report.reportDate } sx={ { display: 'flex', gap: 2, py: 0.5 } }>
                    <Typography variant="body2" sx={ { width: 100 } }>{ report.reportDate }</Typography>
                    { (['left', 'right'] as const).map(side => {
                      const r = report.sides[side];
                      return (
                        <Typography key={ side } variant="body2" color="text.secondary">
                          { side }: { 'score' in r ? `${r.score} (${r.grade})` : '—' }
                        </Typography>
                      );
                    }) }
                  </Box>
                )) }
              </Paper>
            ) }
          </>
        ) }
      </ErrorBoundary>
    </PageContainer>
  );
}
