"""Completa o motor para bibliotecas Swift: funções que faltam, cabeçalhos com o nome que a Apple usa e uma cópia
adaptada do código quando ele esbarra em uma diferença do motor. O código original nunca muda.
Usado por compile_app.py."""
import hashlib
import json
import os
import re
import subprocess
import sys
import threading
from pathlib import Path

AQUI = Path(__file__).resolve().parent
CASA = Path.home() / '.local/share/nomac/mais'
SDKS = []
PRONTAS = []
MODULOS = ['NoMacExtras', 'NoMacExtrasCombine', 'NoMacExtrasUIKit', 'NoMacExtrasSwiftUI', 'NoMacExtrasLocal', 'NoMacExtrasVideo']
# (cabeçalho, texto do motor, texto da Apple): o que mudou de lugar no motor fica como está.
CABECALHOS = [
    ('Foundation.framework/Headers/NSValue.h', '@property (readonly) int intValue;', '@property (readonly) int intValue NS_SWIFT_NAME(_nomacInt32);'),
    ('Foundation.framework/Headers/NSValue.h', '@property (readonly) NSInteger integerValue;', '@property (readonly) NSInteger integerValue NS_SWIFT_NAME(intValue);'),
    ('Foundation.framework/Headers/NSObject.h', '- (BOOL)beginContentAccess;', '- (BOOL)beginContentAccess NS_SWIFT_NAME(beginContentAccess());'),
    ('Foundation.framework/Headers/NSObject.h', '- (void)endContentAccess;', '- (void)endContentAccess NS_SWIFT_NAME(endContentAccess());'),
    ('UIKit.framework/Headers/UIWindow.h', 'BOOL canBecomeKeyWindow;', 'BOOL canBecomeKeyWindow NS_SWIFT_NAME(canBecomeKey);'),
    ('SystemConfiguration.framework/Headers/SystemConfiguration.h',
     'const void *(*retain)(const void *info); void (*release)(const void *info); CFStringRef (*copyDescription)(const void *info);',
     'const void * _Nonnull (* _Nullable retain)(const void * _Nonnull info); void (* _Nullable release)(const void * _Nonnull info); CFStringRef _Nonnull (* _Nullable copyDescription)(const void * _Nonnull info);'),
]


# Métodos opcionais que a Apple tem nestes protocolos e o motor não. Só para o Objective-C (o Swift vê a versão de cima).
CABECALHOS_C = [
    ('Foundation.framework/Headers/NSURLSession.h', '@protocol NSURLSessionTaskDelegate <NSURLSessionDelegate>', '@class NSURLSessionTaskMetrics;\n@protocol NSURLSessionTaskDelegate <NSURLSessionDelegate>'),
    ('UIKit.framework/Headers/UIApplication.h', '- (BOOL)application:(UIApplication *)app openURL:(NSURL *)url options:',
     '- (BOOL)application:(UIApplication *)app openURL:(NSURL *)url sourceApplication:(nullable NSString *)de annotation:(id)nota;\n- (BOOL)application:(UIApplication *)app handleOpenURL:(NSURL *)url;\n- (BOOL)application:(UIApplication *)app openURL:(NSURL *)url options:'),
    ('Foundation.framework/Headers/NSURLSession.h', '- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:',
     '- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didFinishCollectingMetrics:(NSURLSessionTaskMetrics *)metrics;\n- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:'),
    ('Foundation.framework/Headers/NSURLSession.h', '- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)dataTask didReceiveData:',
     '- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)dataTask didBecomeDownloadTask:(NSURLSessionDownloadTask *)downloadTask;\n- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)dataTask didReceiveData:'),
]


def _trocas(sdk, pasta, lista, arquivo):
    nomes, roots = {}, []
    for rel, de, para in lista:
        alvo = sdk / 'System/Library/Frameworks' / rel
        copia = pasta / (arquivo.split('.')[0] + '_' + rel.replace('/', '_'))
        texto = nomes.get(rel) or (alvo.read_text() if alvo.exists() else '')
        nomes[rel] = texto.replace(de, para)
        if texto:
            copia.write_text(nomes[rel])
            if not any(r['name'] == str(alvo.resolve()) for r in roots):
                roots.append({'name': str(alvo.resolve()), 'type': 'file', 'external-contents': str(copia)})
    (pasta / arquivo).write_text(json.dumps({'version': 0, 'case-sensitive': 'true', 'use-external-names': False, 'roots': roots}))


def preparar(exe):
    pasta = _preparar(exe)
    PRONTAS[:] = [pasta] if pasta else []
    return pasta


