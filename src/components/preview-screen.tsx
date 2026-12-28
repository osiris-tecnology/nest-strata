import { useMemo, useState } from 'react';

import { Box, Text } from 'ink';

import { Code } from '@/components/ui/code';
import { Help } from '@/components/ui/help';
import { Panel } from '@/components/ui/panel';
import { Badge } from '@/components/ui/badge';
import { DiffView } from '@/components/ui/diff-view';
import { ScrollView } from '@/components/ui/scroll-view';
import { VirtualList } from '@/components/ui/virtual-list';
import { TabbedContent } from '@/components/ui/tabbed-content';
import { useTheme, type Theme } from '@/components/ui/theme-provider';
import { FileChange, type FileChangeItem } from '@/components/ui/file-change';

import { useInput } from '@/hooks/use-input';

import { KEYMAPS } from '@/lib/shortcuts';
import { type GenJob, createGenerator, type ReviewFile } from '@/lib/generator';

/** What the user decided in the review: files to drop and files to overwrite. */
export type ReviewDecision = {
  /** New files the user rejected; they are not generated at all. */
  exclude: string[];
  /** Existing files the user approved for overwrite. */
  overwrite: string[];
};

export type PreviewScreenProps = {
  jobs: GenJob[];
  dryRun: boolean;
  repoRoot: string;
  onBack: () => void;
  /** Pre-approve every overwrite (`--yes`). */
  overwriteAll: boolean;
  onContinue: (decision: ReviewDecision) => void;
};

type Tab = 'code' | 'files' | 'schema';

const FILE_WINDOW = 12;
const DIFF_HEIGHT = 16;
const CODE_HEIGHT = 18;
const CODE_LIST_HEIGHT = 14;

type ModelReview = {
  name: string;
  files: ReviewFile[];
  diff: { after: string; before: string; changed: boolean };
};

type FileState = 'new' | 'modified' | 'unchanged';

const fileState = (f: ReviewFile): FileState => {
  if (!f.exists) return 'new';

  return f.unchanged ? 'unchanged' : 'modified';
};

const STATE_SYMBOL: Record<FileState, string> = {
  new: '+',
  modified: '±',
  unchanged: '=',
};

const STATE_COLOR: Record<FileState, keyof Theme['colors']> = {
  new: 'success',
  modified: 'warning',
  unchanged: 'mutedForeground',
};

type CodeBrowserProps = {
  isActive: boolean;
  files: ReviewFile[];
  openPath: null | string;
  onOpen: (path: string) => void;
};

/** File list → syntax-highlighted, scrollable rendered output. */
const CodeBrowser = ({
  files,
  onOpen,
  isActive,
  openPath,
}: CodeBrowserProps) => {
  const theme = useTheme();
  const open = files.find(f => f.relPath === openPath);

  if (open) {
    const lineCount = open.content.split('\n').length;

    return (
      <Box gap={1} flexDirection="column">
        <Box gap={1}>
          <Badge variant={open.exists ? 'warning' : 'success'}>
            {fileState(open)}
          </Badge>
          <Text bold>{open.relPath}</Text>
          <Text dimColor>{`${lineCount} lines`}</Text>
        </Box>
        <ScrollView
          isActive={isActive}
          height={CODE_HEIGHT}
          contentHeight={lineCount + 2}
          aria-label={`Rendered ${open.relPath}`}
        >
          <Code language="typescript" showLineNumbers>
            {open.content}
          </Code>
        </ScrollView>
      </Box>
    );
  }

  return (
    <VirtualList
      renderItem={(f, _index, active) => (
        <Box gap={1}>
          <Text color={theme.colors[STATE_COLOR[fileState(f)]]}>
            {STATE_SYMBOL[fileState(f)]}
          </Text>
          <Text bold={active} color={active ? theme.colors.primary : undefined}>
            {f.relPath}
          </Text>
        </Box>
      )}
      items={files}
      isActive={isActive}
      getItemKey={f => f.relPath}
      getItemLabel={f => f.relPath}
      onSelect={f => onOpen(f.relPath)}
      height={Math.min(CODE_LIST_HEIGHT, files.length)}
    />
  );
};

/**
 * Review step: renders every planned file in memory and lets the user decide,
 * per file, what gets written. New files default to "write", changed existing
 * files default to "keep" (unless `--yes`), and byte-identical files are left
 * alone. Nothing is written here.
 */
