"""Run from a checkout with npm ci installed: python3 audit/check_mutations.py.

Each probe runs against a disposable copy with no project Markdown files.
"""
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
# Source module, original text, replacement, Jest suite, test name fragment.
MUTATIONS = [
    ('request-analyzer', 'const needsTools =\n',
     'const needsTools = JSON.stringify(reqBody.messages).includes("tool") ||\n',
     'request-analyzer', 'keeps mentions'),
    ('discovery-manager', "supportsVision: capabilities.has('vision'),",
     "supportsVision: capabilities.has('vision') || architecture === 'vision',",
     'discovery-manager', 'reported capabilities even'),
    ('request-router', 'const { profile: caps } = modelInfo',
     'this._buildCandidate(nodeHost, node, modelName, modelInfo, analysis, profile, pressure)\n'
     '        const { profile: caps } = modelInfo',
     'request-router', 'filters ineligible hosts'),
    ('request-router', 'if (!seen.has(modelName)) {',
     'if (modelInfo.profile.supportsDecision) continue\n        if (!seen.has(modelName)) {',
     'route-history-lifecycle', 'lists pulled decision models'),
    ('metrics-store', '        (m.totalRequests || 0) === 0 &&\n', '',
     'discovery-manager', 'nonzero request count'),
]


def run_tests(work, suites, pattern):
    report = work / 'result.json'
    report.unlink(missing_ok=True)
    run = subprocess.run([
        'node', '--experimental-vm-modules', 'node_modules/jest/bin/jest.js',
        '--runInBand', '--json', '--outputFile', str(report), '--runTestsByPath',
        *[f'tests/{suite}.test.ts' for suite in suites], '-t', pattern,
    ], cwd=work, capture_output=True, text=True)
    if not report.exists():
        raise RuntimeError(run.stderr)
    data = json.loads(report.read_text())
    failures = [test['fullName'] for suite in data['testResults']
                for test in suite['assertionResults'] if test['status'] == 'failed']
    return run.returncode, data['numPassedTests'], failures


def check(work):
    for directory in ['src', 'tests']:
        shutil.copytree(ROOT / directory, work / directory)
    for name in ['package.json', 'tsconfig.json', 'eslint.config.js']:
        shutil.copyfile(ROOT / name, work / name)
    (work / 'node_modules').symlink_to(ROOT / 'node_modules', target_is_directory=True)

    suites = list(dict.fromkeys(m[3] for m in MUTATIONS))
    result = run_tests(work, suites, '|'.join(m[4] for m in MUTATIONS))
    if result != (0, len(MUTATIONS), []):
        raise RuntimeError(f'Unmodified controls failed: {result}')
    print(f'{len(MUTATIONS)} unmodified controls passed', flush=True)
    for module, original, replacement, suite, pattern in MUTATIONS:
        path = work / 'src' / (module + '.ts')
        source = path.read_text()
        if source.count(original) != 1:
            raise RuntimeError(f'Select a unique mutation site for {pattern}')
        path.write_text(source.replace(original, replacement))
        try:
            code, passed, failures = run_tests(work, [suite], pattern)
            if code != 1 or passed or len(failures) != 1 or pattern not in failures[0]:
                raise RuntimeError(f'Expected the named assertion to fail: {pattern}, {failures}')
            print(f'Detected: {failures[0]}', flush=True)
        finally:
            path.write_text(source)

    for snippet, expected in [
        ('export const tag: string = "test"', set()),
        ('export const tag: any = "test"', {'@typescript-eslint/no-explicit-any'}),
        ('import "./routes/inference.js"', {'no-restricted-imports'}),
    ]:
        lint = subprocess.run(['node', 'node_modules/eslint/bin/eslint.js', '--stdin',
                               '--stdin-filename', 'src/request-router.ts', '-f', 'json'],
                              cwd=work, input=snippet, capture_output=True, text=True)
        issues = json.loads(lint.stdout)[0]['messages']
        errors = {item['ruleId'] for item in issues if item['severity'] == 2}
        if errors != expected or lint.returncode != int(bool(expected)):
            raise RuntimeError(f'Unexpected lint result for {snippet}: {issues}')
    print('Lint control passed; production any and route import each failed their own rule.')


if __name__ == '__main__':
    with TemporaryDirectory(prefix='router-audit-') as directory:
        check(Path(directory))
