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
  { value: 'rest', label: '🛣️  REST', hint: 'Controller & E2E tests' },
  { value: 'testing', hint: 'E2E tests', label: '🧪 Testing' },
  { value: 'nestjs', label: '🔌 NestJS', hint: 'Auto-wire modules' },
];

const FILE_LAYERS: Layer[] = [
  'domain',
  'application',
  'infrastructure',
  'testing',
];

const withRest = (layers: Layer[], isRest: boolean): Layer[] =>
  isRest ? [...layers, 'rest'] : layers;

const LAYER_LABEL: Record<Layer, string> = Object.fromEntries(
  LAYER_OPTIONS.map(option => [option.value, option.label]),
) as Record<Layer, string>;

const NEST_WIRE = 'nestjs:wire';

const CONFIG = loadConfig();

const AUTO_MODEL = CLI.model;
const START_DIR = CLI.repo ?? CONFIG.lastRepo ?? process.cwd();
const isDryRun = CLI.dryRun;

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

  const [modelSelection, setModelSelection] = useState<string[]>([]);
  const [names, setNames] = useState<string[]>(AUTO_MODEL ? [AUTO_MODEL] : []);
  const [fieldsByModel, setFieldsByModel] = useState<
    Record<string, PrismaField[]>
  >({});
  const [currentModelIndex, setCurrentModelIndex] = useState(0);

  const [mode, setMode] = useState<GenMode>(CONFIG.lastMode ?? 'full');
  const [isRest, setIsRest] = useState(CLI.rest);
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

  const filesByModel = useMemo(
    () =>
      Object.fromEntries(
        names.map(name => [
          name,
          attempt<GenFile[]>(
            () => generator.planFiles(name, withRest(FILE_LAYERS, isRest)),
            [],
          ),
        ]),
      ),
    [generator, names, isRest],
  );

  const plannedJobs = useMemo<GenJob[]>(() => {
    if (isAuto) {
      return [
        {
          selectedRelPaths: null,
          name: AUTO_MODEL as string,
          layers: withRest(ALL_LAYERS, isRest),
        },
      ];
    }

    if (mode === 'full') {
      return names.map(name => ({
        name,
        selectedRelPaths: null,
        fields: fieldsByModel[name],
        layers: withRest(ALL_LAYERS, isRest),
      }));
    }

    const jobLayers: Layer[] = [
      ...withRest(FILE_LAYERS, isRest),
      ...(shouldWireNest ? (['nestjs'] as Layer[]) : []),
    ];

    return names.map(name => ({
      name,
      layers: jobLayers,
      fields: fieldsByModel[name],
      selectedRelPaths: selectedRelativePaths,
    }));
  }, [
    isAuto,
    isRest,
    names,
    fieldsByModel,
    mode,
    shouldWireNest,
    selectedRelativePaths,
  ]);

  const jobs = useMemo<GenJob[]>(() => {
    if (!review) return plannedJobs;
    const exclude = new Set(review.exclude);
    const overwrite = new Set(review.overwrite);

    return plannedJobs.map(job => {
      const planned = (filesByModel[job.name] ?? []).map(file => file.relPath);
      const base = job.selectedRelPaths ?? planned;

      return {
        ...job,
        overwritePaths: base.filter(path => overwrite.has(path)),
        selectedRelPaths: base.filter(path => !exclude.has(path)),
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

  useInput(
    (_input, key) => {
      if (key.escape) goBack();
    },
    { isActive: !isFinished && BACK_STEPS.includes(step) },
  );

  useInput(
    (_input, key) => {
      if (key.escape) {
        setIsTypingPath(false);
        setPathError('');
      }
    },
    { isActive: step === 'repo' && isTypingPath },
  );

  useInput(
    (_input, key) => {
      if (key.tab) setIsTypingPath(true);
    },
    { isActive: step === 'repo' && !isTypingPath },
  );

  useInput(
    (input, key) => {
      if (input === 'q' || key.return || key.escape) exit();
    },
    { isActive: isFinished && !isAuto },
  );

  useEffect(() => {
    if (isFinished && isAuto) {
      const timer = setTimeout(() => exit(), 400);

      return () => clearTimeout(timer);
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
        chosen.map(name => [
          name,
          attempt<PrismaField[]>(() => generator.getModelFields(name), []),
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
                  nodes={models.map(model => ({ value: model, label: model }))}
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
                if (currentModelIndex > 0) {
                  setCurrentModelIndex(index => index - 1);
                } else setStep('model');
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
          <Text bold>🚀 Generation strategy{isRest && ' · with REST'}</Text>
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
                ...(generator.hasModuleSupport()
                  ? [
                      {
                        value: 'rest',
                        label: '🛣️  Full Stack + REST',
                        hint: 'all layers, plus REST routes with docs',
                      },
                    ]
                  : []),
                {
                  value: 'partial',
                  label: '🧩 Selective',
                  hint: 'pick exact files',
                },
              ]}
              onSubmit={value => {
                setIsRest(
                  value === 'full' ? CLI.rest : generator.hasModuleSupport(),
                );

                const chosen: GenMode = value === 'partial' ? value : 'full';
                setMode(chosen);

                if (chosen === 'full') {
                  setSelectedRelativePaths(null);
                  setStep('preview');
                } else {
                  const allRelativePaths = Object.values(filesByModel)
                    .flat()
                    .filter(file => file.layer !== 'rest' || CLI.rest)
                    .map(file => file.relPath);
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
            const layerNodes: TreeMultiSelectNode[] = withRest(
              FILE_LAYERS,
              isRest,
            ).flatMap(layer => {
              const layerFiles = (filesByModel[model] ?? []).filter(
                file => file.layer === layer,
              );
              if (layerFiles.length === 0) return [];

              return [
                {
                  label: LAYER_LABEL[layer],
                  value: `${model}:layer:${layer}`,
                  hint: `${layerFiles.length} files`,
                  children: layerFiles.map(file => ({
                    value: file.relPath,
                    label: file.relPath.replace(/^src\//, ''),
                  })),
                },
              ];
            });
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

          const fileCount = treeSelection.filter(
            value => value !== NEST_WIRE,
          ).length;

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
                    setSelectedRelativePaths(
                      vals.filter(value => value !== NEST_WIRE),
                    );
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
          dryRun={isDryRun}
          jobs={plannedJobs}
          repoRoot={repoRoot}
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
          dryRun={isDryRun}
          repoRoot={repoRoot}
          runLint={CLI.runLint}
          overwrite={!review && CLI.overwrite}
        />
      )}
    </Box>
  );
};
