import { readFileSync } from 'node:fs';

export type PrismaField = {
  name: string;
  type: string;
  isEnum: boolean;
  isUuid?: boolean;
  isUnique: boolean;
  enumType: string[];
  isObjectId: boolean;
  hasDefault: boolean;
  isOptional: boolean;
  isHideField: boolean;
  defaultValue: null | string;
};

export type PrismaModel = {
  name: string;
  tableName?: string;
  fields: PrismaField[];
  indexes: { fields: string[] }[];
  uniqueConstraints: { fields: string[] }[];
};

const parseConstraint = (body: string, regex: RegExp) =>
  [...body.matchAll(regex)].map(([, list]) => ({
    fields: list.split(',').map(field => field.trim()),
  }));

const parseEnumValues = (schema: string, enumName: string): string[] => {
  const enumMatch = new RegExp(`enum ${enumName} \\{([\\S\\s]+?)\\}`).exec(
    schema,
  );

  if (!enumMatch) return [];

  return enumMatch[1]
    .split('\n')
    .map(value => value.trim())
    .filter(Boolean);
};

const parseField = (
  schema: string,
  modelNames: string[],
  currentLine: string,
  previousLine: string | undefined,
): PrismaField[] => {
  if (
    !currentLine ||
    currentLine.startsWith('@') ||
    currentLine.startsWith('@@') ||
    currentLine.startsWith('///')
  ) {
    return [];
  }

  const parts = currentLine.split(/\s+/);
  if (parts.length < 2) return [];

  const [name, type] = parts;
  const cleanType = type.replace('?', '').replace('[]', '');
  if (modelNames.includes(cleanType)) return [];

  const defaultMatch = currentLine.match(/@default\(([^)]+)\)/);
  const defaultValue = defaultMatch
    ? defaultMatch[1]
        .replace(/now\(\)/, 'new Date()')
        .replace(/uuid\(\)/, 'uuidv7()')
        .replace(/uuid\(7\)/, 'uuidv7()')
        .replace(/true/, 'true')
        .replace(/false/, 'false')
    : null;

  const isUpdatedAt = currentLine.includes('@updatedAt');

  const isEnum = schema.includes(`enum ${cleanType}`);

  return [
    {
      name,
      type,
      isEnum,
      isOptional: type.includes('?'),
      isUuid: currentLine.includes('@db.Uuid'),
      isUnique: currentLine.includes('@unique'),
      isObjectId: currentLine.includes('@db.ObjectId'),
      enumType: isEnum ? parseEnumValues(schema, cleanType) : [],
      isHideField: Boolean(previousLine?.includes('@HideField')),
      defaultValue: defaultValue ?? (isUpdatedAt ? 'now(' : null),
      hasDefault: currentLine.includes('@default') || isUpdatedAt,
    },
  ];
};

// Parses models, scalar/enum fields, defaults and constraints from schema.prisma.
const parseModels = (schema: string): PrismaModel[] => {
  const modelNames = [...schema.matchAll(/model (\w+) {/g)].map(
    ([, name]) => name,
  );

  return [...schema.matchAll(/model (\w+) {([\S\s]*?)^}/gm)].map(
    ([, modelName, modelBody]) => {
      const rawLines = modelBody.trim().split('\n');
      const fields = rawLines.flatMap((line, index) =>
        parseField(
          schema,
          modelNames,
          line.trim(),
          rawLines[index - 1]?.trim(),
        ),
      );

      return {
        fields,
        name: modelName,
        tableName: modelBody.match(/@@map\(["'](.+?)["']\)/)?.[1],
        indexes: parseConstraint(modelBody, /@@index\(\[([^\]]+)]\)/g),
        uniqueConstraints: parseConstraint(
          modelBody,
          /@@unique\(\[([^\]]+)]\)/g,
        ),
      };
    },
  );
};

export const parsePrismaSchema = (schemaPath: string): PrismaModel[] =>
  parseModels(readFileSync(schemaPath, 'utf8'));
