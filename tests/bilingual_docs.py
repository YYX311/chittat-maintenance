"""Check bilingual navigation and preserve executable examples."""
from pathlib import Path
import re
import subprocess

paths = subprocess.check_output(
    ['git', '-c', 'core.quotepath=false', 'ls-files', '*.md']
).decode().splitlines()
index = Path('README.md').read_text(encoding='utf8')
for path in paths:
    text = Path(path).read_text(encoding='utf8')
    zh, en = text.split('\n## English\n')
    if path.startswith('tests/historical/'):
        # Retired Playwright sources have one common listing linked by both translations.
        en, reference = en.split('\n## Reference\n')
        assert '](#reference)' in zh and '](#reference)' in en, path
        assert re.fullmatch(r'\s*```ts\n.+?```\s*', reference, re.S), path
        assert 'test(' in reference, path
    assert '## 中文\n' in zh and '[English](#english)' in zh, path
    assert re.search('[一-龥]', zh) and re.search('[a-zA-Z]{4}', en), path
    if path != 'README.md':
        for anchor in ['中文', 'english']:
            assert f']({path}#{anchor})' in index, path
    assert '▁' not in en and not re.search(r'XYZ\d+', en), path
    assert re.findall(r'```.*?```', zh, re.S) == re.findall(r'```.*?```', en, re.S), path
print(f'{len(paths)} bilingual documents verified')