def _preparar(exe):
    """Compila as peças uma vez por versão e devolve a pasta delas (None se não deu: segue sem elas)."""
    sdk = exe.parent.parent / 'sdk'
    SDKS[:] = [sdk]
    marca = hashlib.sha256(b''.join(f.read_bytes() for f in sorted(AQUI.rglob('*')) if f.is_file() and '__pycache__' not in str(f)) + str(sdk).encode()).hexdigest()[:16]
    pasta = CASA / marca
    if (pasta / 'pronto').exists():
        return pasta
    import fcntl
    import shutil
    CASA.mkdir(parents=True, exist_ok=True)
    with open(CASA / 'trava', 'w') as trava:
        fcntl.flock(trava, fcntl.LOCK_EX)
        if (pasta / 'pronto').exists():
            return pasta
        shutil.rmtree(pasta, ignore_errors=True)
        pasta.mkdir()
        _trocas(sdk, pasta, CABECALHOS, 'troca.yaml')
        _trocas(sdk, pasta, CABECALHOS_C, 'troca-c.yaml')
        for f in ('CNoMacExtras.h', 'NoMacObjC.h', 'NoMacShared.h', 'NoMacBridge.h', 'module.modulemap'):
            shutil.copy(AQUI / f, pasta / f)
        (pasta / 'CoreServices').mkdir()
        shutil.copytree(AQUI / 'MachO', pasta / 'MachO')
        shutil.copytree(AQUI / 'c', pasta, dirs_exist_ok=True)
        (pasta / 'CoreServices/CoreServices.h').write_text('#import <MobileCoreServices/MobileCoreServices.h>\n')
        (pasta / 'CoreServices/module.modulemap').write_text('module CoreServices [system] {\n  header "CoreServices.h"\n  export *\n}\n')
        limpo = {k: v for k, v in os.environ.items() if k not in ('CPATH', 'CLANG', 'LIBRARY_PATH')}      # o React Native usa outros
        with open(pasta / 'registro', 'w') as reg:
            objc = subprocess.run([str(exe), 'cc', '-fobjc-arc', '-I', str(pasta), '-c', str(AQUI / 'NoMacObjC.m'), '-o', str(pasta / 'NoMacObjC.o')], stdout=reg, stderr=reg, env=limpo).returncode == 0
            ar = str(next((a for a in Path.home().glob('.local/share/swiftly/toolchains/*/usr/bin/llvm-ar')), 'llvm-ar'))
            objc = objc and subprocess.run([str(exe), 'cc', '-fobjc-arc', '-Wno-everything', '-c', str(AQUI / 'NoMacSistema.m'), '-o', str(pasta / 'NoMacSistema.o')], stdout=reg, stderr=reg, env=limpo).returncode == 0 \
                and subprocess.run([str(exe), 'cc', '-fobjc-arc', '-Wno-everything', '-c', str(AQUI / 'NoMacRede.m'), '-o', str(pasta / 'NoMacRede.o')], stdout=reg, stderr=reg, env=limpo).returncode == 0 \
                and subprocess.run([ar, '--format=darwin', 'rcs', str(pasta / 'libNoMacSistema.a'), str(pasta / 'NoMacSistema.o'), str(pasta / 'NoMacRede.o')], stdout=reg, stderr=reg, env=limpo).returncode == 0
            objc = objc and subprocess.run([str(exe), 'swiftc', '-parse-as-library', '-module-name', 'NoMacTroca', '-swift-version', '5', '-I', str(pasta), *vfs(pasta), '-wmo', '-c', str(AQUI / 'NoMacTroca.swift'),
                                            '-o', str(pasta / 'NoMacTroca.o')], stdout=reg, stderr=reg, env=limpo).returncode == 0
            for m in MODULOS:
                r = subprocess.run([str(exe), 'swiftc', '-parse-as-library', '-module-name', m, '-module-link-name', m, '-swift-version', '5', '-I', str(pasta), *vfs(pasta),
                                    '-emit-module', '-emit-module-path', str(pasta / f'{m}.swiftmodule'), '-wmo', '-c', str(AQUI / f'{m}.swift'), '-o', str(pasta / f'{m}.o')], stdout=reg, stderr=reg, env=limpo)
                if r.returncode == 0:
                    r = subprocess.run([ar, '--format=darwin', 'rcs', str(pasta / f'lib{m}.a'), str(pasta / f'{m}.o')], stdout=reg, stderr=reg, env=limpo)
                if r.returncode or not objc:
                    print(f'warning: NoMac: {m} não ficou pronto; algumas bibliotecas podem não compilar', file=sys.stderr)
                    return None
        for velha in CASA.iterdir():
            if velha.is_dir() and velha != pasta:
                shutil.rmtree(velha, ignore_errors=True)
        (pasta / 'pronto').touch()
        return pasta


def vfs(pasta):
    return ['-Xcc', '-ivfsoverlay', '-Xcc', str(pasta / 'troca.yaml')]


IMPORTA = re.compile(r'^\s*(?:@\w+(?:\(\w+\))?\s+)*(?:(?:public|internal|private|package)\s+)?import\s+(?:(?:struct|class|enum|protocol|func|var|let|typealias)\s+)?(\w+)', re.M)


def sinais(pasta, arquivos):
    """As peças que este código precisa, conforme o que ele importa."""
    usa = set()
    for a in arquivos:
        usa.update(IMPORTA.findall(Path(a).read_text(errors='replace')))
    quer = []
    if usa - {'Swift', '_Concurrency', 'Builtin'}:
        quer.append('NoMacExtras')
    if 'Combine' in usa or 'SwiftUI' in usa:
        quer.append('NoMacExtrasCombine')
    if usa & {'UIKit', 'SwiftUI'}:
        quer.append('NoMacExtrasUIKit')
    if 'SwiftUI' in usa:
        quer.append('NoMacExtrasSwiftUI')
    if usa & {'CoreLocation', 'MapKit'}:
        quer.append('NoMacExtrasLocal')
    if usa & {'AVFoundation', 'AVKit'}:
        quer.append('NoMacExtrasVideo')
    fora = ['-I', str(pasta), '-I', str(pasta / 'MachO'), '-I', str(pasta / 'CoreServices'), *vfs(pasta), '-Xcc', '-DNS_SWIFT_NONISOLATED=', '-Xcc', '-DAPI_TO_BE_DEPRECATED=100000',
            '-Xcc', '-DDEPRECATED_MSG_ATTRIBUTE(s)=__attribute__((deprecated(s)))', '-Xcc', '-D__deprecated_msg(s)=__attribute__((deprecated(s)))', '-Xcc', '-D__unused=__attribute__((unused))',
            '-Xcc', '-D__ISIM_AV_I_macosx(v)=', '-Xcc', '-D__ISIM_AV_U_macosx=', '-Xcc', '-D__ISIM_AV_D_macosx(a,b)=']
    for m in quer:
        fora += ['-Xfrontend', '-import-module', '-Xfrontend', m]
    return fora


