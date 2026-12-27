export type JsonTarget = 'typescript' | 'zod' | 'jsonschema' | 'go' | 'pydantic' | 'sql';

export const ALL_TARGETS: JsonTarget[] = ['typescript', 'zod', 'jsonschema', 'go', 'pydantic', 'sql'];

type Node =
  | { kind: 'string'; format?: 'date-time' | 'date' }
  | { kind: 'integer' | 'number' | 'boolean' | 'null' | 'any' }
  | { kind: 'array'; items: Node }
  | { kind: 'object'; props: Map<string, Prop> }
  | { kind: 'union'; options: Node[] };

interface Prop {
  type: Node;
  optional: boolean;
}

function inferNode(value: unknown): Node {
  if (value === null || value === undefined) return { kind: 'null' };
  if (typeof value === 'boolean') return { kind: 'boolean' };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { kind: 'number' };
    return { kind: Number.isInteger(value) ? 'integer' : 'number' };
  }
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value)) return { kind: 'string', format: 'date-time' };
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { kind: 'string', format: 'date' };
    return { kind: 'string' };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return { kind: 'array', items: { kind: 'any' } };
    return { kind: 'array', items: mergeNodes(value.map(inferNode)) };
  }
  if (typeof value === 'object') {
    const props = new Map<string, Prop>();
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      props.set(k, { type: inferNode(v), optional: false });
    }
    return { kind: 'object', props };
  }
  return { kind: 'any' };
}

function flattenOptions(node: Node): Node[] {
  return node.kind === 'union' ? node.options.flatMap(flattenOptions) : [node];
}

function samePrimitive(a: Node, b: Node): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'string' && b.kind === 'string') return a.format === b.format;
  return true;
}

export function mergeNodes(nodes: Node[]): Node {
  if (nodes.length === 0) return { kind: 'any' };
  const flat = nodes.flatMap(flattenOptions);

  if (flat.some((n) => n.kind === 'any')) return { kind: 'any' };

  // Merge objects together so keys missing in some items become optional.
  const objects = flat.filter((n): n is Extract<Node, { kind: 'object' }> => n.kind === 'object');
  const nonObjects = flat.filter((n) => n.kind !== 'object');

  const merged: Node[] = [];
  if (objects.length > 0) {
    const allKeys = new Set<string>();
    for (const o of objects) for (const k of o.props.keys()) allKeys.add(k);
    const props = new Map<string, Prop>();
    for (const key of allKeys) {
      const present = objects.filter((o) => o.props.has(key));
      const optional = present.some((o) => o.props.get(key)!.optional) || present.length < objects.length;
      const type = mergeNodes(present.map((o) => o.props.get(key)!.type));
      props.set(key, { type, optional });
    }
    merged.push({ kind: 'object', props });
  }

  // Collapse numeric int+number, merge strings ignoring format conflicts
  const rest: Node[] = [];
  for (const n of nonObjects) {
    const existingIdx = rest.findIndex((r) => samePrimitive(r, n));
    if (existingIdx === -1) {
      rest.push(n);
    }
  }
  const hasInteger = rest.some((n) => n.kind === 'integer');
  const hasNumber = rest.some((n) => n.kind === 'number');
  const deduped = rest.filter((n) => !(n.kind === 'integer' && hasNumber && hasInteger));
  merged.push(...deduped);

  if (merged.length === 1) return merged[0];
  // Preserve stable ordering
  const order = ['object', 'array', 'string', 'integer', 'number', 'boolean', 'null'];
  merged.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  return { kind: 'union', options: merged };
}

function isIdent(s: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s) && !['default', 'delete', 'class', 'function', 'new', 'return', 'import', 'export'].includes(s);
}

function toPascal(s: string): string {
  const p = s
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  return p || 'Field';
}

function toSnake(s: string): string {
  const out = s
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  return /^[0-9]/.test(out) ? `col_${out}` : out || 'field';
}

