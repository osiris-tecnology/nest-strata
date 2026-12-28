import { useMemo, useState, useEffect, useCallback } from 'react';

import { Box, Text } from 'ink';

import { Help } from '@/components/ui/help';
import { Alert } from '@/components/ui/alert';
import { Panel } from '@/components/ui/panel';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { Toggle } from '@/components/ui/toggle';
import { Confirm } from '@/components/ui/confirm';
import { Checkbox } from '@/components/ui/checkbox';
import { TextInput } from '@/components/ui/text-input';
import { FormField } from '@/components/ui/form-field';
import { useTheme } from '@/components/ui/theme-provider';
import { Table, type Column } from '@/components/ui/table';
import { Form, useFormContext } from '@/components/ui/form';
import { Toast, type ToastVariant } from '@/components/ui/toast';

import { useInput } from '@/hooks/use-input';
import { FocusScope, useInteraction } from '@/hooks/use-interaction';

import { KEYMAPS } from '@/lib/shortcuts';
import { type PrismaField } from '@/lib/prisma-schema';

export type FieldEditorProps = {
  /** Called when the user presses Esc at the top level (step navigation). */
  onBack?: () => void;
  /** Fields parsed from the selected Prisma model. */
  initialFields: PrismaField[];
  /** Called with the final (possibly edited) field set when the user continues. */
  onSubmit: (fields: PrismaField[]) => void;
};

type Mode = 'list' | 'form' | 'pick-edit' | 'pick-delete' | 'confirm-delete';

type Notice = {
  id: number;
  message: string;
  variant: ToastVariant;
};

/** Scalar Prisma types offered when creating/editing a field. */
const BASE_TYPES = [
  'String',
  'Int',
  'Float',
  'Boolean',
  'DateTime',
  'Json',
  'BigInt',
  'Decimal',
];

type TableRow = {
  name: string;
  type: string;
  attributes: string;
} & Record<string, unknown>;

type Draft = {
  name: string;
  type: string;
  unique: boolean;
  optional: boolean;
  defaultValue: string;
};

const EMPTY_DRAFT: Draft = {
  name: '',
  unique: false,
  type: 'String',
  optional: false,
  defaultValue: '',
};

const baseType = (t: string): string => t.replace('?', '').replace('[]', '');

const describeAttributes = (f: PrismaField): string =>
  [
    f.isOptional ? 'optional' : 'required',
    f.isUnique ? 'unique' : '',
    f.hasDefault ? `= ${f.defaultValue}` : '',
    f.isEnum ? 'enum' : '',
  ]
    .filter(Boolean)
    .join(' · ');

const COLUMNS: Column<TableRow>[] = [
  { key: 'name', header: 'Field' },
  { key: 'type', header: 'Type' },
  { key: 'attributes', header: 'Attributes' },
];

type TypeCyclerProps = {
  id: string;
  value: string;
  types: string[];
  enumTypes: Set<string>;
  onChange: (value: string) => void;
};

/** Inline ←/→ picker; registers with the surrounding FocusScope for Tab order. */
const TypeCycler = ({
  id,
  types,
  value,
  onChange,
  enumTypes,
}: TypeCyclerProps) => {
  const theme = useTheme();
  const index = Math.max(0, types.indexOf(value));

  const { isFocused } = useInteraction(
    (_input, key) => {
      if (key.leftArrow)
        onChange(types[(index - 1 + types.length) % types.length]);
      else if (key.rightArrow) onChange(types[(index + 1) % types.length]);
    },
    { id },
  );

  return (
    <Box gap={1}>
      <Text
        color={
          isFocused ? theme.colors.focusRing : theme.colors.mutedForeground
        }
      >
        {isFocused ? '›' : ' '} ‹
      </Text>
      <Text
        bold={isFocused}
        color={isFocused ? theme.colors.primary : undefined}
      >
        {value}
      </Text>
      <Text
        color={
          isFocused ? theme.colors.focusRing : theme.colors.mutedForeground
        }
      >
        ›
      </Text>
      {enumTypes.has(value) && <Badge variant="secondary">enum</Badge>}
      <Text dimColor>{`${index + 1}/${types.length}`}</Text>
    </Box>
  );
};

type FieldFormBodyProps = {
  draft: Draft;
  types: string[];
  enumTypes: Set<string>;
  setDraft: (patch: Partial<Draft>) => void;
};