# --- cópia adaptada -------------------------------------------------------------------------------------------------
ERRO = re.compile(r'^(/[^\n:]+\.swift):(\d+):(\d+): error: (.*)$')
TIPO = re.compile(r'^([ \t]*)((?:(?:public|private|fileprivate|internal|package|open|final)[ \t]+)*(?:struct|class|enum)[ \t]+\w+[^{\n:]*:[^{]*?)(\{)', re.M)
ISOLA = re.compile(r'(?<![\w.])((?:SwiftUI\.)?(?:ViewModifier|AnimatableModifier|Gesture))(?![\w.])')
ENTRY = re.compile(r'(@Entry[ \t]+(?:(?:public|internal|package|private|fileprivate)[ \t]+)*var[ \t]+\w+)([ \t]*=[ \t]*)([^\n]+)')


def tipo_de(valor):
    valor = valor.strip()
    if valor in ('true', 'false'):
        return 'Bool'
    if re.fullmatch(r'-?\d+', valor):
        return 'Int'
    if re.fullmatch(r'-?\d+\.\d+', valor):
        return 'Double'
    if valor.startswith('"'):
        return 'String'
    m = re.match(r'([A-Z]\w*(?:\.[A-Z]\w*)*(?:<[^()]*>)?)(?:\(|\.[a-z])', valor)
    return m and m.group(1)


LEITOR = re.compile(r'(\bGeometryReader\s*(?:\(\s*content:\s*)?\{\s*\(?\s*(\w+)\s*(?::\s*GeometryProxy\s*)?\)?\s*(?:->\s*[^{}\n]*?)?\s+in\b)(?!\s*let _ = \2\.frame)')


def posicoes(t):
    """O motor só guarda a posição da tela se ela for lida durante o desenho; quem lia depois (onAppear, async) recebia zero."""
    if 'GeometryReader' not in t or '.frame(in' not in t:
        return t
    return LEITOR.sub(lambda m: m.group(0) if m.group(2) == '_' else f'{m.group(1)} let _ = {m.group(2)}.frame(in: .global);', t)


CLASSE = re.compile(r'\b((?:\w+\.)*\w+)\.decode\((\w+)(?:, forKey: ([\w.]+))?\)')


def subclasses(t):
    """Ao ler uma lista de tipos variados, o motor cria sempre a classe-mãe. Pedindo ao próprio tipo, vem a subclasse certa."""
    if 'nestedUnkeyedContainer' not in t and 'unkeyedContainer' not in t or 'singleValueContainer' in t:
        return t
    def troca(m):
        if not re.search(rf'\b(?:let|var) {m.group(2)}\b[^\n]*\.Type\b', t):
            return m.group(0)
        return f'{m.group(2)}.init(from: {m.group(1)}.superDecoder({"forKey: " + m.group(3) if m.group(3) else ""}))'
    return CLASSE.sub(troca, t)


OBSERVA = re.compile(r'\.observe(\(\s*\\\.\w+\b[^{}]*\{\s*(?:\[[^\]]*\]\s*)?\w+, _ in\b)')


def sempre(t):
    """Diferenças que não dão erro ao compilar, só ao usar o app."""
    t = subclasses(posicoes(t))
    # O motor derruba o app ao observar alguns campos de vídeo e câmera; o nosso acompanha o valor quando não dá (NoMacExtras.swift).
    return OBSERVA.sub(r'.nomacObserve\1', t) if PRONTAS and re.search(r'\bAV[A-Z]\w', t) else t


def geral(t):
    """No iPhone estes protocolos já são da tela principal (@MainActor); no motor, ainda não."""
    def marca(m):
        antes = t[atributos(t, t.rfind('\n', 0, m.start(2)) + 1):m.start(2)]
        if not ISOLA.search(m.group(2).split(':', 1)[1]) or '@MainActor' in antes or 'nonisolated' in antes:
            return m.group(0)
        nome, resto = m.group(2).split(':', 1)
        return f'{m.group(1)}@MainActor {nome}:{ISOLA.sub(lambda x: "@preconcurrency " + ("NoMacGesture" if x.group(1).endswith("Gesture") else x.group(1)), resto, count=1)}{m.group(3)}'
    t = TIPO.sub(marca, sempre(t))
    return ENTRY.sub(lambda m: f'{m.group(1)}: {tipo_de(m.group(3))}{m.group(2)}{m.group(3)}' if tipo_de(m.group(3)) else m.group(0), t)


def bloco(t, i):
    """Fim da declaração que começa em i: a chave que fecha o corpo, ou o fim da linha se não houver corpo."""
    n, fim, linha = 0, len(t), t.find('\n', i)
    a = t.find('{', i)
    if a < 0 or (linha >= 0 and a > linha and t[i:linha].count('(') <= t[i:linha].count(')') and not t[i:linha].rstrip().endswith((',', '->', '('))):
        return linha if linha >= 0 else fim
    k = a
    while k < fim:
        c = t[k]
        if t.startswith('//', k):
            k = t.find('\n', k)
            if k < 0:
                return fim
        elif t.startswith('/*', k):
            k = t.find('*/', k) + 1
        elif t.startswith('"""', k):
            k = t.find('"""', k + 3) + 2
        elif c == '"':
            k += 1
            while k < fim and t[k] not in '"\n':
                k += 2 if t[k] == '\\' else 1
        elif c == '{':
            n += 1
        elif c == '}':
            n -= 1
            if n == 0:
                return k + 1
        k += 1
    return fim


