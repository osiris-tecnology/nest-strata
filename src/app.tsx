import { useMemo, useState, useEffect } from 'react';

import { Box, Text, useApp } from 'ink';

import { resolve, basename } from 'node:path';

import { Banner } from '@/components/banner';
import { FieldEditor } from '@/components/field-editor';
import { DirectoryPicker } from '@/components/directory-picker';
import { GenerationScreen } from '@/components/generation-screen';
import {
  PreviewScreen,
  type ReviewDecision,
} from '@/components/preview-screen';

import { Help } from '@/components/ui/help';
import { Select } from '@/components/ui/select';
import { PathInput } from '@/components/ui/path-input';
import { Breadcrumb, type BreadcrumbItem } from '@/components/ui/breadcrumb';
import {
  TreeMultiSelect,
  type TreeMultiSelectNode,
} from '@/components/ui/tree-multi-select';

import { useInput } from '@/hooks/use-input';

import { CLI } from '@/lib/cli';
import { KEYMAPS } from '@/lib/shortcuts';
import { isCompatibleRepo } from '@/lib/fs-browser';
import { type PrismaField } from '@/lib/prisma-schema';
import { loadConfig, saveConfig, type GenMode } from '@/lib/config';
import {
  type Layer,
  type GenJob,
  type GenFile,
  createGenerator,
} from '@/lib/generator';

type Step =
  | 'repo'
  | 'mode'
  | 'done'
  | 'model'
  | 'fields'
  | 'layers'
  | 'preview'
  | 'generating';

const ALL_LAYERS: Layer[] = [
  'domain',
  'application',
  'infrastructure',
  'testing',
  'nestjs',
];

const LAYER_OPTIONS: { value: Layer; hint: string; label: string }[] = [
  { value: 'domain', label: '📖 Domain', hint: 'Entities & Repositories' },
  { value: 'application', label: '⚙️  Application', hint: 'Use Cases & DTOs' },
  {
    value: 'infrastructure',
    hint: 'Prisma & GraphQL',
    label: '🌐 Infrastructure',
  },
  { value: 'testing', hint: 'E2E tests', label: '🧪 Testing' },
  { value: 'nestjs', label: '🔌 NestJS', hint: 'Auto-wire modules' },
];

/** Layers that actually produce files (nestjs only wires existing modules). */
const FILE_LAYERS: Layer[] = [
  'domain',
  'application',
  'infrastructure',
  'testing',
];

const LAYER_LABEL: Record<Layer, string> = Object.fromEntries(
  LAYER_OPTIONS.map(o => [o.value, o.label]),
) as Record<Layer, string>;

const NEST_WIRE = 'nestjs:wire';

const CONFIG = loadConfig();

const AUTO_MODEL = CLI.model;
const START_DIR = CLI.repo ?? CONFIG.lastRepo ?? process.cwd();
const isDryRun = CLI.dryRun;

/** Runs `fn`, falling back to `fallback` if it throws. */
const attempt = <T,>(function_: () => T, fallback: T): T => {
  try {
    return function_();
  } catch {
    return fallback;
  }
};

const describeModels = (names: string[]): string => {
  if (names.length === 0) return 'models';
  if (names.length <= 2) return names.join(', ');

  return `${names.length} models`;
};

const BACK_STEPS: Step[] = ['model', 'mode', 'layers'];

