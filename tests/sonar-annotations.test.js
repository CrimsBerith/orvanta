import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectSonarAnnotations } from '../scripts/collect-sonar-annotations.mjs';

const repository = 'CrimsBerith/orvanta';
const commitSha = 'a'.repeat(40);

test('Sonar annotation capture writes exact file and line diagnostics without saving the token', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'orvanta-sonar-'));
  const reportPath = join(directory, 'sonar-annotations.json');
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url, authorization: init.headers.authorization });
    if (url.includes('/check-runs?')) {
      return {
        ok: true,
        json: async () => ({
          check_runs: [{
            id: 123,
            name: 'SonarCloud Code Analysis',
            conclusion: 'failure',
            details_url: 'https://sonarcloud.io/dashboard?id=CrimsBerith_orvanta&pullRequest=90',
            // annotations_url is not part of every GitHub check-runs response
          }]
        })
      };
    }
    return {
      ok: true,
      json: async () => [{
        path: 'src/moon-game.js',
        start_line: 77,
        end_line: 77,
        annotation_level: 'failure',
        title: 'Reliability issue',
        message: 'Use a safer guard.'
      }]
    };
  };

  try {
    const report = await collectSonarAnnotations({
      env: { GITHUB_REPOSITORY: repository, SONAR_COMMIT_SHA: commitSha, GH_TOKEN: 'secret-token', REPORT_PATH: reportPath },
      fetchImpl
    });
    assert.equal(report.status, 'captured');
    assert.equal(report.annotationCount, 1);
    assert.equal(report.annotations[0].path, 'src/moon-game.js');
    assert.equal(report.annotations[0].start_line, 77);
    assert.ok(requests.some((request) => request.url.startsWith('https://api.github.com/repos/CrimsBerith/orvanta/check-runs/123/annotations?')));
    assert.ok(requests.every((request) => request.authorization === 'Bearer secret-token'));
    const saved = await readFile(reportPath, 'utf8');
    assert.doesNotMatch(saved, /secret-token/);
    assert.match(saved, /Use a safer guard/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('Sonar annotation capture skips safely when the token is unavailable', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'orvanta-sonar-'));
  const reportPath = join(directory, 'sonar-annotations.json');
  let called = false;
  try {
    const report = await collectSonarAnnotations({
      env: { GITHUB_REPOSITORY: repository, SONAR_COMMIT_SHA: commitSha, REPORT_PATH: reportPath },
      fetchImpl: async () => { called = true; throw new Error('must not be called'); }
    });
    assert.equal(report.status, 'skipped');
    assert.equal(called, false);
    assert.equal(JSON.parse(await readFile(reportPath, 'utf8')).status, 'skipped');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('Sonar annotation capture records API permission failures without failing the caller', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'orvanta-sonar-'));
  const reportPath = join(directory, 'sonar-annotations.json');
  try {
    const report = await collectSonarAnnotations({
      env: { GITHUB_REPOSITORY: repository, SONAR_COMMIT_SHA: commitSha, GH_TOKEN: 'token', REPORT_PATH: reportPath },
      fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({}) })
    });
    assert.equal(report.status, 'unavailable');
    assert.match(report.message, /HTTP 403/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
