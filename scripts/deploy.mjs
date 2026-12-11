// 一键部署：源码 → 私有仓库，构建产物 → GitHub Pages
//
//   GH_TOKEN=ghp_xxx node scripts/deploy.mjs
//   GH_TOKEN=xxx node scripts/deploy.mjs --repo=LcL-PaperSpace --dry
//
// 逻辑：
//   1. GET /user 拿登录名与 plan
//   2. 私有仓库放源码（默认 LcL-PaperSpace）
//   3. Pages 目标：
//        Pro/Team/Enterprise → 同一个私有仓库的 gh-pages 分支
//        Free                → 另建公开仓库 <repo>-site（只放加密产物，源码不公开）
//   4. 用 <login>.github.io 作为 --site 重新构建（密钥绑定域名）
//   5. 推送 + 开启 Pages
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (k, d) => {
  const a = argv.find(x => x.startsWith('--' + k + '='));
  return a ? a.slice(k.length + 3) : d;
};
const DRY = argv.includes('--dry');
const REPO = arg('repo', 'LcL-PaperSpace');
const SITE_REPO = arg('site-repo', REPO + '-site');
const DESC = arg('desc', 'Paper Space — 逆向镜像 / 中文支持 / 保护构建');

const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!TOKEN && !DRY) {
  console.error('缺少 GH_TOKEN。示例：\n  GH_TOKEN=ghp_xxx node scripts/deploy.mjs');
  process.exit(1);
}

const API = 'https://api.github.com';

