const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');

let ExcelJS;
try {
    ExcelJS = require('exceljs');
} catch {
    ExcelJS = require(path.join(__dirname, '..', 'selenium-tests', 'node_modules', 'exceljs'));
}

(async () => {
    const secret = process.env.JWT_SECRET;
    if (!secret || secret.length < 16) {
        throw new Error('JWT_SECRET must be set (>= 16 chars) for load test.');
    }

    const token = jwt.sign({ id: 'ci-load-user', email: 'load@aegis.ai' }, secret, { expiresIn: '1h' });
    const VUS = Number(process.env.LOAD_VUS || 100);
    const DURATION_MS = Number(process.env.LOAD_DURATION_MS || 60000);
    const TARGET = process.env.LOAD_TARGET || 'http://127.0.0.1:3000/api/auth/me';

    const latencies = [];
    const statuses = {};
    let errors = 0;

    const endAt = Date.now() + DURATION_MS;
    const worker = async () => {
        while (Date.now() < endAt) {
            const t0 = performance.now();
            try {
                const res = await fetch(TARGET, { headers: { Cookie: `auth_token=${token}` } });
                await res.arrayBuffer();
                latencies.push(performance.now() - t0);
                statuses[res.status] = (statuses[res.status] || 0) + 1;
            } catch {
                errors++;
            }
        }
    };

    const tStart = performance.now();
    await Promise.all(Array.from({ length: VUS }, worker));
    const elapsedSec = (performance.now() - tStart) / 1000;

    latencies.sort((a, b) => a - b);
    const total = latencies.length + errors;
    const avg = latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0;
    const min = latencies.length ? latencies[0] : 0;
    const max = latencies.length ? latencies[latencies.length - 1] : 0;
    const p95 = latencies.length ? latencies[Math.floor(latencies.length * 0.95)] : 0;

    fs.mkdirSync('load-test-results', { recursive: true });
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Load Test Summary');
    ws.columns = [{ header: 'Metric', width: 28 }, { header: 'Value', width: 28 }];
    [
        ['Virtual Users', VUS],
        ['Duration (s)', Number(elapsedSec.toFixed(2))],
        ['Total Requests', total],
        ['RPS (req/sec)', Number((total / elapsedSec).toFixed(2))],
        ['Min Latency (ms)', Number(min.toFixed(1))],
        ['Avg Latency (ms)', Number(avg.toFixed(1))],
        ['p95 Latency (ms)', Number(p95.toFixed(1))],
        ['Max Latency (ms)', Number(max.toFixed(1))],
        ['HTTP Statuses', JSON.stringify(statuses)],
        ['Network Errors', errors],
    ].forEach((r) => ws.addRow(r));

    const outPath = path.join('load-test-results', 'load-test-report.xlsx');
    await wb.xlsx.writeFile(outPath);
    console.log(`Load test complete -> ${outPath} | Total=${total}, RPS=${(total / elapsedSec).toFixed(2)}, Avg=${avg.toFixed(1)}ms, Statuses=${JSON.stringify(statuses)}`);

    if (errors > 0 || (statuses['200'] || 0) === 0) {
        process.exit(1);
    }
})();