export const App = () => {
  const { exit } = useApp();

  const isAuto = Boolean(AUTO_MODEL);
  const [repoRoot, setRepoRoot] = useState<string>(START_DIR);
  const [step, setStep] = useState<Step>(isAuto ? 'generating' : 'repo');
  const [isTypingPath, setIsTypingPath] = useState(false);
  const [pathError, setPathError] = useState('');

  // Multi-model selection + per-model edited fields.
  const [modelSelection, setModelSelection] = useState<string[]>([]);
  const [names, setNames] = useState<string[]>(AUTO_MODEL ? [AUTO_MODEL] : []);
  const [fieldsByModel, setFieldsByModel] = useState<
    Record<string, PrismaField[]>
  >({});
  const [currentModelIndex, setCurrentModelIndex] = useState(0);

  const [mode, setMode] = useState<GenMode>(CONFIG.lastMode ?? 'full');
  const [selectedRelativePaths, setSelectedRelativePaths] = useState<
    null | string[]
  >(null);
  const [shouldWireNest, setShouldWireNest] = useState(true);
  const [treeSelection, setTreeSelection] = useState<string[]>([]);
  const [review, setReview] = useState<null | ReviewDecision>(null);
  const [isFinished, setIsFinished] = useState(false);

  const generator = useMemo(() => createGenerator(repoRoot), [repoRoot]);

  const models = useMemo(
    () => attempt<string[]>(() => generator.listModels(), []),
    [generator],
  );

  // Files each selected model could generate (used by the Selective tree).
  const filesByModel = useMemo(
    () =>
      Object.fromEntries(
        names.map(n => [
          n,
          attempt<GenFile[]>(() => generator.planFiles(n, FILE_LAYERS), []),
        ]),
      ),
    [generator, names],
  );

  // Jobs as chosen in the wizard, before the per-file review.
  const plannedJobs = useMemo<GenJob[]>(() => {
    if (isAuto) {
      return [
        {
          layers: ALL_LAYERS,
          selectedRelPaths: null,
          name: AUTO_MODEL as string,
        },
      ];
    }

    if (mode === 'full') {
      return names.map(n => ({
        name: n,
        layers: ALL_LAYERS,
        selectedRelPaths: null,
        fields: fieldsByModel[n],
      }));
    }

    const jobLayers: Layer[] = [
      ...FILE_LAYERS,
      ...(shouldWireNest ? (['nestjs'] as Layer[]) : []),
    ];

    return names.map(n => ({
      name: n,
      layers: jobLayers,
      fields: fieldsByModel[n],
      selectedRelPaths: selectedRelativePaths,
    }));
  }, [
    isAuto,
    names,
    fieldsByModel,
    mode,
    shouldWireNest,
    selectedRelativePaths,
  ]);

  // Jobs with the review applied: rejected new files dropped, approved overwrites attached.
  const jobs = useMemo<GenJob[]>(() => {
    if (!review) return plannedJobs;
    const exclude = new Set(review.exclude);
    const overwrite = new Set(review.overwrite);

    return plannedJobs.map(job => {
      const planned = (filesByModel[job.name] ?? []).map(f => f.relPath);
      const base = job.selectedRelPaths ?? planned;

      return {
        ...job,
        overwritePaths: base.filter(p => overwrite.has(p)),
        selectedRelPaths: base.filter(p => !exclude.has(p)),
      };
    });
  }, [plannedJobs, review, filesByModel]);

  const goBack = () => {
    switch (step) {
      case 'model': {
        setStep('repo');
        break;
      }

      case 'mode': {
        setCurrentModelIndex(Math.max(0, names.length - 1));
        setStep('fields');
        break;
      }

      case 'layers': {
        setStep('mode');
        break;
      }

      default:
        break;
    }
  };

  // Global back navigation (steps whose child widgets don't consume Esc).
  useInput(
    (_input, key) => {
      if (key.escape) goBack();
    },
    { isActive: !isFinished && BACK_STEPS.includes(step) },
  );

  // Esc leaves the typed-path input and returns to the folder browser.
  useInput(
    (_input, key) => {
      if (key.escape) {
        setIsTypingPath(false);
        setPathError('');
      }
    },
    { isActive: step === 'repo' && isTypingPath },
  );

  // Tab in the folder browser switches to typing a path.
  useInput(
    (_input, key) => {
      if (key.tab) setIsTypingPath(true);
    },
    { isActive: step === 'repo' && !isTypingPath },
  );

  // Once done (interactive), the results list keeps ↑/↓; q / Enter / Esc quit.
  useInput(
    (input, key) => {
      if (input === 'q' || key.return || key.escape) exit();
    },
    { isActive: isFinished && !isAuto },
  );

  useEffect(() => {
    if (isFinished && isAuto) {
      const t = setTimeout(() => exit(), 400);

      return () => clearTimeout(t);
    }
  }, [isFinished, isAuto, exit]);

  const chooseRepo = (path: string) => {
    setRepoRoot(path);
    setModelSelection(loadConfig().lastModels?.[path] ?? []);
    setIsTypingPath(false);
    setPathError('');
    setStep('model');
  };

  const confirmModels = (chosen: string[]) => {
    if (chosen.length === 0) return;

    setNames(chosen);
    setFieldsByModel(
      Object.fromEntries(
        chosen.map(n => [
          n,
          attempt<PrismaField[]>(() => generator.getModelFields(n), []),
        ]),
      ),
    );
    setCurrentModelIndex(0);
    setStep('fields');
  };

  const startGeneration = (decision: ReviewDecision) => {
    setReview(decision);
    saveConfig({
      lastMode: mode,
      lastRepo: repoRoot,
      runLint: CLI.runLint,
      lastModels: { [repoRoot]: names },
    });
    setStep('generating');
  };

  const subtitle = isDryRun
    ? 'Clean Architecture scaffolder · dry-run (no files written)'
    : 'Clean Architecture scaffolder · Prisma → Domain/Application/Infra/Tests';

  const modelsLabel = describeModels(names);

  const currentModel = names[currentModelIndex];

  const crumbKey: string =
    step === 'generating' || step === 'done' ? 'generate' : step;
  const crumbs: BreadcrumbItem[] = [
    {
      key: 'repo',
      label: step === 'repo' ? 'repository' : basename(repoRoot) || repoRoot,
    },
    { key: 'model', label: modelsLabel },
    {
      key: 'fields',
      label:
        step === 'fields' && names.length > 1
          ? `fields ${currentModelIndex + 1}/${names.length}`
          : 'fields',
    },
    { key: 'mode', label: mode === 'full' ? 'full stack' : 'selective' },
    ...(mode === 'partial' ? [{ key: 'layers', label: 'files' }] : []),
    { key: 'preview', label: 'review' },
    { key: 'generate', label: 'generate' },
  ];

  return (
    <Box padding={1} flexDirection="column">
      <Banner
        subtitle={subtitle}
        animated={CLI.animated}
        compact={step !== 'repo'}
      />

      {!isAuto && (
        <Box marginBottom={1}>
          <Breadcrumb
            separator="›"
            items={crumbs}
            isActive={false}
            activeKey={crumbKey}
          />
        </Box>
      )}

      {step === 'repo' && !isTypingPath && (
        <Box flexDirection="column">
          <Text bold>🗂️ Select the target repository</Text>
          <Help keymap={KEYMAPS.Repository} compact />
          <Box marginTop={1}>
            <DirectoryPicker onSelect={chooseRepo} initialPath={START_DIR} />
          </Box>
        </Box>
      )}

      {step === 'repo' && isTypingPath && (
        <Box flexDirection="column">
          <Text bold>🗂️ Type the repository path</Text>
          <Help keymap={KEYMAPS['Repository path']} compact />
          <Box marginTop={1} flexDirection="column">
            <PathInput
              onSubmit={value => {
                const path = resolve(value.trim() || '.');

                if (isCompatibleRepo(path)) chooseRepo(path);
                else {
                  setPathError(
                    `Not a compatible repo (needs prisma/schema.prisma + src/infrastructure): ${path}`,
                  );
                }
              }}
              width={60}
              label="Path"
              defaultValue={repoRoot}
              dirsOnly
              autoFocus
            />
            {pathError && <Text color="yellow">{pathError}</Text>}
          </Box>
        </Box>
      )}

      {step === 'model' && (
        <Box flexDirection="column">
          <Text bold>📦 Select one or more Prisma models</Text>
          {models.length === 0 ? (
            <Text color="yellow">
              No models found in {generator.schemaPath}
            </Text>
          ) : (
            <>
              <Box gap={1}>
                <Help keymap={KEYMAPS.Models} compact />
                <Text dimColor>· {modelSelection.length} selected</Text>
              </Box>
              <Box marginTop={1}>
                <TreeMultiSelect
                  height={14}
                  value={modelSelection}
                  onSubmit={confirmModels}
                  onChange={setModelSelection}
                  nodes={models.map(m => ({ value: m, label: m }))}
                />
              </Box>
            </>
          )}
        </Box>
      )}

      {step === 'fields' && currentModel && (
        <Box flexDirection="column">
          <Text bold>
            🧬 Review & edit fields{' '}
            {names.length > 1
              ? `· ${currentModel} (${currentModelIndex + 1}/${names.length})`
              : ''}
          </Text>
          <Text dimColor>
            Add, edit or delete fields · saved to prisma/schema.prisma
            {isDryRun ? ' (dry-run: not written)' : ''}
          </Text>
          <Box marginTop={1}>
            <FieldEditor
              onBack={() => {
                if (currentModelIndex > 0)
                  setCurrentModelIndex(index => index - 1);
                else setStep('model');
              }}
              onSubmit={edited => {
                setFieldsByModel(previous => ({
                  ...previous,
                  [currentModel]: edited,
                }));

                if (currentModelIndex < names.length - 1) {
                  setCurrentModelIndex(index => index + 1);
                } else {
                  setStep('mode');
                }
              }}
              key={currentModel}
              initialFields={fieldsByModel[currentModel] ?? []}
            />
          </Box>
        </Box>
      )}

      {step === 'mode' && (
        <Box flexDirection="column">
          <Text bold>🚀 Generation strategy</Text>
          <Box gap={1}>
            <Help keymap={KEYMAPS.Strategy} compact />
            {CONFIG.lastMode && (
              <Text dimColor>· last used: {CONFIG.lastMode}</Text>
            )}
          </Box>
          <Box marginTop={1}>
            <Select
              options={[
                {
                  value: 'full',
                  label: '🔥 Full Stack',
                  hint: 'all layers (recommended)',
                },
                {
                  value: 'partial',
                  label: '🧩 Selective',
                  hint: 'pick exact files',
                },
              ]}
              onSubmit={value => {
                const chosen = value as GenMode;
                setMode(chosen);

                if (chosen === 'full') {
                  setSelectedRelativePaths(null);
                  setStep('preview');
                } else {
                  const allRelativePaths = Object.values(filesByModel)
                    .flat()
                    .map(f => f.relPath);
                  setTreeSelection([...allRelativePaths, NEST_WIRE]);
                  setStep('layers');
                }
              }}
            />
          </Box>
        </Box>
      )}

      {step === 'layers' &&
        (() => {
          const nodes: TreeMultiSelectNode[] = names.flatMap(model => {
            const layerNodes: TreeMultiSelectNode[] = FILE_LAYERS.flatMap(
              layer => {
                const layerFiles = (filesByModel[model] ?? []).filter(
                  f => f.layer === layer,
                );
                if (layerFiles.length === 0) return [];

                return [
                  {
                    label: LAYER_LABEL[layer],
                    value: `${model}:layer:${layer}`,
                    hint: `${layerFiles.length} files`,
                    children: layerFiles.map(f => ({
                      value: f.relPath,
                      label: f.relPath.replace(/^src\//, ''),
                    })),
                  },
                ];
              },
            );
            if (layerNodes.length === 0) return [];

            return [
              {
                label: `📦 ${model}`,
                children: layerNodes,
                value: `model:${model}`,
              },
            ];
          });
          nodes.push({
            value: NEST_WIRE,
            label: '🔌 NestJS wiring',
            hint: 'DatabaseModule + HTTPModule',
          });

          const fileCount = treeSelection.filter(v => v !== NEST_WIRE).length;

          return (
            <Box flexDirection="column">
              <Text bold>🧩 Select exactly what to generate</Text>
              <Box gap={1}>
                <Help keymap={KEYMAPS['File selection']} compact />
                <Text dimColor>
                  · {fileCount} file{fileCount === 1 ? '' : 's'} selected
                </Text>
              </Box>
              <Box marginTop={1}>
                <TreeMultiSelect
                  onSubmit={vals => {
                    setShouldWireNest(vals.includes(NEST_WIRE));
                    setSelectedRelativePaths(vals.filter(v => v !== NEST_WIRE));
                    setStep('preview');
                  }}
                  height={16}
                  nodes={nodes}
                  value={treeSelection}
                  onChange={setTreeSelection}
                />
              </Box>
            </Box>
          );
        })()}

      {step === 'preview' && (
        <PreviewScreen
          jobs={plannedJobs}
          repoRoot={repoRoot}
          dryRun={isDryRun || isAuto}
          overwriteAll={CLI.overwrite}
          onContinue={startGeneration}
          onBack={() => setStep(mode === 'full' ? 'mode' : 'layers')}
        />
      )}

      {(step === 'generating' || step === 'done') && (
        <GenerationScreen
          onComplete={() => {
            setStep('done');
            setIsFinished(true);
          }}
          jobs={jobs}
          repoRoot={repoRoot}
          runLint={CLI.runLint}
          dryRun={isDryRun || isAuto}
          // After a review, per-file decisions (job.overwritePaths) are authoritative.
          overwrite={!review && CLI.overwrite}
        />
      )}
    </Box>
  );
};
