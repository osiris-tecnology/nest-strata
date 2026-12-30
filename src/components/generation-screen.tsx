import { useRef, useMemo, useState, useEffect } from 'react';

import { Box, Text, useStdin } from 'ink';

import { Help } from '@/components/ui/help';
import { Badge } from '@/components/ui/badge';
import { InfoBox } from '@/components/ui/info-box';
import { KeyValue } from '@/components/ui/key-value';
import { Stopwatch } from '@/components/ui/stopwatch';
import { Log, type LogEntry } from '@/components/ui/log';
import { useTheme } from '@/components/ui/theme-provider';
import { VirtualList } from '@/components/ui/virtual-list';
import {
  StatusMessage,
  type StatusVariant,
} from '@/components/ui/status-message';
import {
  MultiProgress,
  type MultiProgressItem,
} from '@/components/ui/multi-progress';

import { KEYMAPS } from '@/lib/shortcuts';
import { type GenJob, type GenResult, createGenerator } from '@/lib/generator';

type Phase =
  | 'done'
  | 'schema'
  | 'wiring'
  | 'failed'
  | 'writing'
  | 'linting'
  | 'formatting'
  | 'generating';
type StepStatus = MultiProgressItem['status'];

export type GenerationScreenProps = {
  jobs: GenJob[];
  dryRun: boolean;
  repoRoot: string;
  runLint: boolean;
  overwrite: boolean;
  onComplete: () => void;
};

const STATUS_VARIANT: Record<GenResult['status'], StatusVariant> = {
  error: 'error',
  created: 'success',
  skipped: 'pending',
  overwritten: 'warning',
};

const RESULTS_HEIGHT = 10;
const LABEL_WIDTH = 16;
const LOG_HEIGHT = 6;

type Tracked = {
  model: string;
  wiring?: boolean;
} & GenResult;

const progressStatus = (
  hasFailed: boolean,
  value: number,
  total: number,
): StepStatus => {
  if (hasFailed) return 'error';
  if (total > 0 && value >= total) return 'done';

  return value > 0 ? 'running' : 'pending';
};

const formatDuration = (ms: number): string =>
  ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;

