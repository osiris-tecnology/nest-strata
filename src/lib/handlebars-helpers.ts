import pluralize from 'pluralize';
import Handlebars from 'handlebars';
import helpers from 'handlebars-helpers';
import { camelCase, kebabCase, snakeCase, pascalCase } from 'change-case';

import { type PrismaField } from '@/lib/prisma-schema';

export type TemplateField = {
  isInt: boolean;
  required: boolean;
} & PrismaField;

let isConfigured = false;

export const getHandlebars = (): typeof Handlebars => {
  if (isConfigured) return Handlebars;

  Handlebars.registerHelper(helpers());

  const custom: Record<string, (...args: never[]) => unknown> = {
    snakeCase: (value: string) => snakeCase(value),
    camelCase: (value: string) => camelCase(value),
    kebabCase: (value: string) => kebabCase(value),
    pascalCase: (value: string) => pascalCase(value),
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