def apaga(t, i, f):
    return t[:i] + re.sub(r'[^\n]', ' ', t[i:f]) + t[f:]


# No iPhone estes frameworks já vêm junto com o UIKit ou o AVFoundation; no motor é preciso pedir cada um.
TRAZ = [(r'AV[A-Z]\w+', 'AVFoundation'), (r'k?CGImage(?:Destination|Source|Property|Metadata|Animation)', 'ImageIO'), (r'k?CI(?:Image|Context|Filter|Color|Vector|Detector|Format)\b', 'CoreImage'),
        (r'(?:kSec|errSec|Sec[A-Z])', 'Security'), (r'k?CM(?:Time|Sample|Video|Format|Audio|Block|Clock)', 'CoreMedia'), (r'k?CV(?:Pixel|Image|Buffer|Return|Metal)', 'CoreVideo'),
        (r'(?:AudioServices|kAudio|AudioStream|AudioBuffer|AudioComponent|AudioFile)', 'AudioToolbox'), (r'CT(?:Radio|Telephony|Carrier|Cellular)', 'CoreTelephony'), (r'k?CT(?:Font|Line|Run|Frame|Typesetter)', 'CoreText'),
        (r'CA(?:Transaction|Layer|\w+Layer|\w*Animation|MediaTiming\w*|DisplayLink)\b', 'QuartzCore'), (r'(?:UTType|kUTType)', 'UniformTypeIdentifiers'),
        (r'CL(?:Location|Geocoder|Placemark|Authorization)', 'CoreLocation'), (r'(?:objc_|class_|method_|ivar_|sel_|protocol_)', 'ObjectiveC'), (r'(?:OSLog|os_log|OSSignposter|Logger)\b', 'os')]


