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

export type ReviewDecision = {
  exclude: string[];
  overwrite: string[];
};

export type PreviewScreenProps = {
  jobs: GenJob[];
  dryRun: boolean;
  repoRoot: string;
  onBack: () => void;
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

const fileState = (file: ReviewFile): FileState => {
  if (!file.exists) return 'new';

  return file.unchanged ? 'unchanged' : 'modified';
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

const CodeBrowser = ({
  files,
  onOpen,
  isActive,
  openPath,
}: CodeBrowserProps) => {
  const theme = useTheme();
  const open = files.find(file => file.relPath === openPath);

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
      renderItem={(file, _index, active) => (
        <Box gap={1}>
          <Text color={theme.colors[STATE_COLOR[fileState(file)]]}>
            {STATE_SYMBOL[fileState(file)]}
          </Text>
          <Text bold={active} color={active ? theme.colors.primary : undefined}>
            {file.relPath}
          </Text>
        </Box>
      )}
      items={files}
      isActive={isActive}
      getItemKey={file => file.relPath}
      getItemLabel={file => file.relPath}
      onSelect={file => onOpen(file.relPath)}
      height={Math.min(CODE_LIST_HEIGHT, files.length)}
    />
  );
};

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
          if (job.fields) {
            diff = generator.previewModelFields(job.name, job.fields);
          }
        } catch {}

        let files: ReviewFile[] = [];

        try {
          files = generator.reviewJob(job);
        } catch {}

        return { diff, files, name: job.name };
      }),
    [generator, jobs],
  );

  const allFiles = useMemo(
    () => reviews.flatMap(review => review.files),
    [reviews],
  );
  const reviewable = useMemo(
    () => allFiles.filter(file => !file.unchanged),
    [allFiles],
  );
  const unchangedCount = allFiles.length - reviewable.length;

  const changes = useMemo<FileChangeItem[]>(
    () =>
      reviewable.map(file =>
        file.exists
          ? {
              type: 'modify',
              path: file.relPath,
              after: file.content,
              before: file.current ?? '',
            }
          : { type: 'create', path: file.relPath },
      ),
    [reviewable],
  );

  const [accepted, setAccepted] = useState<Set<string>>(
    () =>
      new Set(
        reviewable
          .filter(file => !file.exists || overwriteAll)
          .map(file => file.relPath),
      ),
  );
  const rejected = useMemo(
    () =>
      new Set(
        reviewable
          .map(file => file.relPath)
          .filter(path => !accepted.has(path)),
      ),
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
        .filter(file => !file.exists && !accepted.has(file.relPath))
        .map(file => file.relPath),
      overwrite: reviewable
        .filter(file => file.exists && accepted.has(file.relPath))
        .map(file => file.relPath),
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
    file => !file.exists && accepted.has(file.relPath),
  ).length;
  const overwriteCount = reviewable.filter(
    file => file.exists && accepted.has(file.relPath),
  ).length;
  const skipCount = rejected.size;
  const schemaChanges = reviews.filter(review => review.diff.changed);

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
                    setAccepted(new Set(reviewable.map(file => file.relPath)))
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
                  schemaChanges.map(review => (
                    <Box
                      marginBottom={1}
                      key={review.name}
                      flexDirection="column"
                    >
                      <DiffView
                        context={2}
                        mode="unified"
                        newText={review.diff.after}
                        oldText={review.diff.before}
                        filename={`model ${review.name}`}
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