// ---------- TypeScript ----------
function tsType(n: Node): string {
  switch (n.kind) {
    case 'string': return 'string';
    case 'integer':
    case 'number': return 'number';
    case 'boolean': return 'boolean';
    case 'null': return 'null';
    case 'any': return 'unknown';
    case 'array': {
      const inner = tsType(n.items);
      return inner.includes('|') || inner.includes('\n') ? `Array<${inner}>` : `${inner}[]`;
    }
    case 'object': {
      const lines: string[] = ['{'];
      for (const [k, p] of n.props) {
        const key = isIdent(k) ? k : JSON.stringify(k);
        lines.push(`  ${key}${p.optional ? '?' : ''}: ${tsType(p.type)};`);
      }
      lines.push('}');
      return lines.join('\n');
    }
    case 'union': return n.options.map(tsType).join(' | ');
  }
}

function renderTs(root: Node, name: string): string {
  const clean = toPascal(name);
  const objRoot = root.kind === 'object' ? root : root.kind === 'array' && root.items.kind === 'object' ? root.items : null;
  if (objRoot) {
    const iface = `export interface ${clean} {\n${[...objRoot.props.entries()]
      .map(([k, p]) => `  ${isIdent(k) ? k : JSON.stringify(k)}${p.optional ? '?' : ''}: ${tsType(p.type)};`)
      .join('\n')}\n}\n`;
    return root.kind === 'array' ? `${iface}\nexport type ${clean}List = ${clean}[];\n` : iface;
  }
  return `export type ${clean} = ${tsType(root)};\n`;
}

// ---------- Zod ----------
function zodExpr(n: Node): string {
  switch (n.kind) {
    case 'string': return n.format === 'date-time' ? 'z.string().datetime()' : n.format === 'date' ? 'z.string().date()' : 'z.string()';
    case 'integer': return 'z.number().int()';
    case 'number': return 'z.number()';
    case 'boolean': return 'z.boolean()';
    case 'null': return 'z.null()';
    case 'any': return 'z.unknown()';
    case 'array': return `z.array(${zodExpr(n.items)})`;
    case 'object': {
      const entries = [...n.props.entries()].map(([k, p]) => {
        const key = isIdent(k) ? k : JSON.stringify(k);
        return `  ${key}: ${zodExpr(p.type)}${p.optional ? '.optional()' : ''}`;
      });
      return `z.object({\n${entries.join(',\n')}\n})`;
    }
    case 'union': {
      if (n.options.length === 2 && n.options.some((o) => o.kind === 'null')) {
        const other = n.options.find((o) => o.kind !== 'null')!;
        return `${zodExpr(other)}.nullable()`;
      }
      return `z.union([${n.options.map(zodExpr).join(', ')}])`;
    }
  }
}

function renderZod(root: Node, name: string): string {
  const varName = name.charAt(0).toLowerCase() + toPascal(name).slice(1) + 'Schema';
  const typeName = toPascal(name);
  return `import { z } from 'zod';\n\nexport const ${varName} = ${zodExpr(root)};\n\nexport type ${typeName} = z.infer<typeof ${varName}>;\n`;
}

// ---------- JSON Schema ----------
function jsonSchema(n: Node): Record<string, unknown> {
  switch (n.kind) {
    case 'string': return n.format ? { type: 'string', format: n.format } : { type: 'string' };
    case 'integer': return { type: 'integer' };
    case 'number': return { type: 'number' };
    case 'boolean': return { type: 'boolean' };
    case 'null': return { type: 'null' };
    case 'any': return {};
    case 'array': return { type: 'array', items: jsonSchema(n.items) };
    case 'object': {
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const [k, p] of n.props) {
        properties[k] = jsonSchema(p.type);
        if (!p.optional) required.push(k);
      }
      const out: Record<string, unknown> = { type: 'object', properties };
      if (required.length) out.required = required;
      return out;
    }
    case 'union': return { anyOf: n.options.map(jsonSchema) };
  }
}

