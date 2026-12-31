import { MetricsService } from './metrics.service';

/** The value of a series in the text of the metrics, or undefined. */
function read(text: string, series: string): number | undefined {
  const line = text.split('\n').find((l) => l.startsWith(`${series} `));
  return line === undefined ? undefined : Number(line.split(' ')[1]);
}

describe('MetricsService', () => {
  let service: MetricsService;

  beforeEach(() => {
    service = new MetricsService();
  });

  it('exposes both statuses at zero before any run', async () => {
    const text = await service.metrics();

    expect(read(text, 'area_runs_finished_total{status="succeeded"}')).toBe(0);
    expect(read(text, 'area_runs_finished_total{status="failed"}')).toBe(0);
  });

  it('counts the finished runs by status', async () => {
    service.recordRun('succeeded', 1);
    service.recordRun('succeeded', 2);
    service.recordRun('failed', 3);

    const text = await service.metrics();

    expect(read(text, 'area_runs_finished_total{status="succeeded"}')).toBe(2);
    expect(read(text, 'area_runs_finished_total{status="failed"}')).toBe(1);
  });

  it('records the duration of the runs', async () => {
    service.recordRun('succeeded', 1.5);
    service.recordRun('succeeded', 2.5);
    service.recordRun('failed', 10);

    const text = await service.metrics();

    expect(
      read(text, 'area_run_duration_seconds_count{status="succeeded"}'),
    ).toBe(2);
    expect(
      read(text, 'area_run_duration_seconds_sum{status="succeeded"}'),
    ).toBe(4);
    expect(read(text, 'area_run_duration_seconds_sum{status="failed"}')).toBe(
      10,
    );
  });

  it('puts each duration in the buckets that hold it', async () => {
    service.recordRun('succeeded', 0.4);

    const text = await service.metrics();

    expect(
      read(
        text,
        'area_run_duration_seconds_bucket{le="0.1",status="succeeded"}',
      ),
    ).toBe(0);
    expect(
      read(
        text,
        'area_run_duration_seconds_bucket{le="0.5",status="succeeded"}',
      ),
    ).toBe(1);
  });

  it('has no label but the status, and the bucket limit of a histogram', async () => {
    service.recordRun('failed', 1);

    const text = await service.metrics();
    const labels = new Set(
      [...text.matchAll(/^[a-z_]+\{([^}]*)\}/gm)].flatMap((match) =>
        match[1].split(',').map((pair) => pair.split('=')[0]),
      ),
    );

    expect([...labels].sort()).toEqual(['le', 'status']);
  });

  it('answers with the content type of Prometheus', () => {
    expect(service.contentType).toContain('text/plain');
  });
});
