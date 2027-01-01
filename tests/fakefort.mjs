#!/opt/node22/bin/node
// Заглушка ForTunnels: тот же вывод, настоящий проброс TCP.
import net from 'node:net'; import fs from 'node:fs';
const [cmd, a] = process.argv.slice(2); if (cmd === 'config') process.exit(a === 'check' && process.env.NOAUTH ? 1 : 0);
const s = net.createServer(c => { const u = net.connect(+a, '127.0.0.1'); c.pipe(u).pipe(c); c.on('error', () => u.destroy()); u.on('error', () => c.destroy()); }).listen(0, '127.0.0.1', () => { console.log(`Creating tunnel for tcp://localhost:${a}\n✅ Tunnel created successfully!\n🔗 Public URL: tcp://127.0.0.1:${s.address().port}\n🆔 Tunnel ID: x`); });
if (process.env.LIFE) setTimeout(() => process.exit(0), +process.env.LIFE);