export const GenerationScreen = ({
  jobs,
  dryRun,
  runLint,
  repoRoot,
  overwrite,
  onComplete,
}: GenerationScreenProps) => {
  const theme = useTheme();
  const canUseKeyboard = Boolean(useStdin().isRawModeSupported);
  const generator = useMemo(() => createGenerator(repoRoot), [repoRoot]);
  const [phase, setPhase] = useState<Phase>('schema');
  const [results, setResults] = useState<Tracked[]>([]);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [log, setLog] = useState<LogEntry[]>([]);
  const [steps, setSteps] = useState<Record<string, StepStatus>>({});
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const completedRef = useRef(false);

  const modelNames = jobs.map(job => job.name).join(', ');
  const hasInfrastructure = jobs.some(job =>
    job.layers.includes('infrastructure'),
  );
  const shouldWire =
    hasInfrastructure || jobs.some(job => job.layers.includes('nestjs'));

  useEffect(() => {
    let isCancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const startedAt = Date.now();

    const addLog = (level: LogEntry['level'], message: string) => {
      if (!isCancelled) {
        setLog(previous => [
          ...previous,
          { level, message, timestamp: new Date() },
        ]);
      }
    };

    const complete = () => {
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete();
      }
    };

    const fail = (error_: unknown) => {
      process.exitCode = 1;
      setError(error_ instanceof Error ? error_.message : String(error_));
      setPhase('failed');
      complete();
    };

    const mark = (id: string, status: StepStatus) => {
      if (status === 'error') process.exitCode = 1;
      if (!isCancelled) setSteps(previous => ({ ...previous, [id]: status }));
    };

    type PlannedJob = {
      job: GenJob;
      files: ReturnType<typeof generator.planFiles>;
      ctx: ReturnType<typeof generator.buildContext>;
    };
    let planned: PlannedJob[];

    try {
      planned = jobs.map(job => {
        const context = generator.buildContext(job.name, job.fields);
        let files = generator.planFiles(job.name, job.layers, job.fields);

        if (job.selectedRelPaths) {
          const allow = new Set(job.selectedRelPaths);
          files = files.filter(file => allow.has(file.relPath));
        }

        return { job, files, ctx: context };
      });
    } catch (error_) {
      fail(error_);

      return;
    }

    setTotals(
      Object.fromEntries(
        planned.map(plan => [plan.job.name, plan.files.length]),
      ),
    );

    const flatFiles = planned.flatMap(plan =>
      plan.files.map(file => ({
        file,
        ctx: plan.ctx,
        model: plan.job.name,
        overwrite:
          overwrite ||
          (plan.job.overwritePaths?.includes(file.relPath) ?? false),
      })),
    );

    const accumulator: Tracked[] = [];
    let hasSchemaChanged = false;

    mark('schema', 'running');

    planned.forEach(({ job }) => {
      if (!job.fields) return;
      const result = generator.writeModelFields(job.name, job.fields, dryRun);
      if (result.changed) hasSchemaChanged = true;
      if (!result.ok) process.exitCode = 1;
      addLog(result.ok ? 'info' : 'error', `${job.name}: ${result.message}`);
    });

    mark('schema', 'done');

    let index = 0;

    const finish = async () => {
      const wireJobs = planned.filter(
        plan =>
          plan.job.layers.includes('nestjs') ||
          plan.job.layers.includes('infrastructure'),
      );

      if (wireJobs.length > 0) {
        setPhase('wiring');
        mark('wiring', 'running');

        accumulator.push(
          ...wireJobs.flatMap(({ job, files }) =>
            [
              ...(job.layers.includes('nestjs')
                ? generator.wireNestModules(job.name, dryRun)
                : []),
              ...(job.layers.includes('nestjs') &&
              files.some(file => file.relPath.endsWith('.controller.ts'))
                ? [generator.wireRestController(job.name, dryRun)]
                : []),
              ...(job.layers.includes('infrastructure')
                ? generator.registerI18nEntity(job.name, dryRun)
                : []),
            ].map(result => ({ ...result, wiring: true, model: job.name })),
          ),
        );

        if (!isCancelled) setResults([...accumulator]);
        mark(
          'wiring',
          accumulator.some(result => result.status === 'error')
            ? 'error'
            : 'done',
        );
      }

      if (hasSchemaChanged && !dryRun) {
        setPhase('formatting');
        mark('format', 'running');
        const result = await generator.runPrismaFormat();
        addLog(result.ok ? 'info' : 'warn', result.message);
        mark('format', result.ok ? 'done' : 'error');
      }

      if (hasInfrastructure && !dryRun) {
        setPhase('generating');
        mark('prisma', 'running');
        const result = await generator.runPrismaGenerate();
        addLog(result.ok ? 'info' : 'warn', result.message);
        mark('prisma', result.ok ? 'done' : 'error');
      }

      if (runLint && !dryRun) {
        setPhase('linting');
        mark('lint', 'running');
        const created = accumulator
          .filter(
            result =>
              result.status === 'created' || result.status === 'overwritten',
          )
          .map(result => result.relPath);
        const result = await generator.runEslint(created);
        addLog(result.ok ? 'info' : 'warn', result.message);
        mark('lint', result.ok ? 'done' : 'error');
      }

      if (isCancelled) return;
      setElapsed(Date.now() - startedAt);
      setPhase('done');
      complete();
    };

    const step = () => {
      if (isCancelled) return;

      if (index < flatFiles.length) {
        setPhase('writing');
        const { ctx, file, model, overwrite: canOverwrite } = flatFiles[index];
        const result = generator.writeGenFile(file, ctx, canOverwrite, dryRun);
        accumulator.push({ ...result, model });

        if (result.status === 'error') {
          process.exitCode = 1;
          addLog('error', `${result.relPath}: ${result.error}`);
        }

        index += 1;
        setResults([...accumulator]);
        timer = setTimeout(step, 25);
      } else {
        finish().catch(fail);
      }
    };

    timer = setTimeout(step, 60);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, []);

  if (phase === 'failed') {
    return (
      <Box flexDirection="column">
        <StatusMessage variant="error">
          Generation failed: {error}
        </StatusMessage>
      </Box>
    );
  }

  const counts = {
    error: results.filter(result => result.status === 'error').length,
    created: results.filter(result => result.status === 'created').length,
    skipped: results.filter(result => result.status === 'skipped').length,
    overwritten: results.filter(result => result.status === 'overwritten')
      .length,
  };

  const isDone = phase === 'done';
  const hasIssues = counts.error > 0 || Object.values(steps).includes('error');

  const progress: MultiProgressItem[] = [
    {
      id: 'schema',
      total: 1,
      label: 'schema.prisma',
      status: steps.schema ?? 'pending',
      value: steps.schema === 'done' ? 1 : 0,
    },
    ...jobs.map<MultiProgressItem>(job => {
      const total = totals[job.name] ?? 0;
      const written = results.filter(
        result => result.model === job.name && !result.wiring,
      ).length;
      const value = Math.min(written, total);
      const hasFailed = results.some(
        result => result.model === job.name && result.status === 'error',
      );

      return {
        id: `model:${job.name}`,
        value,
        label: job.name,
        total: total || 1,
        statusText: `${value}/${total}`,
        status: progressStatus(hasFailed, value, total),
      };
    }),
    ...(shouldWire
      ? [
          {
            id: 'wiring',
            total: 1,
            label: 'Wiring',
            status: steps.wiring ?? 'pending',
            value: steps.wiring === 'done' ? 1 : 0,
          },
        ]
      : []),
    ...(!dryRun
      ? [
          isDone && !steps.format
            ? {
                id: 'format',
                value: 1,
                total: 1,
                label: 'prisma format',
                status: 'done' as const,
                statusText: 'not needed',
              }
            : {
                id: 'format',
                total: 1,
                label: 'prisma format',
                status: steps.format ?? 'pending',
                value: steps.format === 'done' ? 1 : 0,
                statusText: steps.format ? undefined : 'if needed',
              },
        ]
      : []),
    ...(hasInfrastructure && !dryRun
      ? [
          {
            id: 'prisma',
            total: 1,
            label: 'prisma:generate',
            status: steps.prisma ?? 'pending',
            value: steps.prisma === 'done' ? 1 : 0,
          },
        ]
      : []),
    ...(runLint && !dryRun
      ? [
          {
            id: 'lint',
            total: 1,
            label: 'eslint --fix',
            status: steps.lint ?? 'pending',
            value: steps.lint === 'done' ? 1 : 0,
          },
        ]
      : []),
  ];

  return (
    <Box gap={1} flexDirection="column">
      <Box gap={2}>
        {isDone ? (
          <StatusMessage variant={hasIssues ? 'warning' : 'success'}>
            {hasIssues ? 'Completed with issues' : 'Generation complete'} for{' '}
            <Text bold>{modelNames}</Text>
            {dryRun ? ' (dry-run)' : ''}
          </StatusMessage>
        ) : (
          <>
            <StatusMessage variant="loading">
              {phase === 'schema' && 'Updating prisma/schema.prisma…'}
              {phase === 'writing' && `Generating ${modelNames}…`}
              {phase === 'wiring' && 'Wiring modules and i18n…'}
              {phase === 'formatting' && 'Running prisma format…'}
              {phase === 'generating' && 'Running prisma:generate…'}
              {phase === 'linting' && 'Running ESLint --fix…'}
            </StatusMessage>
            <Stopwatch
              isActive={false}
              color={theme.colors.mutedForeground}
              autoStart
            />
          </>
        )}
      </Box>

      <MultiProgress
        items={progress.map(entry => ({
          ...entry,
          label: entry.label.padEnd(LABEL_WIDTH),
        }))}
        barWidth={28}
        labelWidth={LABEL_WIDTH}
        compact
      />

      <Box flexDirection="column">
        <Text bold>{`Files (${results.length})`}</Text>
        {results.length > 0 && (
          <VirtualList
            height={
              canUseKeyboard
                ? Math.min(RESULTS_HEIGHT, results.length)
                : results.length
            }
            renderItem={result => (
              <Box gap={1}>
                <StatusMessage variant={STATUS_VARIANT[result.status]}>
                  <Text dimColor>{result.relPath}</Text>
                </StatusMessage>
                {result.error && (
                  <Text color={theme.colors.error}>— {result.error}</Text>
                )}
              </Box>
            )}
            items={results}
            key={isDone ? 'done' : 'live'}
            isActive={isDone && canUseKeyboard}
            getItemKey={(result, index) => `${result.relPath}-${index}`}
            getItemLabel={result => `${result.status} ${result.relPath}`}
          />
        )}
      </Box>

      {log.length > 0 && (
        <Log
          entries={log}
          isActive={false}
          height={LOG_HEIGHT}
          aria-label="Run log"
          follow
        />
      )}

      {isDone && (
        <Box gap={1} flexDirection="column">
          <InfoBox
            borderColor={
              hasIssues ? theme.colors.warning : theme.colors.success
            }
          >
            <InfoBox.Header
              icon="◆"
              label="nest-strata"
              iconColor={theme.colors.primary}
              description={dryRun ? 'dry-run summary' : 'run summary'}
            />
            <KeyValue
              items={[
                { value: repoRoot, key: 'repository' },
                { key: 'models', value: modelNames },
                { key: 'duration', value: formatDuration(elapsed) },
              ]}
            />
            <Box gap={1} marginTop={1}>
              <Badge variant="success">{`created ${counts.created}`}</Badge>
              <Badge variant="warning">{`overwritten ${counts.overwritten}`}</Badge>
              <Badge variant="secondary">{`skipped ${counts.skipped}`}</Badge>
              {counts.error > 0 && (
                <Badge variant="error">{`errors ${counts.error}`}</Badge>
              )}
            </Box>
          </InfoBox>
          <Help keymap={KEYMAPS.Done} compact />
        </Box>
      )}
    </Box>
  );
};
