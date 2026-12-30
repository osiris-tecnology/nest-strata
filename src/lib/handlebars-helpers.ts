import pluralize from 'pluralize';
import Handlebars from 'handlebars';
import helpers from 'handlebars-helpers';
import {
  noCase,
  camelCase,
  kebabCase,
  snakeCase,
  pascalCase,
  sentenceCase,
} from 'change-case';

import { type PrismaField } from '@/lib/prisma-schema';

export type TemplateField = {
  isInt: boolean;
  required: boolean;
} & PrismaField;

type FieldUse = 'input' | 'unique' | 'response';

const documentedType = (field: TemplateField) => {
  const { type, name, isInt, isUuid } = field;

  if (field.isEnum) {
    return {
      example: `'${field.enumType[0]}'`,
      type: `{ enum: [${field.enumType.map(value => `'${value}'`).join(', ')}] }`,
    };
  }

  if (isUuid) {
    return {
      type: "'uuid'",
      example: "'0198b7f0-5f0e-7c3a-9d53-0f2b6f6f1c12'",
    };
  }

  if (type === 'Date') {
    return { type: "'date-time'", example: "'2026-01-31T12:00:00.000Z'" };
  }

  if (type === 'boolean') return { example: 'true', type: "'boolean'" };

  if (type === 'number') {
    return { example: '10', type: isInt ? "'integer'" : "'number'" };
  }

  return name.includes('email')
    ? { type: "'email'", example: "'user@example.com'" }
    : { type: "'string'", example: `'${sentenceCase(name)}'` };
};

const describeField = ({ name, type }: TemplateField, model: string) => {
  if (name === 'created_at') return `When the ${noCase(model)} was created`;

  if (name === 'updated_at') return `When the ${noCase(model)} last changed`;

  if (type === 'Date') return `Date in \`${name}\` of the ${noCase(model)}`;

  if (type === 'boolean') {
    return `Whether the ${noCase(model)} is ${noCase(name).replace(/^is /, '')}`;
  }

  return name.endsWith('_id')
    ? `Id of the ${noCase(name.slice(0, -3))}`
    : `${sentenceCase(name)} of the ${noCase(model)}`;
};

const documentField = (field: TemplateField, model: string, use: FieldUse) => {
  const { type, example } = documentedType(field);

  const isText = field.type === 'string' && !field.isUuid && !field.isEnum;

  const isOptional = {
    unique: true,
    input: field.isOptional || field.hasDefault || field.isEnum,
    response: field.isOptional && !field.hasDefault && !field.isEnum,
  }[use];

  return `{ ${[
    `type: ${type}`,
    `example: ${example}`,
    ...(isOptional ? ['optional: true'] : []),
    ...(use === 'input' && isText
      ? [
          ...(field.required ? ['isFilled: true'] : []),
          'maxLength: TEXT_LIMITS.short',
        ]
      : []),
    `description: '${describeField(field, model)}'`,
  ].join(', ')} }`;
};

let isConfigured = false;

export const getHandlebars = (): typeof Handlebars => {
  if (isConfigured) return Handlebars;

  Handlebars.registerHelper(helpers());

  const custom: Record<string, (...args: never[]) => unknown> = {
    documentField,
    words: (value: string) => noCase(value),
    snakeCase: (value: string) => snakeCase(value),
    camelCase: (value: string) => camelCase(value),
    kebabCase: (value: string) => kebabCase(value),
    sentence: (value: string) => sentenceCase(value),
    pascalCase: (value: string) => pascalCase(value),
    wordsPlural: (value: string) => noCase(pluralize(value)),
    camelCasePlural: (value: string) => camelCase(pluralize(value)),
    kebabCasePlural: (value: string) => kebabCase(pluralize(value)),
    pascalCasePlural: (value: string) => pascalCase(pluralize(value)),
    includes: (value: unknown, sub: string) =>
      typeof value === 'string' ? value.includes(sub) : false,
    notIncludes: (value: unknown, sub: string) =>
      typeof value === 'string' ? !value.includes(sub) : true,
    hasMoreUniques: (fields: TemplateField[]) =>
      Array.isArray(fields) &&
      fields.some(field => field.isUnique && field.name !== 'id'),
    uniqueUnion: (fields: TemplateField[]) => {
      const keys = fields
        .filter(field => field.isUnique && field.name !== 'id')
        .map(field => `'${field.name}'`);

      return keys.length ? keys.join(' | ') : '';
    },
    some: (
      items: Array<Record<string, unknown>>,
      key: string,
      ...rest: unknown[]
    ) => {
      const expected = rest.length > 1 ? rest[0] : true;

      return Array.isArray(items) && items.some(item => item[key] === expected);
    },
    mapTypeToGraphQLClass: (type: string) => {
      const map: Record<string, string> = {
        string: 'String',
        number: 'Number',
        boolean: 'Boolean',
        Date: 'GraphQLDateTimeISO',
      };

      return map[type.replace('?', '')] || 'String';
    },
    defaultValue: (field: TemplateField) => {
      if (field?.required) return `props.${field.name}`;
      const typeMap: Record<string, string> = {
        number: '0',
        string: "''",
        boolean: 'false',
        Date: 'new Date()',
      };

      return typeMap[field?.type] || 'undefined';
    },
  };

  Handlebars.registerHelper(custom as Handlebars.HelperDeclareSpec);

  isConfigured = true;

  return Handlebars;
};

const TYPE_MAP: Record<string, string> = {
  Int: 'number',
  Float: 'number',
  DateTime: 'Date',
  String: 'string',
  Boolean: 'boolean',
};

const convertType = (prismaType: string): string => {
  const clean = prismaType.replace('?', '');

  return TYPE_MAP[clean] || clean;
};

export const buildTemplateFields = (fields: PrismaField[]): TemplateField[] =>
  fields
    .filter(field => field.name !== 'id' && field.name !== '///')
    .map(field => ({
      ...field,
      type: convertType(field.type),
      required: !field.type.includes('?'),
      isInt: field.type.replace('?', '') === 'Int',
    }));
