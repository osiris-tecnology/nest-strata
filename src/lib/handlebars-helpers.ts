import pluralize from 'pluralize';
import Handlebars from 'handlebars';
import helpers from 'handlebars-helpers';
import { camelCase, kebabCase, snakeCase, pascalCase } from 'change-case';

import { type PrismaField } from '@/lib/prisma-schema';

export type TemplateField = {
  isInt: boolean;
  /** true when the Prisma field is not optional (no trailing `?`). */
  required: boolean;
} & PrismaField;

let isConfigured = false;

/**
 * Registers handlebars-helpers plus the custom helpers the templates in
 * bundled `templates/` rely on, on a shared instance.
 */
export const getHandlebars = (): typeof Handlebars => {
  if (isConfigured) return Handlebars;

  Handlebars.registerHelper(helpers());

  const custom: Record<string, (...args: never[]) => unknown> = {
    snakeCase: (s: string) => snakeCase(s),
    camelCase: (s: string) => camelCase(s),
    kebabCase: (s: string) => kebabCase(s),
    pascalCase: (s: string) => pascalCase(s),
    camelCasePlural: (s: string) => camelCase(pluralize(s)),
    kebabCasePlural: (s: string) => kebabCase(pluralize(s)),
    pascalCasePlural: (s: string) => pascalCase(pluralize(s)),
    includes: (s: unknown, sub: string) =>
      typeof s === 'string' ? s.includes(sub) : false,
    notIncludes: (s: unknown, sub: string) =>
      typeof s === 'string' ? !s.includes(sub) : true,
    hasMoreUniques: (fields: TemplateField[]) =>
      Array.isArray(fields) && fields.some(f => f.isUnique && f.name !== 'id'),
    uniqueUnion: (fields: TemplateField[]) => {
      const keys = fields
        .filter(f => f.isUnique && f.name !== 'id')
        .map(f => `'${f.name}'`);

      return keys.length ? keys.join(' | ') : '';
    },
    // `(some fields "isOptional")` checks a flag; `(some fields "type" "string")`
    // compares against a value. Handlebars appends its options object last.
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

/** Maps Prisma fields to the shape the templates expect (TS types, `required`). */
export const buildTemplateFields = (fields: PrismaField[]): TemplateField[] =>
  fields
    .filter(f => f.name !== 'id' && f.name !== '///')
    .map(f => ({
      ...f,
      type: convertType(f.type),
      required: !f.type.includes('?'),
      isInt: f.type.replace('?', '') === 'Int',
    }));