def conserta(t, linha, coluna, erro):
    """Um erro conhecido vira um pequeno ajuste no texto (as linhas não mudam de lugar). None: não sei consertar."""
    inicio = [0] + [m.end() for m in re.finditer('\n', t)]
    if linha > len(inicio):
        return None
    comeco = inicio[linha - 1]
    # A coluna do compilador conta bytes.
    texto_linha = t[comeco:t.find('\n', comeco) if '\n' in t[comeco:] else len(t)]
    aqui = comeco + len(texto_linha.encode()[:coluna - 1].decode(errors='ignore'))
    if m := re.match(r"cannot find (?:type )?'(\w+)' in scope", erro):
        fw = next((f for r, f in TRAZ if re.match(r, m.group(1))), None)
        onde = re.search(r'^(?:@\w+ )*import ', t, re.M)
        if fw and onde and not re.search(r'^(?:.*; )?(?:@\w+ )*import ' + fw + r'\b', t, re.M):
            return t[:onde.start()] + f'import {fw}; ' + t[onde.start():]
    # Nomes de aviso que o motor só tem em Objective-C, e membros que a Apple esconde do Swift com "__".
    if m := re.match(r"type 'Notification\.Name'.* has no member '(\w+)'", erro):
        n = re.compile(r'(?<![\w)\]])(?:NS)?(?:Notification\.Name|NotificationName)?\.' + m.group(1) + r'\b')
        nova = n.sub(f'Notification.Name("{m.group(1)}Notification")', texto_linha)
        return t[:comeco] + nova + t[comeco + len(texto_linha):] if nova != texto_linha else None
    # Um dicionário escrito onde se pede NSDictionary (no iPhone ele aceita direto).
    if re.search(r"^cannot convert (?:return expression|value) of type '\[.*'NSDictionary\??'$", erro) and t[aqui:aqui + 1] == '[':
        n, i, texto = 0, aqui, False
        while i < len(t):
            c = t[i]
            if texto:
                i += c == '\\'
                texto = c != '"'
            elif c == '"':
                texto = True
            elif c in '[(':
                n += 1
            elif c in '])':
                n -= 1
                if not n:
                    return t[:aqui] + 'NSDictionary(dictionary: ' + t[aqui:i + 1] + ')' + t[i + 1:]
            i += 1
    # Guardar em um NSMutableDictionary com a chave lida de outro dicionário: no iPhone ela já vem como serve.
    if erro.startswith("argument type 'Any' does not conform to expected type 'NSCopying'") and (m := re.match(r'(\s*\w+\[\w+)(\]\s*=[^=].*)$', texto_linha)):
        return t[:comeco] + m.group(1) + ' as! NSCopying' + m.group(2) + t[comeco + len(texto_linha):]
    # O pedido de internet do motor guarda esta escolha como número.
    if (m := re.match(r"type 'UInt' has no member '((?:reload|return|use)\w+)'", erro)) and re.search(r'\bcachePolicy\s*=\s*\.' + m.group(1), texto_linha):
        return t[:comeco] + texto_linha.replace('.' + m.group(1), f'URLRequest.CachePolicy.{m.group(1)}.rawValue') + t[comeco + len(texto_linha):]
    if "'userInfo' is a get-only property" in erro and '.userInfo' in texto_linha:
        return t[:comeco] + texto_linha.replace('.userInfo', '.nomacUserInfo') + t[comeco + len(texto_linha):]
    if "'NSExceptionName' (aka 'NSString') is not implicitly convertible to 'String'" in erro and 'NSExceptionName(' in texto_linha:
        return t[:comeco] + texto_linha.replace('NSExceptionName(', 'String(') + t[comeco + len(texto_linha):]
    # Uma fila: em Objective-C é um objeto, no Swift do motor é outra classe.
    if re.match(r"cannot (?:assign|convert) value of type 'DispatchQueue\??' to (?:expected argument )?type '(?:any )?NSObject", erro):
        if m := re.match(r'(.*?[^=!<>]=\s*)([^=\s].*?)\s*$', texto_linha):
            return t[:comeco] + f'{m.group(1)}({m.group(2)})._nomacObjeto' + t[comeco + len(texto_linha):]
    if 'its type cannot be represented in Objective-C' in erro and re.search(r':\s*DispatchQueue\b', texto_linha):
        return t[:comeco] + texto_linha.replace('@objc ', '', 1) + t[comeco + len(texto_linha):]
    if "cannot call value of non-function type 'Date?'" in erro and 'currentDate()' in texto_linha:
        return t[:comeco] + texto_linha.replace('currentDate()', 'currentDate') + t[comeco + len(texto_linha):]
    if (m := re.search(r"has no member '__(\w+)'", erro)) and '.__' + m.group(1) in texto_linha:
        return t[:comeco] + texto_linha.replace('.__' + m.group(1), '.' + m.group(1)) + t[comeco + len(texto_linha):]
    if 'did you mean this to be a convenience initializer' in erro:
        return t[:aqui] + 'convenience ' + t[aqui:]
    # Aqui CGFloat e Double são o mesmo tipo: a versão repetida sai.
    if erro.startswith('invalid redeclaration of'):
        f = bloco(t, comeco)
        return apaga(t, atributos(t, comeco), f) if re.search(r'\b(?:CGFloat|Double)\b', t[comeco:f] + dono(t, comeco)) else None
    if m := re.match(r"redundant conformance of '(?:Double|CGFloat)' to protocol '(\w+)'", erro):
        cab = t.rfind('extension', 0, aqui + 1) if t.startswith('extension', aqui) is False else aqui
        chave = t.find('{', cab)
        corpo = bloco(t, cab)
        if not t[chave + 1:corpo - 1].strip():
            return apaga(t, cab, corpo)
        cabeca = re.sub(r'(:\s*|,\s*)' + m.group(1) + r'\b', lambda x: ':' if x.group(1).startswith(':') and ',' in t[cab:chave] else '', t[cab:chave], count=1)
        return t[:cab] + cabeca + t[chave:]
    if re.match(r'(?:property|method) does not override any (?:property|method) from its superclass', erro):
        nova = texto_linha.replace('override ', '@objc(displayLayer:) ' if re.search(r'func display\(_ \w+: CALayer\)', texto_linha) else '', 1)
        return t[:comeco] + nova + t[comeco + len(texto_linha):] if nova != texto_linha else None
    # Uma extensão de um tipo que o simulador não tem (o app também não teria como usá-lo): sai inteira.
    if re.match(r"(?:cannot find type '\w+' in scope|'\w+' is not a member type of)", erro) and re.match(r'\s*(?:public |package )?extension\s', texto_linha):
        return apaga(t, atributos(t, comeco), bloco(t, comeco))
    # Métodos opcionais de um delegate: no motor eles já vêm com um corpo padrão.
    if erro.startswith('cannot use optional chaining on non-optional value') and t[aqui:aqui + 1] == '?':
        return t[:aqui] + t[aqui + 1:]
    if erro.startswith('switch covers known cases, but'):
        f = bloco(t, aqui) - 1
        return t[:f] + '@unknown default: fatalError() ' + t[f:] if t[f:f + 1] == '}' else None
    # No iPhone, chamar algo da tela principal de fora dela é só um aviso em Swift 5.
    if 'main actor-isolated default value in a nonisolated context' in erro:
        m = re.match(r'(.*?[^=!<>]=\s*)([^=\s].*)$', texto_linha)
        if not m or 'nomacPrincipal' in texto_linha:
            return None
        v = m.group(2).rstrip()
        c = re.fullmatch(r'\{\s*([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}', v)
        if not c and v.count('(') != v.count(')'):
            return None
        novo = f'{{ nomacPrincipal {{ {c.group(1)} }} }}' if c and not re.match(r'.*\bin\b', c.group(1)) else f'nomacPrincipal {{ {v} }}'
        return t[:comeco] + m.group(1) + novo + t[comeco + len(texto_linha):]
    # A classe que nós marcamos como da tela principal (prepare.py) trabalha também fora dela: volta a ser como no original.
    if ('main actor-isolated' in erro and 'nonisolated context' in erro or 'can not be referenced from a Sendable closure' in erro or erro.endswith('cannot have a global actor')) \
            and (m := [x for x in re.finditer(r'^@MainActor (?=(?:\w+ )*class \w+)', t[:comeco], re.M)]):
        return t[:m[-1].start()] + ' ' * 11 + t[m[-1].end():]
    # Um valor inicial da tela principal não vale em um init de fora dela: o init passa para lá também.
    if ('main actor-isolated' in erro and 'nonisolated context' in erro) or erro.startswith('return from initializer without initializing all stored properties'):
        recuo = len(texto_linha) - len(texto_linha.lstrip())
        for m in reversed(list(re.finditer(r'^([ \t]*)((?:@\w+[ \t]+)*(?:(?:public|private|fileprivate|internal|package|open|final|static|class|override|mutating|convenience|required)[ \t]+)*(?:func|init|var|subscript)\b)', t[:comeco + len(texto_linha)], re.M))):
            if re.search(r'\bvar$', m.group(2)) and m.group(1) and not re.match(r'[^\n]*\{\s*$', t[m.end():].split('\n', 1)[0]) and not re.search(r'\b(?:private|public|internal|static|final|override)\b', m.group(2)) and m.start() != comeco:
                continue        # uma variável de dentro de uma função
            if len(m.group(1)) < max(recuo, 1) + erro.startswith('return') or m.start() == comeco:
                if '@MainActor' in m.group(0) or 'nonisolated' in m.group(0):
                    return None
                return t[:m.start(2)] + '@MainActor ' + t[m.start(2):]
    return None