export const PreviewScreen = ({
  jobs,
  dryRun,
  onBack,
  repoRoot,
  onContinue,
  overwriteAll,
}: PreviewScreenProps) => {
  const generator = useMemo(() => createGenerator(repoRoot), [repoRoot]);
  const [tab, setTab] = useState<Tab>('files');
  const [openPath, setOpenPath] = useState<null | string>(null);

  const reviews = useMemo<ModelReview[]>(
    () =>
      jobs.map(job => {
        let diff = { after: '', before: '', changed: false };

        try {
          if (job.fields)
            diff = generator.previewModelFields(job.name, job.fields);
        } catch {
          /* ignore */
        }

        let files: ReviewFile[] = [];

        try {
          files = generator.reviewJob(job);
        } catch {
          /* ignore */
        }

        return { diff, files, name: job.name };
      }),
    [generator, jobs],
  );

  const allFiles = useMemo(() => reviews.flatMap(r => r.files), [reviews]);
  const reviewable = useMemo(
    () => allFiles.filter(f => !f.unchanged),
    [allFiles],
  );
  const unchangedCount = allFiles.length - reviewable.length;

  const changes = useMemo<FileChangeItem[]>(
    () =>
      reviewable.map(f =>
        f.exists
          ? {
              type: 'modify',
              path: f.relPath,
              after: f.content,
              before: f.current ?? '',
            }
          : { type: 'create', path: f.relPath },
      ),
    [reviewable],
  );

  const [accepted, setAccepted] = useState<Set<string>>(
    () =>
      new Set(
        reviewable.filter(f => !f.exists || overwriteAll).map(f => f.relPath),
      ),
  );
  const rejected = useMemo(
    () => new Set(reviewable.map(f => f.relPath).filter(p => !accepted.has(p))),
    [reviewable, accepted],
  );

  const setDecision = (path: string, write: boolean) =>
    setAccepted(previous => {
      const next = new Set(previous);
      if (write) next.add(path);
      else next.delete(path);

      return next;
    });

  const submit = () =>
    onContinue({
      exclude: reviewable
        .filter(f => !f.exists && !accepted.has(f.relPath))
        .map(f => f.relPath),
      overwrite: reviewable
        .filter(f => f.exists && accepted.has(f.relPath))
        .map(f => f.relPath),
    });

  useInput((input, key) => {
    if (key.escape) {
      if (tab === 'code' && openPath) setOpenPath(null);
      else onBack();
    } else if (input === 'g') {
      submit();
    }
  });

  const writeNew = reviewable.filter(
    f => !f.exists && accepted.has(f.relPath),
  ).length;
  const overwriteCount = reviewable.filter(
    f => f.exists && accepted.has(f.relPath),
  ).length;
  const skipCount = rejected.size;
  const schemaChanges = reviews.filter(r => r.diff.changed);

  return (
    <Box gap={1} flexDirection="column">
      <Box gap={1}>
        <Text bold>🔍 Review changes</Text>
        <Text dimColor>
          {jobs.length} model{jobs.length === 1 ? '' : 's'} · {allFiles.length}{' '}
          file
          {allFiles.length === 1 ? '' : 's'}
          {dryRun ? ' · dry-run (nothing will be written)' : ''}
        </Text>
      </Box>
      <Box gap={1}>
        <Badge variant="success">{`create ${writeNew}`}</Badge>
        <Badge variant="warning">{`overwrite ${overwriteCount}`}</Badge>
        <Badge variant="secondary">{`skip ${skipCount}`}</Badge>
        {unchangedCount > 0 && (
          <Badge variant="info">{`unchanged ${unchangedCount}`}</Badge>
        )}
      </Box>

      <TabbedContent
        tabs={[
          {
            id: 'files',
            label: `Files (${reviewable.length})`,
            content:
              changes.length > 0 ? (
                <FileChange
                  onAcceptAll={() =>
                    setAccepted(new Set(reviewable.map(f => f.relPath)))
                  }
                  diffContext={2}
                  changes={changes}
                  acceptedPaths={accepted}
                  rejectedPaths={rejected}
                  maxVisible={FILE_WINDOW}
                  isActive={tab === 'files'}
                  maxDiffHeight={DIFF_HEIGHT}
                  onAccept={path => setDecision(path, true)}
                  onReject={path => setDecision(path, false)}
                />
              ) : (
                <Text dimColor>
                  {allFiles.length === 0
                    ? 'No files planned (nothing selected).'
                    : 'Every planned file already exists with identical content.'}
                </Text>
              ),
          },
          {
            id: 'schema',
            label: `Schema (${schemaChanges.length})`,
            content: (
              <Panel title="prisma/schema.prisma">
                {schemaChanges.length > 0 ? (
                  schemaChanges.map(r => (
                    <Box key={r.name} marginBottom={1} flexDirection="column">
                      <DiffView
                        context={2}
                        mode="unified"
                        newText={r.diff.after}
                        oldText={r.diff.before}
                        filename={`model ${r.name}`}
                      />
                    </Box>
                  ))
                ) : (
                  <Text dimColor>No changes to prisma/schema.prisma.</Text>
                )}
              </Panel>
            ),
          },
          {
            id: 'code',
            label: 'Code',
            content: (
              <CodeBrowser
                files={allFiles}
                openPath={openPath}
                onOpen={setOpenPath}
                isActive={tab === 'code'}
              />
            ),
          },
        ]}
        value={tab}
        tabBarStyle="box"
        onValueChange={id => setTab(id as Tab)}
      />

      <Help
        keymap={tab === 'code' ? KEYMAPS['Review · Code'] : KEYMAPS.Review}
        compact
      />
    </Box>
  );
};
