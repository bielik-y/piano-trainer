// Сертификат HTTPS для разработки в локальной сети (docs/RUNNING.md, «HTTPS»).
//
// Зачем: в iOS 27 страница по http:// с адреса в локальной сети работает без JIT — это намеренная защита WebKit
// («Enhanced Security», https://bugs.webkit.org/show_bug.cgi?id=324968), и Verovio на iPhone считает в 10–40 раз
// медленнее. По https:// скорость полная.
//
// Как: свой удостоверяющий центр (.certs/ca.crt, создаётся один раз, ставится на телефон по желанию — тогда
// без предупреждения) и сертификат сервера (.certs/local.crt) на все IPv4-адреса компьютера, localhost и имя
// компьютера. Сменился адрес в сети — сертификат сервера выпускается заново тем же центром, на телефоне ничего
// переставлять не надо. Нужен openssl: он есть в Git для Windows и в macOS / Linux. .certs/ не в git.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';

const DIR = resolve(import.meta.dirname, '..', '.certs');
export const CA_CERT = join(DIR, 'ca.crt');
const CA_KEY = join(DIR, 'ca.key');
const CERT = join(DIR, 'local.crt');
const KEY = join(DIR, 'local.key');
/** Для каких имён выпущен сертификат сервера: поменялись — выпускаем заново. */
const NAMES = join(DIR, 'names.json');

/** openssl из PATH или из Git для Windows (в PowerShell его обычно нет в PATH). */
function findOpenssl() {
  const candidates = ['openssl'];
  if (process.platform === 'win32') {
    for (const root of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')]) {
      if (!root) continue;
      candidates.push(join(root, 'Git', 'usr', 'bin', 'openssl.exe'), join(root, 'Git', 'mingw64', 'bin', 'openssl.exe'));
    }
  }
  return candidates.find((bin) => spawnSync(bin, ['version'], { stdio: 'ignore' }).status === 0) ?? null;
}

/** Адреса, по которым к компьютеру ходят из сети, и localhost. */
function currentNames() {
  const ips = ['127.0.0.1'];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) ips.push(a.address);
  }
  const dns = [...new Set(['localhost', hostname().toLowerCase(), `${hostname().toLowerCase()}.local`])];
  return { ips: [...new Set(ips)].sort(), dns };
}

function run(openssl, args) {
  // MSYS (openssl из Git) иначе превращает "/CN=…" в путь Windows.
  const result = spawnSync(openssl, args, { cwd: DIR, encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1', MSYS2_ARG_CONV_EXCL: '*' } });
  if (result.status !== 0) throw new Error(`openssl ${args[0]}: ${result.stderr || result.error?.message || 'ошибка'}`);
}

/**
 * Сертификат сервера для HTTPS: { cert, key } или null, если openssl не найден (тогда сервер работает по http,
 * а на iPhone ноты будут медленными). Выпускает недостающее само.
 */
export function ensureLocalCert({ log = console.log } = {}) {
  const names = currentNames();
  const saved = existsSync(NAMES) ? readFileSync(NAMES, 'utf8') : '';
  const fresh = existsSync(CA_CERT) && existsSync(CERT) && existsSync(KEY) && saved === JSON.stringify(names);
  if (!fresh) {
    const openssl = findOpenssl();
    if (!openssl) {
      log('HTTPS: openssl не найден (поставьте Git для Windows) — сервер работает по http, на iPhone ноты будут медленными.');
      return null;
    }
    mkdirSync(DIR, { recursive: true });
    if (!existsSync(CA_CERT) || !existsSync(CA_KEY)) {
      log('HTTPS: создаю свой удостоверяющий центр (.certs/ca.crt)…');
      // Своя конфигурация: с конфигурацией openssl по умолчанию basicConstraints попадает в сертификат дважды,
      // и такой центр не принимают.
      writeFileSync(
        join(DIR, 'ca.cnf'),
        '[req]\ndistinguished_name=dn\nprompt=no\nx509_extensions=v3_ca\n[dn]\nCN=Piano Trainer local CA\n' +
          '[v3_ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n',
      );
      run(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '3650', '-sha256', '-config', 'ca.cnf', '-keyout', 'ca.key', '-out', 'ca.crt']);
    }
    log(`HTTPS: выпускаю сертификат для ${[...names.ips, ...names.dns].join(', ')}…`);
    const san = [...names.ips.map((ip) => `IP:${ip}`), ...names.dns.map((d) => `DNS:${d}`)].join(',');
    writeFileSync(
      join(DIR, 'local.ext'),
      `subjectAltName=${san}\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nauthorityKeyIdentifier=keyid\n`,
    );
    run(openssl, ['req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'local.key', '-out', 'local.csr', '-subj', '/CN=Piano Trainer local']);
    // iOS принимает сертификаты сервера сроком не больше 825 дней.
    run(openssl, ['x509', '-req', '-in', 'local.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '825', '-sha256', '-out', 'local.crt', '-extfile', 'local.ext']);
    rmSync(join(DIR, 'local.csr'), { force: true });
    writeFileSync(NAMES, JSON.stringify(names));
  }
  return { cert: readFileSync(CERT), key: readFileSync(KEY) };
}