def atributos(t, i):
    """O começo da declaração contando as linhas de atributo acima dela (@available e outras)."""
    while i > 0:
        antes = t.rfind('\n', 0, i - 1) + 1
        if not re.match(r'\s*@\w+(?:\(.*\))?\s*$', t[antes:i - 1]):
            break
        i = antes
    return i


def dono(t, i):
    m = None
    for m in re.finditer(r'^extension[^{\n]*', t[:i], re.M):
        pass
    return m.group(0) if m else ''


# Trechos que o motor não aceita em bibliotecas conhecidas: (nome do arquivo, como é, como fica). Só na cópia (compile_app.py).
TRECHOS = {
    # Realtime Database: a conexão é aberta duas vezes, e a primeira vem antes de ela ter uma linha para receber os avisos.
    # No motor, o aviso de que ela abriu se perdia quando isso era rápido demais. Fica só a segunda.
    'FSRWebSocket.m': [('    [_outputStream open];', '    if (_scheduledRunloops.count) [_outputStream open];'),
                       ('    [_inputStream open];', '    if (_scheduledRunloops.count) [_inputStream open];')],
    # Realtime Database: no motor, qualquer número é igual ao "não número".
    'FValidation.m': [('[[NSDecimalNumber notANumber] isEqualToNumber:value]', 'isnan([(NSNumber *)value doubleValue])')],
    'GIDAuthStateMigration.m': [('(CFDictionaryRef)query', '(__bridge CFDictionaryRef)query')],
    # Crashlytics: o que lê o estado do processador na hora da queda não existe no simulador. Erros registrados pelo app continuam.
    'FIRCLSFeatures.h': [('#define CLS_COMPACT_UNWINDED_ENABLED 1', '#define CLS_COMPACT_UNWINDED_ENABLED 0'),
                         ('#define CLS_DWARF_UNWINDING_ENABLED 1', '#define CLS_DWARF_UNWINDING_ENABLED 0'),
                         ('#define CLS_USE_SIGALTSTACK (!TARGET_OS_WATCH && !TARGET_OS_TV)', '#define CLS_USE_SIGALTSTACK 0'),
                         ('#define CLS_CAN_SUSPEND_THREADS !TARGET_OS_WATCH', '#define CLS_CAN_SUSPEND_THREADS 0'),
                         ('#define CLS_MACH_EXCEPTION_SUPPORTED (!TARGET_OS_WATCH && !TARGET_OS_TV)', '#define CLS_MACH_EXCEPTION_SUPPORTED 0'),
                         ('#define CLS_SIGNAL_SUPPORTED !TARGET_OS_WATCH', '#define CLS_SIGNAL_SUPPORTED 0')],
    'FIRCLSUtility.m': [('#include "Crashlytics/Crashlytics/Helpers/FIRCLSUtility.h"', '#include <sys/ucontext.h>\n#include "Crashlytics/Crashlytics/Helpers/FIRCLSUtility.h"')],
    'FIRCLSBinaryImage.m': [('#include "Crashlytics/Crashlytics/Components/FIRCLSBinaryImage.h"', '#include <sys/ucontext.h>\n#include "Crashlytics/Crashlytics/Components/FIRCLSBinaryImage.h"')],
    'FIRCLSApplicationIdentifierModel.m': [('- (nullable instancetype)init {', '- (instancetype)init {')],
    # As classes de internet do motor não aceitam filhas; os cookies ficam em um pote separado, do próprio motor.
    'GTMSessionFetcher.m': [('@implementation GTMSessionCookieStorage {', '@interface NoMacGTMCookies : NSObject @end @implementation NoMacGTMCookies {'),
                            ('[[GTMSessionCookieStorage alloc] init]', '(id)[NSHTTPCookieStorage sharedCookieStorageForGroupContainerIdentifier:@"nomac.gtm"]'),],
}
# As classes de internet do motor são escritas em Swift e não aceitam uma categoria (@implementation NSURLRequest (Nome)).
REDE = r'NS(?:MutableURLRequest|URLRequest|URLResponse|HTTPURLResponse|CachedURLResponse|URLCache|URLCredential|URLProtectionSpace|URLAuthenticationChallenge|URLSession\w*|HTTPCookie(?:Storage)?)'
CATEGORIA = re.compile(rf'@implementation[ \t]+({REDE})[ \t]*\([ \t]*(\w*)[ \t]*\)(.*?)^@end', re.M | re.S)


def categorias(t):
    """Os métodos da categoria passam para uma classe nossa, que os entrega à verdadeira quando o app abre. As linhas não mudam de lugar."""
    def troca(m):
        classe, corpo = m.group(1), []
        for parte in re.split(r'^(?=[-+][ \t]*\()', m.group(3), flags=re.M):
            corpo.append(re.sub(r'(?<![\w.@>])self\b', classe if parte.startswith('+') else f'(({classe} *)self)', parte))
        nossa = f'NoMac_{classe}_{m.group(2)}'
        return f'@interface {nossa} : NSObject @end @implementation {nossa} + (void)load {{ nomac_junta(self, @"{classe}"); }}{"".join(corpo)}@end'
    return CATEGORIA.sub(troca, t)