// ---------- Go ----------
function goType(n: Node, indent = 0): string {
  const pad = '\t'.repeat(indent);
  switch (n.kind) {
    case 'string': return 'string';
    case 'integer': return 'int64';
    case 'number': return 'float64';
    case 'boolean': return 'bool';
    case 'null':
    case 'any': return 'any';
    case 'array': return `[]${goType(n.items, indent)}`;
    case 'object': {
      if (n.props.size === 0) return 'map[string]any';
      const lines = ['struct {'];
      for (const [k, p] of n.props) {
        const field = toPascal(k);
        const t = goType(p.type, indent + 1);
        const nullable = containsNull(p.type);
        const ptr = nullable && t !== 'any' && !t.startsWith('[]') && !t.startsWith('map') ? '*' : '';
        const omitempty = p.optional || nullable ? ',omitempty' : '';
        lines.push(`${pad}\t${field} ${ptr}${t} \`json:"${k}${omitempty}"\``);
      }
      lines.push(`${pad}}`);
      return lines.join('\n');
    }
    case 'union': {
      const nonNull = n.options.filter((o) => o.kind !== 'null');
      if (nonNull.length === 1) {
        return goType(nonNull[0], indent);
      }
      return 'any';
    }
  }
}

function containsNull(n: Node): boolean {
  return n.kind === 'null' || (n.kind === 'union' && n.options.some(containsNull));
}

function unwrapArrayRoot(root: Node): Node {
  return root.kind === 'array' && root.items.kind === 'object' ? root.items : root;
}

function renderGo(rootInput: Node, name: string): string {
  const root = unwrapArrayRoot(rootInput);
  const clean = toPascal(name);
  return `// Code generated by devtools-id. DO NOT EDIT.\npackage models\n\ntype ${clean} ${goType(root)}\n`;
}

// ---------- Pydantic ----------
function pyType(n: Node): string {
  switch (n.kind) {
    case 'string': return 'str';
    case 'integer': return 'int';
    case 'number': return 'float';
    case 'boolean': return 'bool';
    case 'null': return 'None';
    case 'any': return 'Any';
    case 'array': return `list[${pyType(n.items)}]`;
    case 'object': return 'dict[str, Any]';
    case 'union': {
      const mapped = n.options.map(pyType);
      if (mapped.includes('None')) {
        const others = [...new Set(mapped.filter((t) => t !== 'None'))];
        if (others.length === 1) return `Optional[${others[0]}]`;
      }
      return `Union[${[...new Set(mapped)].join(', ')}]`;
    }
  }
}

function renderPydantic(rootInput: Node, name: string): string {
  const root = unwrapArrayRoot(rootInput);
  const classes: string[] = [];
  const className = `${toPascal(name)}Model`;

  function emitModel(node: Extract<Node, { kind: 'object' }>, clsName: string) {
    const childClassNames = new Map<string, string>();
    for (const [k, p] of node.props) {
      if (p.type.kind === 'object') {
        const childName = `${clsName}${toPascal(k)}`;
        childClassNames.set(k, childName);
        emitModel(p.type, childName);
      } else if (p.type.kind === 'array' && p.type.items.kind === 'object') {
        const itemName = `${clsName}${toPascal(k)}Item`;
        childClassNames.set(k, itemName);
        emitModel(p.type.items, itemName);
      }
    }
    const lines: string[] = [`class ${clsName}(BaseModel):`, '    model_config = ConfigDict(populate_by_name=True)'];
    if (node.props.size === 0) {
      lines.push('    pass');
    }
    for (const [k, p] of node.props) {
      const fieldName = toSnake(k);
      let t: string;
      if (childClassNames.has(k)) {
        t = p.type.kind === 'array' ? `list[${childClassNames.get(k)}]` : childClassNames.get(k)!;
      } else {
        t = pyType(p.type);
      }
      const isOpt = p.optional || containsNull(p.type);
      let finalType = t;
      if (t !== 'None' && isOpt && !t.startsWith('Optional')) finalType = `Optional[${t}]`;
      if (t === 'None') finalType = 'None';
      if (fieldName !== k || isOpt) {
        const aliasPart = fieldName !== k ? `alias=${JSON.stringify(k)}` : '';
        const defaultPart = isOpt ? 'default=None' : '...';
        lines.push(`    ${fieldName}: ${finalType} = Field(${[defaultPart, aliasPart].filter(Boolean).join(', ')})`);
      } else {
        lines.push(`    ${fieldName}: ${finalType}`);
      }
    }
    classes.push(lines.join('\n'));
  }

  if (root.kind === 'object') {
    emitModel(root, className);
  }

  const header = `from __future__ import annotations\n\nfrom typing import Any, Optional, Union\n\nfrom pydantic import BaseModel, ConfigDict, Field\n`;
  const body = classes.length
    ? classes.join('\n\n\n').replace(/\n\n\n/g, '\n\n') + '\n'
    : `# Root value is ${pyType(root)} — wrap it in a model if you need a class.\n`;
  const configNote = root.kind === 'object' ? `\n\n${className}.model_rebuild()\n` : '\n';
  return `${header}\n${body}${configNote}`.replace(/\n\n\n+/g, '\n\n');
}

