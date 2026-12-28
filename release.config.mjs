const capitalize = text => text[0].toUpperCase() + text.slice(1);

const template = context => {
  const { host, owner, version, repository, currentTag, previousTag } = context;
  const repositoryUrl = `${host}/${owner}/${repository}`;

  const renderItem = (commit, text) => {
    const scope = commit.scope ? `**${commit.scope}:** ` : '';
    const closedIssues = commit.references
      .filter(reference => reference.action)
      .map(
        ({ issue }) => `, closes [#${issue}](${repositoryUrl}/issues/${issue})`,
      )
      .join('');

    return `- ${scope}${capitalize(text)} ([${commit.shortHash}](${repositoryUrl}/commit/${commit.shortHash}))${closedIssues}`;
  };

  const renderSection = (title, items) => `### ${title}\n\n${items.join('\n')}`;

  const title = context.linkCompare
    ? `[${version}](${repositoryUrl}/compare/${previousTag}...${currentTag})`
    : version;

  return [
    `# ${title} (${context.date})`,
    ...context.noteGroups.map(group =>
      renderSection(
        '🚨 Breaking Changes',
        group.notes.map(note => renderItem(note.commit, note.text)),
      ),
    ),
    ...context.commitGroups.map(group =>
      renderSection(
        group.title,
        group.commits.map(commit => renderItem(commit, commit.subject)),
      ),
    ),
  ].join('\n\n');
};

const config = {
  branches: ['main'],
  plugins: [
    [
      '@semantic-release/commit-analyzer',
      {
        preset: 'conventionalcommits',
        releaseRules: [{ type: 'refactor', release: 'patch' }],
      },
    ],
    [
      '@semantic-release/release-notes-generator',
      {
        writerOpts: { template },
        preset: 'conventionalcommits',
        presetConfig: {
          types: [
            { type: 'feat', section: '✨ Features' },
            { type: 'perf', section: '⚡️ Performance' },
            { type: 'fix', section: '🐛 Bug Fixes' },
            { type: 'revert', section: '⏪ Reverts' },
            { type: 'docs', section: '📚 Documentation' },
            { type: 'refactor', section: '♻️ Refactoring' },
            { type: 'build', section: '📦 Build' },
            { type: 'ci', effect: 'hidden' },
            { type: 'test', effect: 'hidden' },
            { type: 'chore', effect: 'hidden' },
            { type: 'style', effect: 'hidden' },
          ],
        },
      },
    ],
    ['@semantic-release/changelog', { changelogTitle: '# Changelog' }],
    '@semantic-release/npm',
    [
      '@semantic-release/git',
      {
        assets: ['package.json', 'CHANGELOG.md'],
        message: 'chore(release): ${nextRelease.version} [skip ci]',
      },
    ],
    '@semantic-release/github',
  ],
};

export default config;
