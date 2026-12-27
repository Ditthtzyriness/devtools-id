// Run: BASE_URL=http://localhost:3000 node examples/node.mjs
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

const res = await fetch(`${BASE_URL}/v1/schema/convert`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    sample: { id: 1, items: [{ sku: 'A1', price: 15000 }] },
    rootName: 'Order',
    targets: ['typescript', 'zod', 'sql'],
  }),
});

const data = await res.json();
console.log(data.outputs.typescript);
console.log(data.outputs.zod);
console.log(data.outputs.sql);