// ---------- SQL ----------
function sqlType(n: Node, dialect: 'postgres' | 'mysql'): string {
  switch (n.kind) {
    case 'string': return n.format === 'date-time' ? 'TIMESTAMP' : n.format === 'date' ? 'DATE' : 'TEXT';
    case 'integer': return 'BIGINT';
    case 'number': return dialect === 'mysql' ? 'DOUBLE' : 'DOUBLE PRECISION';
    case 'boolean': return 'BOOLEAN';
    case 'array':
    case 'object': return dialect === 'mysql' ? 'JSON' : 'JSONB';
    case 'null':
    case 'any':
    case 'union': return 'TEXT';
  }
}

function renderSql(rootInput: Node, tableName: string, dialect: 'postgres' | 'mysql'): string {
  const root = unwrapArrayRoot(rootInput);
  const tbl = tableName.replace(/[^A-Za-z0-9_]/g, '_').replace(/^([0-9])/, '_$1') || 'items';
  if (root.kind !== 'object') {
    return `-- Root sample is not an object; wrap it in an object to generate columns.\nCREATE TABLE ${tbl} (\n  value ${sqlType(root, dialect)}\n);\n`;
  }
  const cols: string[] = [];
  for (const [k, p] of root.props) {
    const col = toSnake(k).replace(/[^a-z0-9_]/g, '_');
    const type = p.type.kind === 'union' ? (p.type.options.length === 2 && p.type.options.some((o) => o.kind === 'null') ? sqlType(p.type.options.find((o) => o.kind !== 'null')!, dialect) : 'TEXT') : sqlType(p.type, dialect);
    const pk = k === 'id' && type === 'BIGINT' ? ' PRIMARY KEY' : '';
    cols.push(`  ${col} ${type}${pk}`);
  }
  return `CREATE TABLE ${tbl} (\n${cols.join(',\n')}\n);\n`;
}

export function convertSchema(sample: unknown, opts: { rootName?: string; targets?: JsonTarget[]; tableName?: string; dialect?: 'postgres' | 'mysql' }) {
  const root = inferNode(sample);
  const rootName = opts.rootName || 'Root';
  const targets = opts.targets?.length ? opts.targets : ALL_TARGETS;
  const outputs: Record<string, unknown> = {};

  for (const t of targets) {
    switch (t) {
      case 'typescript': outputs.typescript = renderTs(root, rootName); break;
      case 'zod': outputs.zod = renderZod(root, rootName); break;
      case 'jsonschema': outputs.jsonschema = { $schema: 'https://json-schema.org/draft/2020-12/schema', title: toPascal(rootName), ...jsonSchema(root) }; break;
      case 'go': outputs.go = renderGo(root, rootName); break;
      case 'pydantic': outputs.pydantic = renderPydantic(root, rootName); break;
      case 'sql': outputs.sql = renderSql(root, opts.tableName || 'items', opts.dialect || 'postgres'); break;
    }
  }

  return { outputs };
}
