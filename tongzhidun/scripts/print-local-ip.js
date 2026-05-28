#!/usr/bin/env node
// 打印本机局域网 IPv4，便于填写 parent-app / child-app 的 .env 中 DEV_API_HOST
const os = require('os');

const nets = os.networkInterfaces();
const ips = [];

for (const name of Object.keys(nets)) {
  for (const net of nets[name] || []) {
    if (net.family === 'IPv4' && !net.internal) {
      ips.push({ name, address: net.address });
    }
  }
}

console.log('\n童之盾 — 本地联调 IP（填入家长端/孩子端 .env 的 DEV_API_HOST）\n');

if (ips.length === 0) {
  console.log('  未检测到可用 IPv4，请手动执行 ipconfig / ifconfig 查看。\n');
  process.exit(0);
}

for (const { name, address } of ips) {
  console.log(`  ${address.padEnd(16)}  (${name})`);
}

const preferred =
  ips.find((i) => /wlan|wi-?fi|无线|ethernet/i.test(i.name) && i.address.startsWith('192.168.')) ||
  ips.find((i) => i.address.startsWith('192.168.')) ||
  ips.find((i) => !i.address.startsWith('169.254.') && !i.address.startsWith('172.')) ||
  ips[0];
console.log('\n建议写入 .env：');
console.log(`  DEV_API_HOST=${preferred.address}`);
console.log('\n示例 API：');
console.log(`  http://${preferred.address}:3000/api`);
console.log(`  ws://${preferred.address}:3000/ws\n`);
