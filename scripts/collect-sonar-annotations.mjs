import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const API_VERSION = '2022-11-28';
const CHECK_NAME = 'SonarCloud Code Analysis';

async function writeReport(report, outputPath) {
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
}

/**
 * Captures SonarCloud's GitHub check annotations so reliability findings can be fixed
 * from exact file/line/rule messages rather than inferred from the Quality Gate rating.
 * The token is used only in request headers and is never included in the report.
 */
export async function collectSonarAnnotations({ env = process.env, fetchImpl = fetch } = {}) {
  const outputPath = resolve(env.REPORT_PATH || 'artifacts/sonar-annotations.json');
  const repository = String(env.GITHUB_REPOSITORY || '');
  const commitSha = String(env.SONAR_COMMIT_SHA || env.GITHUB_SHA || '');
  const token = String(env.GH_TOKEN || env.GITHUB_TOKEN || '');

  const skipped = (message) => ({ status: 'skipped', repository, commitSha, message, checkRun: null, annotations: [] });
  if (!token || !/^[^/]+\/[^/]+$/.test(repository) || !/^[a-f0-9]{40}$/i.test(commitSha)) {
    const report = skipped('GitHub token, repository or commit SHA is unavailable.');
    await writeReport(report, outputPath);
    return report;
  }

  const headers = {
    accept: 'application/vnd.github+json',
    authorization: `Bearer ${token}`,
    'x-github-api-version': API_VERSION
  };
  const getJson = async (url) => {
    const response = await fetchImpl(url, { method: 'GET', headers });
    if (!response.ok) throw new Error(`GitHub API returned HTTP ${response.status}.`);
    return response.json();
  };

  try {
    const [owner, name] = repository.split('/');
    const checksUrl = `https://api.github.com/repos/${owner}/${name}/commits/${commitSha}/check-runs?per_page=100`;
    const checks = await getJson(checksUrl);
    const check = (checks.check_runs || []).find((item) => item.name === CHECK_NAME);
    if (!check) {
      const report = { status: 'not_found', repository, commitSha, checkRun: null, annotations: [] };
      await writeReport(report, outputPath);
      return report;
    }

    const annotations = [];
    // GitHub's check-runs response does not consistently include annotations_url;
    // construct the documented endpoint from the repository and check-run ID.
    const annotationsEndpoint = check.annotations_url
      || `https://api.github.com/repos/${owner}/${name}/check-runs/${check.id}/annotations`;
    const firstPageUrl = new URL(annotationsEndpoint);
    firstPageUrl.searchParams.set('per_page', '100');
    firstPageUrl.searchParams.set('page', '1');
    let nextUrl = firstPageUrl.toString();
    let pageCount = 0;
    while (nextUrl && pageCount < 20) {
      const page = await getJson(nextUrl);
      if (!Array.isArray(page)) throw new Error('GitHub annotations response was not an array.');
      annotations.push(...page.map((item) => ({
        path: item.path || null,
        start_line: item.start_line ?? null,
        end_line: item.end_line ?? null,
        start_column: item.start_column ?? null,
        end_column: item.end_column ?? null,
        annotation_level: item.annotation_level || null,
        title: item.title || null,
        message: item.message || null,
        raw_details: item.raw_details || null
      })));
      pageCount += 1;
      const link = responseLink(annotationsEndpoint, pageCount, page.length);
      nextUrl = link;
    }

    const report = {
      status: 'captured',
      repository,
      commitSha,
      checkRun: {
        id: check.id,
        name: check.name,
        conclusion: check.conclusion,
        detailsUrl: check.details_url || null,
        annotationsUrl: check.annotations_url || null
      },
      annotationCount: annotations.length,
      annotations
    };
    await writeReport(report, outputPath);
    return report;
  } catch (error) {
    const report = {
      status: 'unavailable',
      repository,
      commitSha,
      message: error instanceof Error ? error.message : 'Unknown GitHub API error.',
      checkRun: null,
      annotations: []
    };
    await writeReport(report, outputPath);
    return report;
  }
}

// GitHub's check-run annotations endpoint is capped at 100 items per response.
// The current Sonar gate uses six; continue only when a full page suggests more may exist.
function responseLink(baseUrl, pageCount, itemCount) {
  if (itemCount !== 100 || pageCount >= 20) return null;
  const url = new URL(baseUrl);
  url.searchParams.set('per_page', '100');
  url.searchParams.set('page', String(pageCount + 1));
  return url.toString();
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : null;
if (invokedPath && invokedPath === import.meta.url) {
  const report = await collectSonarAnnotations();
  console.log(`Sonar annotation capture: ${report.status}${report.annotationCount ? ` (${report.annotationCount})` : ''}`);
}