/** Rendered inside <Form> so it can mirror values into the form and read errors. */
const FieldFormBody = ({
  draft,
  types,
  setDraft,
  enumTypes,
}: FieldFormBodyProps) => {
  const { errors, setFieldValue } = useFormContext();

  useEffect(() => {
    setFieldValue('name', draft.name);
  }, [draft.name, setFieldValue]);

  return (
    <FocusScope initialFocusId="field-name" active>
      <Box gap={1} flexDirection="column">
        <FormField
          label="Name"
          error={errors.name}
          hint="valid identifier, e.g. email"
          required
        >
          <TextInput
            id="field-name"
            value={draft.name}
            placeholder="e.g. email"
            onChange={name => setDraft({ name })}
          />
        </FormField>
        <FormField label="Type" hint="←/→ to change">
          <TypeCycler
            types={types}
            id="field-type"
            value={draft.type}
            enumTypes={enumTypes}
            onChange={type => setDraft({ type })}
          />
        </FormField>
        <Box gap={3}>
          <Toggle
            id="field-optional"
            checked={draft.optional}
            label="Optional (nullable)"
            onCheckedChange={optional => setDraft({ optional })}
          />
          <Checkbox
            label="@unique"
            id="field-unique"
            checked={draft.unique}
            onCheckedChange={unique => setDraft({ unique })}
          />
        </Box>
        <FormField
          label="Default value"
          hint="optional — e.g. true, 0, uuidv7()"
        >
          <TextInput
            id="field-default"
            placeholder="none"
            value={draft.defaultValue}
            onChange={defaultValue => setDraft({ defaultValue })}
          />
        </FormField>
      </Box>
    </FocusScope>
  );
};

/**
 * Interactive editor for a Prisma model's fields. Lets the user add, edit and
 * delete fields before generation. Nothing is written back to `schema.prisma`;
 * the edited set is handed to the generator as an in-memory override.
 */
