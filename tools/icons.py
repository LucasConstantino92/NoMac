# Monta ui/icons/*.json a partir dos pacotes abertos (npm pack, extraídos em PASTA).
# uso: python -I tools/icons.py PASTA ui/icons
import json, glob, re, shutil, sys
src, out = sys.argv[1], sys.argv[2]
load = lambda p: json.load(open(p, encoding='utf-8'))
M = glob.glob(src + '/material-icon-theme-*/package')[0]
man = load(M + '/dist/material-icons.json')
def save(name, data):
    json.dump(data, open(f'{out}/{name}.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'), sort_keys=True)
    print(name, len(data['svg']), 'desenhos')
low = lambda d: {k.lower(): v for k, v in d.items() if '/' not in k}
files, exts, dirs = low(man['fileNames']), low(man['fileExtensions']), low(man['folderNames'])
exts.setdefault('html', 'html'); dirs.update({'.xcassets': 'folder-images', '.xcodeproj': 'folder-ios', '.xcworkspace': 'folder-ios', '.icon': 'folder-images'})
light = {'files': low(man['light']['fileNames']), 'exts': low(man['light']['fileExtensions']), 'dirs': low(man['light']['folderNames'])}

used = {'file', 'folder', 'folder-open', *files.values(), *exts.values(), *(x + s for x in dirs.values() for s in ('', '-open')), *light['files'].values(), *light['exts'].values(), *(x + s for x in light['dirs'].values() for s in ('', '-open'))}
svg = {}
for n in sorted(used):
    d = man['iconDefinitions'].get(n) or man['iconDefinitions'].get(n.replace('_light-open', '-open_light'))
    if d: svg[n] = re.sub(r'>\s+<', '><', open(f"{M}/icons/{d['iconPath'].split('/')[-1]}", encoding='utf-8').read().strip())
save('material', {'files': files, 'exts': exts, 'dirs': dirs, 'light': light, 'file': 'file', 'dir': 'folder', 'open': '-open', 'svg': svg})
shutil.copy(M + '/LICENSE', out + '/LICENSE-material.txt')

# Os outros conjuntos usam a mesma lista de nomes; aqui só se traduz o nome de cada desenho.
def other(name, folder, fpre, dpre, openly, words, file, dir_):
    base = glob.glob(f'{src}/{folder}-*/package')[0]; j = load(base + '/icons.json'); have = j['icons']; w, h = j.get('width', 16), j.get('height', 16)
    def find(x, pre):
        core = x[7:] if x.startswith('folder-') else x
        for c in [*words.get(x, []), core, core.replace('_', '-'), core + 's', core.rstrip('s')]:
            if pre + c in have: return pre + c
    pick = lambda d, pre: {k: r for k, v in d.items() if (r := find(v, pre))}
    f, e, d = pick(files, fpre), pick(exts, fpre), pick(dirs, dpre)
    keep = {file, dir_, dir_ + openly, *f.values(), *e.values(), *(x + s for x in d.values() for s in ('', openly))}
    svg = {n: f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {have[n].get("width", w)} {have[n].get("height", h)}">{have[n]["body"]}</svg>' for n in keep if n in have}
    save(name, {'files': f, 'exts': e, 'dirs': d, 'file': file, 'dir': dir_, 'open': openly, 'svg': svg})
    print('  faltam:', [k for k in ('swift', 'dart', 'ts', 'tsx', 'jsx', 'js', 'json', 'png', 'svg', 'md', 'yaml', 'xml', 'css', 'html', 'ttf', 'mp3', 'sh', 'm', 'h', 'lock') if k not in e], [k for k in ('src', 'lib', 'assets', 'images', 'ios', 'android', 'components', 'app', 'scripts', 'test', 'docs', 'hooks', '.claude', '.vscode', '.github') if k not in d])
common = {'react_ts': ['typescript-react', 'reactts'], 'react': ['javascript-react', 'reactjs'], 'typescript': ['typescript'], 'javascript': ['javascript', 'js'], 'folder-resource': ['assets', 'asset'], 'folder-images': ['images', 'image'], 'folder-src': ['src'], 'folder-test': ['tests', 'test'], 'folder-scripts': ['scripts', 'script'],
          'folder-components': ['components', 'component'], 'folder-docs': ['docs'], 'folder-lib': ['lib', 'library'], 'folder-hook': ['hooks', 'hook'], 'folder-vscode': ['vscode'], 'folder-dist': ['dist'], 'console': ['bash', 'shell', 'shellscript'], 'objective-c': ['objective-c', 'objectivec'], 'nodejs': ['package-json', 'npm', 'node'], 'yaml': ['yaml'], 'lock': ['lock', 'key'],
          'markdown': ['markdown'], 'font': ['font'], 'h': ['c-header', 'cheader'], 'c': ['c'], 'svg': ['svg'], 'css': ['css'], 'tsconfig': ['typescript-config', 'tsconfig'], 'image': ['image'], 'document': ['text'], 'readme': ['readme', 'markdown'], 'folder-app': ['app'], 'folder-font': ['fonts', 'font'], 'folder-ios': ['ios'], 'settings': ['config', 'properties'], 'eslint': ['eslint']}
other('catppuccin', 'iconify-json-catppuccin', '', 'folder-', '-open', common, 'file', 'folder')
other('vscode', 'iconify-json-vscode-icons', 'file-type-', 'folder-type-', '-opened', common, 'default-file', 'default-folder')
