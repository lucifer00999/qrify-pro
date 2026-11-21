import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const activeRules = fs.existsSync(rulesPath)
  ? fs.readFileSync(rulesPath, 'utf8')
  : fs.readFileSync(draftPath, 'utf8');

test('Dirty Dozen #1-2: Profile creation locks role=user, plan=free, status=active and restricts update keys', () => {
  assert.match(activeRules, /incoming\(\)\.role\s*==\s*'user'/);
  assert.match(activeRules, /incoming\(\)\.plan\s*==\s*'free'/);
  assert.match(activeRules, /incoming\(\)\.status\s*==\s*'active'/);
  assert.match(activeRules, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\[/);
});

test('Dirty Dozen #3-4: PII strictly isolated to owner/admin and admin checks email_verified', () => {
  assert.match(activeRules, /match \/users\/\{userId\}[\s\S]*?allow get:\s*if\s*isValidId\(userId\)\s*&&\s*\(isOwner\(userId\)\s*\|\|\s*isAdmin\(\)\)/);
  assert.match(activeRules, /function isVerifiedUser\(\)\s*\{\s*return isSignedIn\(\)\s*&&\s*request\.auth\.token\.email_verified\s*==\s*true;/);
  assert.match(activeRules, /function isAdmin\(\)\s*\{\s*return isVerifiedUser\(\)/);
});

test('Dirty Dozen #5-9: QR codes block public list, protect inactive/deleted docs, keep publicId immutable, and lock terminal deleted state', () => {
  assert.match(activeRules, /match \/qr_codes\/\{publicId\}[\s\S]*?allow list:\s*if\s*isSignedIn\(\)\s*&&\s*\(\s*existing\(\)\.userId\s*==\s*request\.auth\.uid\s*\|\|\s*isAdmin\(\)/);
  assert.match(activeRules, /existing\(\)\.status\s*==\s*'active'/);
  assert.match(activeRules, /incoming\(\)\.publicId\s*==\s*existing\(\)\.publicId/);
  assert.match(activeRules, /existing\(\)\.status\s*!=\s*'deleted'/);
});

test('Dirty Dozen #10-12: Versions enforce parent ownership, scan events validate active QR & request.time, default deny catch-all exists', () => {
  assert.match(activeRules, /match \/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;/);
  assert.match(activeRules, /getAfter\(\/databases\/\$\(database\)\/documents\/qr_codes\/\$\(publicId\)\)\.data\.userId\s*==\s*request\.auth\.uid/);
  assert.match(activeRules, /data\.scannedAt\s*is\s*timestamp\s*&&\s*data\.scannedAt\s*==\s*request\.time/);
  assert.match(activeRules, /get\(\/databases\/\$\(database\)\/documents\/qr_codes\/\$\(incoming\(\)\.qrId\)\)\.data\.status\s*==\s*'active'/);
});


test('51 MiB upload cap is enforced for current files and version history', () => {
  assert.match(activeRules, /data\.currentFileSize is int && data\.currentFileSize >= 0 && data\.currentFileSize <= 53477376/);
  assert.match(activeRules, /data\.fileSize is int && data\.fileSize >= 0 && data\.fileSize <= 53477376/);
});
