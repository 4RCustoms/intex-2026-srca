// Writes docs/ERD.md: an entity relationship diagram read from the database.
// Why: the IS 402 ERD must show every table, column, type and relationship,
// and the schema keeps changing. Reading it from PostgreSQL keeps it exact.
//
// Run after `npm run migrate` on a local database:  node tools/export-erd.js
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const db = require('../db/knex');

// Mermaid allows only letters, digits and underscores in a type name.
function typeName(col) {
  if (col.data_type === 'character varying') return col.character_maximum_length ? `varchar_${col.character_maximum_length}` : 'varchar';
  if (col.data_type === 'USER-DEFINED') return col.udt_name;
  if (col.data_type === 'timestamp with time zone') return 'timestamptz';
  if (col.data_type === 'timestamp without time zone') return 'timestamp';
  if (col.data_type === 'ARRAY') return `${col.udt_name.replace(/^_/, '')}_array`;
  return col.data_type.replace(/\W+/g, '_');
}

async function main() {
  const columns = (await db.raw(`
    select table_name, column_name, data_type, udt_name, is_nullable, character_maximum_length
    from information_schema.columns
    where table_schema = 'public' and table_name not like 'knex%'
    order by table_name, ordinal_position`)).rows;
  const keys = (await db.raw(`
    select tc.constraint_name, tc.constraint_type, tc.table_name, kcu.column_name, ccu.table_name as ref_table
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
    left join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema and tc.constraint_type = 'FOREIGN KEY'
    where tc.table_schema = 'public' and tc.constraint_type in ('PRIMARY KEY', 'FOREIGN KEY', 'UNIQUE')`)).rows;

  // Why: a UNIQUE rule over two columns (one device per person, say) does not make
  // either column unique on its own, so only one-column rules count as UK.
  const width = (name) => new Set(keys.filter((k) => k.constraint_name === name).map((k) => k.column_name)).size;
  const has = (type, table, column) => keys.some((k) => k.constraint_type === type && k.table_name === table && k.column_name === column && (type !== 'UNIQUE' || width(k.constraint_name) === 1));
  const pkCount = (table) => keys.filter((k) => k.constraint_type === 'PRIMARY KEY' && k.table_name === table).length;
  const tables = [...new Set(columns.map((c) => c.table_name))];
  const foreignKeys = keys.filter((k) => k.constraint_type === 'FOREIGN KEY');

  const lines = ['erDiagram'];
  for (const table of tables) {
    lines.push(`  ${table} {`);
    for (const c of columns.filter((x) => x.table_name === table)) {
      const marks = [has('PRIMARY KEY', table, c.column_name) && 'PK', has('FOREIGN KEY', table, c.column_name) && 'FK', has('UNIQUE', table, c.column_name) && 'UK'].filter(Boolean).join(', ');
      lines.push(`    ${typeName(c)} ${c.column_name}${marks ? ` ${marks}` : ''}${c.is_nullable === 'YES' ? ' "optional"' : ''}`);
    }
    lines.push('  }');
  }
  // Parent ||--o{ child: one parent, many children. |o when the link is optional;
  // o| on the child side when the foreign key is unique (one-to-one).
  for (const fk of foreignKeys) {
    const col = columns.find((c) => c.table_name === fk.table_name && c.column_name === fk.column_name);
    const optional = col.is_nullable === 'YES';
    const oneToOne = has('UNIQUE', fk.table_name, fk.column_name) || (has('PRIMARY KEY', fk.table_name, fk.column_name) && pkCount(fk.table_name) === 1);
    lines.push(`  ${fk.ref_table} ${optional ? '|o' : '||'}--${oneToOne ? 'o|' : 'o{'} ${fk.table_name} : "${fk.column_name}"`);
  }

  const doc = [
    '# Database ERD',
    '',
    `Every table, column and relationship in the SR&C PostgreSQL database: ${tables.length} tables and ${foreignKeys.length} foreign keys. It was generated from the migrated schema by \`tools/export-erd.js\`, so it matches \`db/migrations\` exactly.`,
    '',
    'How to read it:',
    '- **PK** primary key, **FK** foreign key, **UK** unique. A column marked "optional" may be empty; every other column is required.',
    '- `||--o{` one row on the left has zero or more rows on the right. `|o` on the left means the link is optional (the foreign key may be empty). `o|` on the right means one-to-one.',
    '- The label on each line is the foreign key column.',
    '',
    'To update it after a migration: `npm run migrate`, then `node tools/export-erd.js`, and commit `docs/ERD.md`.',
    '',
    '```mermaid',
    ...lines,
    '```',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'ERD.md'), doc);
  console.log(`docs/ERD.md: ${tables.length} tables, ${foreignKeys.length} foreign keys.`);
}

main()
  .catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => db.destroy());