# O mesmo para arquivos em Swift.
TRECHOS_SWIFT = {
    # App Check: o motor não tem a classe NSBlock, então o bloco é reconhecido pelo nome da dele.
    'AppCheckCoreAPIService.swift': [('} else if let cls = Self.nsBlockClass, (obj as AnyObject).isKind(of: cls) {', '} else if NSStringFromClass(type(of: obj as AnyObject)).hasSuffix("Block__") {')],
    # Login do Google: a fila vem do Objective-C como objeto, e o motor não a devolve ao Swift. A padrão deste pacote é a principal.
    'AuthSession.swift': [('fetcherService?.callbackQueue ?? DispatchQueue.main', 'DispatchQueue.main')],
    # App Check: no motor o DCDevice só existe para o Swift. Como no simulador da Apple, ele responde que não há suporte.
    'DCDevice+GACDeviceCheckTokenGenerator.swift': [('extension DCDevice: AppCheckCoreDeviceCheckTokenGenerator {}', 'extension DCDevice: AppCheckCoreDeviceCheckTokenGenerator { '
        '@objc public var isSupported: Bool { false }; @_implements(AppCheckCoreDeviceCheckTokenGenerator, generateToken(completionHandler:)) @objc(generateTokenWithCompletionHandler:) public func nomacToken(completionHandler: @escaping @Sendable (Data?, Error?) -> Void) { completionHandler(nil, DCError(.featureUnsupported)) } }')],
}
ATALHOS = Path.home() / '.local/share/nomac/atalhos'


def _atalho(a, texto, tentados):
    """Cria o atalho e diz se vale tentar de novo. Outro arquivo, compilado ao mesmo tempo, pode ter acabado de criar o mesmo:
    quem passa a lista dos que já tentou também tenta de novo, uma vez para cada atalho."""
    if a.exists() and a.read_text() == texto:
        if tentados is None or a in tentados:
            return False
    else:
        a.parent.mkdir(parents=True, exist_ok=True)
        parte = a.with_name(f'{a.name}.{os.getpid()}-{threading.get_ident()}')      # os outros só veem o arquivo já inteiro
        parte.write_text(texto)
        os.replace(parte, a)
    if tentados is not None:
        tentados.add(a)
    return True


def atalhos(saida, tentados=None):
    """<CoreLocation/CLLocation.h>: a Apple tem um arquivo por classe e o motor, um só por framework. O avulso passa a apontar
    para o inteiro. Devolve se vale tentar de novo."""
    novo = False
    for f, h in set(re.findall(r"'(\w+)/(\w+)\.h' file not found", saida)):
        if f != h and any((p / f'System/Library/Frameworks/{f}.framework/Headers/{f}.h').exists() for p in SDKS):
            novo |= _atalho(ATALHOS / f / f'{h}.h', f'#import <{f}/{f}.h>\n', tentados)
    for h in set(re.findall(r"'dispatch/(\w+)\.h' file not found", saida)):
        if h != 'dispatch':
            novo |= _atalho(ATALHOS / 'dispatch' / f'{h}.h', '#include <dispatch/dispatch.h>\n', tentados)
    # Bibliotecas do React Native que pedem um cabeçalho dele sem dizer a pasta.
    imagem = 'RCTImagePrimitivesConversions'
    for h in set(re.findall(r"error: '(RCT\w+|\w+Spec)\.h' file not found", saida)) - {imagem}:
        novo |= _atalho(ATALHOS / f'{h}.h', f'#import <{h if h.endswith("Spec") else "React"}/{h}.h>\n', tentados)
    # Partes do motor do React Native citadas só pelo nome.
    if re.search(rf"'(?:React/)?{imagem}\.h' file not found", saida):
        novo |= _atalho(ATALHOS / f'{imagem}.h', f'#import <react/renderer/imagemanager/{imagem}.h>\n', tentados)
    return novo


CABECALHO = re.compile(r"^(/[^\n:]+\.h):(\d+):(\d+): error: (?:unknown type name '(\w+)'|no type or protocol named '(\w+)'|cannot find (?:protocol|interface) declaration for '(\w+)'|(expected a type))", re.M)


def _base(nome):
    """O tipo de verdade por trás de um nome, lido dos cabeçalhos do motor (o Swift não o vê, mas o tamanho tem de ser o mesmo)."""
    if nome.endswith('Ref'):
        return 'const void *'
    for sdk in SDKS:
        for h in sdk.glob('System/Library/Frameworks/*.framework/Headers/*.h'):
            if m := re.search(rf'\btypedef\s+(double|float|int|long|NSInteger|NSUInteger|NSString \*|BOOL|CGFloat)\s*{nome}\b', h.read_text(errors='replace')):
                return m.group(1) + ' '
    return 'NSInteger '


