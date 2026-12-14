#!/usr/bin/env node
/* 회원 전용 교재 문항 파일을 암호화해 members/에 넣는다 (공개 저장소에는 암호문만).
 *   node tools/members/seal.js 원본.json [이름]   → members/이름.json.enc
 * 공개키(tools/members/public.pem)로 잠그고, 여는 비밀키는 GitHub 저장소 비밀값 MEMBER_PRIVATE_KEY에만 있다.
 * 올리기는 Actions(.github/workflows/members.yml)가 members/ 변경을 보고 자동으로 한다. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [src, name] = process.argv.slice(2);
if (!src) { console.log('사용법: node tools/members/seal.js 원본.json [이름]'); process.exit(1); }
const raw = fs.readFileSync(src);
JSON.parse(raw.toString('utf8').replace(/^﻿/, ''));   // JSON인지 먼저 확인
const pub = fs.readFileSync(path.join(__dirname, 'public.pem'));
const key = crypto.randomBytes(32), iv = crypto.randomBytes(12);
const c = crypto.createCipheriv('aes-256-gcm', key, iv);
const data = Buffer.concat([c.update(raw), c.final()]);
const out = { v: 1, key: crypto.publicEncrypt({ key: pub, oaepHash: 'sha256' }, key).toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
const base = (name || path.basename(src, '.json')).replace(/[^\w.-]/g, '_');
const dst = path.join(__dirname, '..', '..', 'members', `${base}.json.enc`);
fs.writeFileSync(dst, JSON.stringify(out) + '\n');
console.log(`잠금 완료: ${path.relative(process.cwd(), dst)} (${raw.length} bytes)`);