async function api(method, url, body) {
  const res = await fetch(API + url, {
    method,
    headers: {
      authorization: 'Bearer ' + TOKEN,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'lcl-paper-space-deploy',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  return { ok: res.ok, status: res.status, json, text };
}

function git(args, cwd = ROOT) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function gitQuiet(args, cwd = ROOT) {
  try {
    return { ok: true, out: git(args, cwd) };
  } catch (e) {
    return { ok: false, out: (e.stderr || '') + (e.stdout || '') };
  }
}

function authUrl(full) {
  return `https://x-access-token:${TOKEN}@github.com/${full}.git`;
}

// ---------------------------------------------------------------- 1. 账号
let login = 'unknown';
let plan = 'free';
if (!DRY) {
  const me = await api('GET', '/user');
  if (!me.ok) {
    console.error('认证失败：', me.status, me.text.slice(0, 200));
    process.exit(1);
  }
  login = me.json.login;
  plan = (me.json.plan && me.json.plan.name) || 'free';
}

const pagesOnPrivate = ['pro', 'team', 'enterprise', 'business', 'business_plus'].includes(plan);
const host = `${login}.github.io`;

console.log(`账号        ${login}  (plan: ${plan})`);
console.log(`源码仓库    ${login}/${REPO}  [private]`);
console.log(
  `Pages       ${pagesOnPrivate ? `同仓库 gh-pages 分支` : `公开仓库 ${login}/${SITE_REPO}`}`
);
console.log(`线上域名    https://${host}/${pagesOnPrivate ? REPO + '/' : SITE_REPO + '/'}`);

if (DRY) {
  console.log('\n--dry：只打印计划，未做任何改动');
  process.exit(0);
}

// ---------------------------------------------------------------- 2. 建仓库
async function ensureRepo(name, isPrivate) {
  const got = await api('GET', `/repos/${login}/${name}`);
  if (got.ok) {
    console.log(`✓ 仓库已存在 ${login}/${name}`);
    return got.json;
  }
  const made = await api('POST', '/user/repos', {
    name,
    private: isPrivate,
    description: DESC,
    has_issues: false,
    has_wiki: false,
    has_projects: false,
    auto_init: false,
  });
  if (!made.ok) {
    console.error(`创建 ${name} 失败：`, made.status, made.text.slice(0, 300));
    process.exit(1);
  }
  console.log(`✓ 创建仓库 ${login}/${name} (${isPrivate ? 'private' : 'public'})`);
  return made.json;
}

// ---------------------------------------------------------------- 3. 构建（域名绑进密钥）
console.log('\n[1/4] 构建加密包（--site=' + host + '）');
execFileSync(
  process.execPath,
  [path.join(ROOT, 'protect', 'build.mjs'), 'standard', `--site=${host}`, `--allow=${host},localhost,127.0.0.1`],
  { cwd: ROOT, stdio: 'inherit' }
);
const DIST = path.join(ROOT, 'protect', 'dist');
if (!fs.existsSync(path.join(DIST, 'payload.bin'))) {
  console.error('构建产物缺失 payload.bin');
  process.exit(1);
}

// ---------------------------------------------------------------- 4. 推送源码
console.log('\n[2/4] 推送源码 → ' + REPO);
await ensureRepo(REPO, true);

if (!fs.existsSync(path.join(ROOT, '.git'))) {
  git(['init', '-b', 'main']);
  console.log('  · git init');
}
git(['add', '-A']);
const dirty = gitQuiet(['diff', '--cached', '--quiet']);
if (!dirty.ok) {
  git(['commit', '-m', `deploy: ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`]);
  console.log('  · commit');
} else {
  console.log('  · 无改动可提交');
}
const srcPush = gitQuiet(['push', authUrl(`${login}/${REPO}`), 'HEAD:refs/heads/main']);
if (!srcPush.ok) {
  console.log('  ! 推送失败（远端可能已有提交）：', srcPush.out.split('\n').slice(-3).join(' '));
  console.log('    先 git pull 合并，或手动处理后再跑一次');
} else {
  console.log('  ✓ main 已推送');
}
gitQuiet(['remote', 'remove', 'origin']);
gitQuiet(['remote', 'add', 'origin', `https://github.com/${login}/${REPO}.git`]);

// ---------------------------------------------------------------- 5. 推送产物
console.log('\n[3/4] 推送构建产物 → Pages');
const siteRepo = pagesOnPrivate ? REPO : SITE_REPO;
const branch = pagesOnPrivate ? 'gh-pages' : 'main';
if (!pagesOnPrivate) await ensureRepo(SITE_REPO, false);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-pages-'));
for (const f of fs.readdirSync(DIST)) fs.cpSync(path.join(DIST, f), path.join(tmp, f), { recursive: true });
fs.writeFileSync(path.join(tmp, '.nojekyll'), '');

git(['init', '-b', 'main'], tmp);
git(['add', '-A'], tmp);
git(
  ['-c', 'user.name=' + (gitQuiet(['config', 'user.name']).out || 'deploy'), '-c', 'user.email=' + (gitQuiet(['config', 'user.email']).out || 'deploy@local'), 'commit', '-m', 'build: ' + new Date().toISOString()],
  tmp
);
const sitePush = gitQuiet(['push', '--force', authUrl(`${login}/${siteRepo}`), `HEAD:refs/heads/${branch}`], tmp);
if (!sitePush.ok) {
  console.error('  推送产物失败：', sitePush.out.slice(0, 400));
  process.exit(1);
}
console.log(`  ✓ ${siteRepo}:${branch}`);

// ---------------------------------------------------------------- 6. 开 Pages
console.log('\n[4/4] 开启 Pages');
const pages = await api('GET', `/repos/${login}/${siteRepo}/pages`);
if (pages.ok) {
  const upd = await api('PUT', `/repos/${login}/${siteRepo}/pages`, {
    source: { branch, path: '/' },
  });
  console.log(upd.ok ? '  ✓ 已更新 Pages 源并触发重建' : '  ! 更新失败：' + upd.text.slice(0, 200));
} else {
  const made = await api('POST', `/repos/${login}/${siteRepo}/pages`, {
    source: { branch, path: '/' },
  });
  console.log(made.ok ? '  ✓ Pages 已开启' : '  ! 开启失败：' + made.text.slice(0, 300));
}

const url = `https://${host}/${pagesOnPrivate ? REPO : SITE_REPO}/`;
console.log(`
────────────────────────────────────────
线上地址   ${url}
源码仓库   https://github.com/${login}/${REPO}  (private)
Pages 仓库 https://github.com/${login}/${siteRepo}:${branch}
首次构建约 1 分钟，之后每次推送自动更新
────────────────────────────────────────`);
