const [name, action, count] = process.argv.slice(2);
const adapter = await import(`./adapters/${name}.mjs`);
const queue = await adapter.open();
if (action === 'enqueue') {
  await queue.clear();
  await queue.enqueue(Array.from({ length: Number(count) }, (_, i) => ({ id: i })));
} else {
  console.log(await queue.pending());
}
await queue.close();
