import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** Porta do servidor de teste (HTTP). */
export const PORTA = process.env.E2E_PORT ?? '3010';

/** Os cookies da sessão só valem em HTTPS: um repassador local com certificado descartável. */
export function abrirHttps(portaHttps: number): Promise<https.Server> {
  const pasta = mkdtempSync(path.join(tmpdir(), 'https-'));
  const [chave, cert] = ['chave.pem', 'cert.pem'].map((f) => path.join(pasta, f));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', chave, '-out', cert], { stdio: 'ignore' });
  const servidor = https.createServer({ key: readFileSync(chave), cert: readFileSync(cert) }, (req, res) => {
    const destino = http.request({ host: '127.0.0.1', port: PORTA, path: req.url, method: req.method, headers: { ...req.headers, 'x-forwarded-proto': 'https' } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    destino.on('error', () => res.destroy());
    req.pipe(destino);
  });
  // O Next em desenvolvimento só termina de montar a página com o WebSocket dele ligado.
  servidor.on('upgrade', (req, socket, inicio) => {
    const destino = net.connect(Number(PORTA), '127.0.0.1', () => {
      destino.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([k, v]) => `${k}: ${String(v)}`).join('\r\n')}\r\n\r\n`);
      destino.write(inicio);
      destino.pipe(socket).pipe(destino);
    });
    destino.on('error', () => socket.destroy());
    socket.on('error', () => destino.destroy());
  });
  rmSync(pasta, { recursive: true });
  return new Promise((ok) => servidor.listen(portaHttps, '127.0.0.1', () => ok(servidor)));
}