export const FieldEditor = ({
  onBack,
  onSubmit,
  initialFields,
}: FieldEditorProps) => {
  const [fields, setFields] = useState<PrismaField[]>(initialFields);
  const [mode, setMode] = useState<Mode>('list');
  const [notice, setNotice] = useState<null | Notice>(null);

  // Draft state for the add/edit form.
  const [editingIndex, setEditingIndex] = useState<null | number>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const updateDraft = (patch: Partial<Draft>) =>
    setDraft(d => ({ ...d, ...patch }));

  // Index targeted by the pick-edit / pick-delete / confirm-delete flows.
  const [targetIndex, setTargetIndex] = useState<null | number>(null);

  // Enum type -> allowed values, harvested from the original fields so we can
  // preserve enum metadata when a field keeps its enum type.
  const enumMap = useMemo(
    () =>
      new Map(
        initialFields
          .filter(f => f.isEnum)
          .map(f => [baseType(f.type), f.enumType] as const),
      ),
    [initialFields],
  );

  const types = useMemo(() => [...BASE_TYPES, ...enumMap.keys()], [enumMap]);
  const enumTypes = useMemo(() => new Set(enumMap.keys()), [enumMap]);

  const rows: TableRow[] = fields.map(f => ({
    name: f.name,
    type: f.type,
    attributes: describeAttributes(f),
  }));

  const notify = (variant: ToastVariant, message: string) =>
    setNotice(previous => ({ id: (previous?.id ?? 0) + 1, variant, message }));
  // Stable identity: Toast restarts its timer whenever onDismiss changes.
  const dismissNotice = useCallback(() => setNotice(null), []);

  // Escape returns to the list from the pickers (the form handles its own Esc).
  useInput(
    (_input, key) => {
      if (key.escape) setMode('list');
    },
    {
      isActive:
        mode === 'pick-edit' ||
        mode === 'pick-delete' ||
        mode === 'confirm-delete',
    },
  );

  // Escape at the top level goes back to the previous step (if allowed).
  useInput(
    (_input, key) => {
      if (key.escape) onBack?.();
    },
    { isActive: mode === 'list' && Boolean(onBack) },
  );

  const startAdd = () => {
    setEditingIndex(null);
    setDraft(EMPTY_DRAFT);
    setMode('form');
  };

  const startEdit = (index: number) => {
    const f = fields[index];
    if (!f) return;
    setEditingIndex(index);
    setDraft({
      name: f.name,
      unique: f.isUnique,
      type: baseType(f.type),
      optional: f.isOptional,
      defaultValue: f.defaultValue ?? '',
    });
    setMode('form');
  };

  const validateName = (value: unknown): null | string => {
    const v = String(value ?? '').trim();
    if (!v) return 'Field name is required.';

    if (!/^[A-Za-z_]\w*$/.test(v)) {
      return 'Use a valid identifier (letters, digits, underscore).';
    }

    const clash = fields.findIndex(f => f.name === v);

    if (clash !== -1 && clash !== editingIndex) {
      return `A field named "${v}" already exists.`;
    }

    return null;
  };

  const commitField = () => {
    const name = draft.name.trim();
    const isEnum = enumMap.has(draft.type);
    const defaultValue = draft.defaultValue.trim() || null;

    const next: PrismaField = {
      name,
      isEnum,
      defaultValue,
      isObjectId: false,
      isHideField: false,
      isUnique: draft.unique,
      isOptional: draft.optional,
      hasDefault: defaultValue !== null,
      type: `${draft.type}${draft.optional ? '?' : ''}`,
      enumType: isEnum ? (enumMap.get(draft.type) ?? []) : [],
    };

    if (editingIndex === null) {
      setFields(previous => [...previous, next]);
      notify('success', `Added field "${name}".`);
    } else {
      setFields(previous =>
        previous.map((f, index) => (index === editingIndex ? next : f)),
      );
      notify('success', `Updated field "${name}".`);
    }

    setMode('list');
  };

  const deleteField = (index: number) => {
    const removed = fields[index];
    setFields(previous => previous.filter((_, index_) => index_ !== index));
    notify('warning', `Deleted field "${removed?.name ?? ''}".`);
    setMode('list');
  };

  // ----- LIST MODE -----------------------------------------------------------
  if (mode === 'list') {
    const menu = [
      { value: 'add', hint: 'new column', label: '➕ Add field' },
      {
        value: 'edit',
        hint: 'change a field',
        label: '✏️  Edit field',
        disabled: fields.length === 0,
      },
      {
        value: 'delete',
        hint: 'remove a field',
        label: '🗑️  Delete field',
        disabled: fields.length === 0,
      },
      {
        value: 'continue',
        label: '✅ Continue',
        hint: 'generate with these fields',
      },
    ];

    return (
      <Box gap={1} flexDirection="column">
        <Panel title={`Fields (${fields.length})`}>
          {fields.length === 0 ? (
            <Text dimColor>No fields yet — add one to get started.</Text>
          ) : (
            <Table<TableRow> data={rows} maxRows={15} columns={COLUMNS} />
          )}
        </Panel>

        {notice && (
          <Toast
            key={notice.id}
            duration={2500}
            variant={notice.variant}
            message={notice.message}
            onDismiss={dismissNotice}
          />
        )}

        <Box flexDirection="column">
          <Help keymap={KEYMAPS.Fields} compact />
          <Select
            onSubmit={value => {
              if (value === 'add') startAdd();
              else if (value === 'edit') setMode('pick-edit');
              else if (value === 'delete') setMode('pick-delete');
              else onSubmit(fields);
            }}
            options={menu}
            key={`menu-${fields.length}`}
          />
        </Box>
      </Box>
    );
  }

  // ----- PICK A FIELD (edit / delete) ---------------------------------------
  if (mode === 'pick-edit' || mode === 'pick-delete') {
    const isDelete = mode === 'pick-delete';
    const options = fields.map((f, index) => ({
      hint: f.type,
      label: f.name,
      value: String(index),
    }));

    return (
      <Box gap={1} flexDirection="column">
        <Text bold>
          {isDelete
            ? '🗑️  Select a field to delete'
            : '✏️  Select a field to edit'}
        </Text>
        <Help keymap={{ Enter: 'pick', Esc: 'cancel' }} compact />
        <Select
          onSubmit={value => {
            const index = Number(value);

            if (isDelete) {
              setTargetIndex(index);
              setMode('confirm-delete');
            } else {
              startEdit(index);
            }
          }}
          options={options}
        />
      </Box>
    );
  }

  // ----- CONFIRM DELETE ------------------------------------------------------
  if (mode === 'confirm-delete' && targetIndex !== null) {
    const field = fields[targetIndex];

    return (
      <Box gap={1} flexDirection="column">
        <Alert variant="warning" title="Confirm delete">
          {`This will remove "${field?.name ?? ''}" from the generated code.`}
        </Alert>
        <Confirm
          variant="danger"
          cancelLabel="Keep"
          defaultValue={false}
          confirmLabel="Delete"
          onCancel={() => setMode('list')}
          onConfirm={() => deleteField(targetIndex)}
          message={` Delete field "${field?.name ?? ''}"?`}
        />
      </Box>
    );
  }

  // ----- ADD / EDIT FORM -----------------------------------------------------
  const title = editingIndex === null ? '➕ Add a new field' : '✏️  Edit field';

  return (
    <Box gap={1} flexDirection="column">
      <Box gap={1}>
        <Text bold>{title}</Text>
        <Badge variant="info">{draft.name || 'unnamed'}</Badge>
        <Badge variant="secondary">{`${draft.type}${draft.optional ? '?' : ''}`}</Badge>
      </Box>
      <Help keymap={KEYMAPS['Field form']} compact />
      <Form
        onSubmit={commitField}
        aria-label="Field form"
        onCancel={() => setMode('list')}
        initialValues={{ name: draft.name }}
        fields={[{ name: 'name', validate: validateName }]}
      >
        <FieldFormBody
          draft={draft}
          types={types}
          enumTypes={enumTypes}
          setDraft={updateDraft}
        />
      </Form>
    </Box>
  );
};