def cabecalhos(saida):
    """O motor esconde do Swift algumas classes (câmera, internet) nos cabeçalhos em Objective-C. Uma biblioteca que as cita no seu
    resumo (-umbrella.h) não abre: declaramos ali só os nomes. Devolve se mudou alguma coisa. Só para cópias (rn/build.py)."""
    resumo = re.search(r'^(/[^\n:]+-umbrella\.h):\d+:\d+: (?:note|error):', saida, re.M)
    # Ou no cabeçalho que o próprio Swift gera para o Objective-C.
    gerado = next((m.group(1) for m in CABECALHO.finditer(saida) if m.group(1).endswith('-Swift.h')), None)
    if not resumo and not gerado:
        return False
    arq = Path(os.path.realpath(gerado or resumo.group(1)))
    t, novos = arq.read_text(), []
    for m in CABECALHO.finditer(saida):
        linha = Path(m.group(1)).read_text(errors='replace').split('\n')[int(m.group(2)) - 1]
        nome = m.group(4) or m.group(5) or m.group(6) or (re.match(r'\w+', linha[int(m.group(3)) - 1:]) or [''])[0]
        if not nome or re.search(rf'\b{nome}\b', t if not gerado else '') or f'NoMac_{nome}' in t or any(re.search(rf'\b{nome}\b', n) for n in novos):
            continue
        if m.group(5) or m.group(6):
            novos.append(f'__attribute__((swift_name("NoMac_{nome}"))) @protocol {nome} <NSObject> @end')
        elif re.search(rf'\b{nome}\b(?:<[^>]*>)?\s*\*', linha):
            novos.append(f'@class {nome};')
        else:
            novos.append(f'typedef {_base(nome)}NoMac_{nome};\n#define {nome} NoMac_{nome}')
    if not novos:
        return False
    os.chmod(arq, arq.stat().st_mode | 0o200)
    arq.write_text('#if defined(__swift__) // NoMac: nomes que o motor não mostra ao Swift\n#import <Foundation/Foundation.h>\n' + '\n'.join(novos) + '\n#endif\n' + t.rstrip() + '\n' + ''.join(f'#undef {n}\n' for n in re.findall(r'^#define (\w+) NoMac_', '\n'.join(novos), re.M)))
    return True


class Copia:
    """As cópias adaptadas de um módulo, guardadas para as próximas compilações."""
    def __init__(self, pasta):
        self.pasta = Path(pasta)
        self.indice = self.pasta / 'indice.json'
        try:
            self.feitas = json.loads(self.indice.read_text())
        except (OSError, ValueError):
            self.feitas = {}

    def nome(self, f):
        return self.pasta / (hashlib.sha256(f.encode()).hexdigest()[:10] + '-' + os.path.basename(f))

    def usar(self, arg):
        """O arquivo a compilar no lugar do original (o próprio, se não precisou de ajuste)."""
        quem = self.feitas.get(arg)
        if not quem:
            return arg
        try:
            if hashlib.sha256(Path(arg).read_bytes()).hexdigest() == quem and self.nome(arg).exists():
                return str(self.nome(arg))
        except OSError:
            pass
        del self.feitas[arg]
        return arg

    def texto(self, f):
        return self.nome(f).read_text().split('\n', 1)[1] if f in self.feitas else Path(f).read_text()

    @staticmethod
    def original(f):
        t = Path(f).read_text()
        for de, para in TRECHOS_SWIFT.get(os.path.basename(f), []):
            t = t.replace(de, para)
        return t

    def guardar(self, f, t):
        self.pasta.mkdir(parents=True, exist_ok=True)
        self.feitas[f] = hashlib.sha256(Path(f).read_bytes()).hexdigest()
        # Os erros, o depurador e as falhas continuam apontando para o arquivo original.
        self.nome(f).write_text(f'#sourceLocation(file: {json.dumps(f, ensure_ascii=False)}, line: 1)\n{t}')
        self.indice.write_text(json.dumps(self.feitas))

    def antes(self, arquivos):
        """O que se ajusta mesmo sem erro nenhum."""
        for f in arquivos:
            if self.usar(f) != f:
                continue
            try:
                n = sempre(self.original(f))
            except (OSError, UnicodeDecodeError):
                continue
            if n != Path(f).read_text():
                self.guardar(f, n)

    def adaptar(self, arquivos, saida, primeira):
        """Lê os erros e ajusta as cópias. Devolve se mudou alguma coisa."""
        mudou, por = False, {}
        arquivos = set(arquivos)
        for l in saida.split('\n'):
            m = ERRO.match(l)
            if m and m.group(1) in arquivos:
                por.setdefault(m.group(1), set()).add((int(m.group(2)), int(m.group(3)), m.group(4)))
        if primeira:
            for f in arquivos:
                try:
                    t = self.original(f)
                except (OSError, UnicodeDecodeError):
                    continue
                n = geral(t)
                if n != t:
                    self.guardar(f, n)
                    mudou = True
                    por.pop(f, None)            # as colunas mudaram: os outros erros voltam na próxima
        # O Combine chega junto com outros frameworks e traz nomes comuns (Record): vale o da biblioteca que o código usa.
        for nome in set(re.findall(r"error: '(\w+)' is ambiguous for type lookup", saida)):
            if re.search(rf'^Combine\.{nome}:', saida, re.M) and re.search(r'^/[^\n:]*/expo-modules-core/', saida, re.M):
                f = next((a for a in sorted(arquivos) if 'import ExpoModulesCore' in self.texto(a)), None)
                if not f:
                    continue
                t = self.texto(f)
                if f'typealias {nome} =' not in t:
                    self.guardar(f, t + f'\ntypealias {nome} = ExpoModulesCore.{nome}\n')
                    mudou = True
            # O mesmo com o SwiftUI, quando o outro candidato vem de um framework pronto (Transaction, do Firestore).
            outro = re.search(rf'^/[^\n:]*/(\w+)\.framework/Headers/[^\n:]*:\d+:\d+: note: found this candidate', saida, re.M)
            if outro and re.search(rf'^(?:SwiftUI|Combine)\.{nome}:', saida, re.M):
                f = next((a for a in sorted(arquivos) if f'import {outro.group(1)}' in self.texto(a)), None)
                if f and f'typealias {nome} =' not in self.texto(f):
                    self.guardar(f, self.texto(f) + f'\npublic typealias {nome} = {outro.group(1)}.{nome}\n')
                    mudou = True
        for f, erros in por.items():
            t = antes = self.texto(f)
            for linha, coluna, erro in sorted(erros, reverse=True):
                t = conserta(t, linha, coluna, erro) or t
            if t != antes:
                self.guardar(f, t)
                mudou = True
        return mudou
