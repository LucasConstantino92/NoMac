"""Depurador de Swift do NoMac. Roda dentro do lldb do próprio Swift (ver debug.sh).

O lldb para o app, monta a pilha e anda linha a linha. Os valores das variáveis ele não consegue ler neste iPhone, porque
não reconhece o Swift do motor: por isso o app leva junto uma função (Inspect.swift) que descreve um valor, e aqui só se diz a
ela onde a variável está, com base na informação de depuração (DWARF) do app.

Entrada: uma linha JSON por pedido {"id", "m", "a"}. Saída: linhas "NOMAC-DEP {json}".
"""
import bisect, json, os, queue, re, subprocess, sys, threading, time
import lldb

OUT = os.fdopen(os.dup(1), 'w', buffering=1)
BAD = {'SIGILL', 'SIGTRAP', 'SIGSEGV', 'SIGBUS', 'SIGFPE', 'SIGABRT'}


def say(**o):
    OUT.write('NOMAC-DEP ' + json.dumps(o, ensure_ascii=False) + '\n')


def tidy(name):
    """'closure #1 in ContentView.body.getter' vira 'ContentView.body {…}'."""
    name = re.sub(r'\(.*', '', name).strip()
    inner = re.match(r'(?:(?:implicit )?closure #\d+ in )+', name)
    name = re.sub(r'\.(getter|setter|modify|read)$', '', name[inner.end():] if inner else name)
    return name + ' {…}' if inner else name


class Dwarf:
    """Funções, variáveis e tipos de um arquivo de depuração, lidos com llvm-dwarfdump."""

    def __init__(self, path):
        self.funcs, self.types, stack = [], {}, []
        dump = subprocess.Popen(['llvm-dwarfdump', '--debug-info', path], stdout=subprocess.PIPE, text=True, errors='replace')
        head, attr = re.compile(r'0x([0-9a-f]+):( +)(DW_TAG_\w+|NULL)'), re.compile(r'\s+(DW_AT_\w+)\t(.*)')
        cur, ranges = None, None
        for line in dump.stdout:
            m = head.match(line)
            if m:
                depth, tag = len(m[2]), m[3]
                while stack and stack[-1]['d'] >= depth:
                    stack.pop()
                ranges = None
                cur = None
                if tag in ('DW_TAG_subprogram', 'DW_TAG_lexical_block', 'DW_TAG_inlined_subroutine', 'DW_TAG_try_block', 'DW_TAG_catch_block'):
                    cur = {'d': depth, 'k': 'f' if tag == 'DW_TAG_subprogram' else 'i' if tag == 'DW_TAG_inlined_subroutine' else 'b', 'r': [], 'in': []}
                    if stack and cur['k'] != 'f':
                        stack[-1]['in'].append(cur)
                    elif cur['k'] == 'f':
                        self.funcs.append(cur)
                    stack.append(cur)
                elif tag in ('DW_TAG_variable', 'DW_TAG_formal_parameter'):
                    cur = {'d': depth, 'k': 'v', 'p': tag == 'DW_TAG_formal_parameter'}
                    if stack:
                        stack[-1]['in'].append(cur)
                elif tag.endswith('_type') or tag == 'DW_TAG_typedef':
                    cur = self.types.setdefault(int(m[1], 16), {'k': 't'})
                continue
            m = attr.match(line) if cur is not None else None
            if m:
                a, v, ranges = m[1], m[2], None
                if a == 'DW_AT_name':
                    cur['n'] = v[2:-2]
                elif a == 'DW_AT_linkage_name':
                    cur['ln'] = v[2:-2]
                elif a == 'DW_AT_low_pc':
                    cur['lo'] = int(v[1:-1], 16)
                elif a == 'DW_AT_high_pc' and 'lo' in cur:
                    cur.setdefault('r', []).append((cur['lo'], int(v[1:-1], 16)))
                elif a == 'DW_AT_ranges':
                    ranges = 'r'
                elif a == 'DW_AT_type':
                    cur['t'] = int(re.match(r'\(0x([0-9a-f]+)', v)[1], 16)
                elif a == 'DW_AT_decl_line':
                    cur['l'] = int(v[1:-1])
                elif a == 'DW_AT_artificial':
                    cur['a'] = True
                elif a == 'DW_AT_location':
                    cur['loc'] = v[1:].rstrip(')') if v.startswith('(DW_OP') else []
                    ranges = 'loc' if isinstance(cur['loc'], list) else None
            elif ranges:
                m = re.search(r'\[0x([0-9a-f]+), 0x([0-9a-f]+)\)(?:: (.*?)\)?)?\s*\)?$', line)
                if m:
                    cur[ranges].append((int(m[1], 16), int(m[2], 16)) + ((m[3],) if ranges == 'loc' else ()))
        self.funcs = sorted((f for f in self.funcs if f['r']), key=lambda f: f['r'][0][0])
        self.starts = [f['r'][0][0] for f in self.funcs]

    def mangled(self, t):
        for _ in range(8):
            d = self.types.get(t)
            if not d:
                return None
            if d.get('ln'):
                n = d['ln']
                return n[2:-1] if n.startswith('$s') and n.endswith('D') else n[2:] if n.startswith('$s') else None
            t = d.get('t')
        return None

    def visible(self, pc, line):
        i = bisect.bisect_right(self.starts, pc) - 1
        f = next((f for f in reversed(self.funcs[max(0, i - 3):i + 1]) if any(a <= pc < b for a, b in f['r'])), None)
        out = {}

        def walk(n):
            for c in n['in']:
                if c['k'] == 'v':
                    # a linha em que a variável nasce ainda não rodou: o valor só existe depois dela
                    if c.get('n') and c.get('loc') and (c['p'] or not c.get('l') or c['l'] < line):
                        out.pop(c['n'], None)
                        out[c['n']] = c
                elif c['k'] == 'b' and any(a <= pc < b for a, b in c['r']):
                    walk(c)
        if f:
            walk(f)
        return list(out.values())


class Debugger:
    def __init__(self, dbg, app, exe, root):
        self.dbg, self.app, self.exe, self.root = dbg, app, exe, root.rstrip('/')
        self.asks, self.points, self.set, self.info = queue.Queue(), [], {}, []
        self.process = self.thread = None
        self.step = 0
        self.why = None
        dbg.SetAsync(True)
        self.listener = lldb.SBListener('nomac')
        threading.Thread(target=self.read, daemon=True).start()

    def read(self):
        for line in os.fdopen(os.dup(0), 'rb', buffering=0):
            try:
                self.asks.put(json.loads(line))
            except ValueError:
                pass
        self.asks.put({'m': 'fim'})

    def prepare(self):
        self.target, self.probe = self.dbg.CreateTarget(''), self.dbg.CreateTarget('')
        self.dbg.SetSelectedTarget(self.target)
        tmp = os.environ['NOMAC_TMP']
        mods = [os.path.join(self.app, self.exe)]
        fw = os.path.join(self.app, 'Frameworks')
        mods += [os.path.join(fw, f, f[:-10]) for f in sorted(os.listdir(fw)) if f.endswith('.framework')] if os.path.isdir(fw) else []
        jobs = [(m, f'{tmp}/{i}.dSYM', subprocess.Popen(['dsymutil', m, '-o', f'{tmp}/{i}.dSYM'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)) for i, m in enumerate(mods) if os.path.isfile(m)]
        for m, d, p in jobs:
            p.wait()
            deep = f'{d}/Contents/Resources/DWARF/{os.path.basename(m)}'
            if os.path.isfile(deep):
                info = Dwarf(deep)
                if info.funcs:
                    self.info.append({'file': m, 'dsym': d, 'dwarf': info})
        if not self.info:
            raise RuntimeError('O app não tem informação de depuração.')

    def find(self):
        end = f'/Applications/{os.path.basename(self.app)}/{self.exe}'
        for _ in range(1500):
            best = None
            for pid in os.listdir('/proc'):
                if pid.isdigit():
                    try:
                        a = open(f'/proc/{pid}/cmdline', 'rb').read().split(b'\0')
                        if len(a) > 1 and any(x.decode(errors='replace') == os.environ['ISIM_DATA'] + end for x in a[1:]) and (not best or int(pid) > best):
                            best = int(pid)
                    except OSError:
                        pass
            if best:
                return best
            try:
                if self.asks.queue and self.asks.queue[0].get('m') == 'fim':
                    return None
            except IndexError:
                pass
            time.sleep(0.02)
        return None

    def place(self, pid):
        """Diz ao lldb onde o motor colocou o app: procura o começo do código dele na memória do processo."""
        regions = [(int(a, 16), int(b, 16)) for a, b in (l.split()[0].split('-') for l in open(f'/proc/{pid}/maps') if 'x' in l.split()[1] and not l.rstrip().endswith((']', '.so')))]
        for i in self.info:
            if 'head' not in i:
                t = self.probe.AddModule(i['file'], 'x86_64-apple-ios17.0-simulator', None).FindSection('__TEXT').FindSubSection('__text')
                d = t.GetSectionData(0, 64).uint8
                i['head'], i['va'], i['size'] = bytes(d[k] for k in range(64)), t.GetFileAddress(), t.GetByteSize()
        with open(f'/proc/{pid}/mem', 'rb', 0) as mem:
            for i in self.info:
                for a, b in regions:
                    if 'slide' in i or not i['size'] <= b - a <= i['size'] * 2 + (32 << 20):
                        continue
                    try:                           # o código começa perto do início da região
                        mem.seek(a)
                        k = mem.read(min(b - a, 1 << 20)).find(i['head'])
                    except OSError:
                        continue
                    if k >= 0:
                        i['slide'] = a + k - i['va']

    def attach(self):
        flag, self.pid = os.environ['ISIM_DATA'] + '/depurar-espera', self.find()
        if not self.pid:
            raise RuntimeError('O app não abriu.')
        for _ in range(100):                       # o app pode estar começando: espera o código dele entrar na memória
            self.place(self.pid)
            if 'slide' in self.info[0]:
                break
            time.sleep(0.02)
        else:
            raise RuntimeError('Não encontrei o código do app na memória.')
        err = lldb.SBError()
        self.process = self.target.AttachToProcessWithID(self.listener, self.pid, err)
        if err.Fail():
            raise RuntimeError(f'O Linux não deixou depurar o app ({err}).')
        self.settle()
        sig = self.process.GetUnixSignals()
        for i in range(sig.GetNumSignals()):
            n = sig.GetSignalAtIndex(i)
            stop = sig.GetSignalAsCString(n) in BAD
            sig.SetShouldStop(n, stop), sig.SetShouldNotify(n, stop), sig.SetShouldSuppress(n, False)
        for i in self.info:
            if 'slide' in i:                       # só depois de ligar: ao ligar, o lldb troca a lista de módulos
                i['mod'] = self.target.AddModule(i['file'], 'x86_64-apple-ios17.0-simulator', None, i['dsym'])
                self.target.SetModuleLoadAddress(i['mod'], i['slide'])
        s = self.info[0]['mod'].FindSymbol('nomac_ver')
        self.ver = s.GetStartAddress().GetLoadAddress(self.target) if s.IsValid() else None
        self.arrange()
        self.process.Continue()
        try:
            os.remove(flag)
        except OSError:
            pass

    def settle(self, seconds=5):
        ev, end = lldb.SBEvent(), time.time() + seconds
        while self.process.GetState() not in (lldb.eStateStopped, lldb.eStateExited, lldb.eStateCrashed) and time.time() < end:
            if not self.listener.GetNextEvent(ev):
                time.sleep(0.005)
        while self.listener.GetNextEvent(ev):
            pass

    def held(self, work):
        """Pontos só podem mudar com o app parado: para por um instante e segue."""
        going = self.process.GetState() == lldb.eStateRunning
        if going:
            self.process.Stop()
            self.settle()
        work()
        if going:
            self.process.Continue()

    def arrange(self):
        for b in self.set:
            self.target.BreakpointDelete(b)
        self.set, out = {}, []
        for p in self.points:
            ok, at = False, p['line']
            for line in range(p['line'], p['line'] + 9):      # linha sem código da pessoa: vale a próxima que tem
                b = self.target.BreakpointCreateByLocation(lldb.SBFileSpec(f"{self.root}/{p['file']}", False), line)
                for k in range(b.GetNumLocations()):
                    n = b.GetLocationAtIndex(k).GetAddress().GetLineEntry().GetLine()
                    if n:
                        ok, at = True, n
                    else:                          # trecho que o compilador criou sozinho
                        b.GetLocationAtIndex(k).SetEnabled(False)
                if ok:
                    self.set[b.GetID()] = p
                    break
                self.target.BreakpointDelete(b.GetID())
            out.append({**p, 'ok': ok, 'at': at})
        say(e='pontos', pontos=out)

    def mine(self, f):
        e = f.GetLineEntry()
        d, n = e.GetFileSpec().GetDirectory(), e.GetFileSpec().GetFilename()
        full = f'{d}/{n}' if d and n else ''
        return full[len(self.root) + 1:] if e.GetLine() and full.startswith(self.root + '/') and os.path.isfile(full) else None

    def frames(self, t):
        out = []
        for i in range(min(t.GetNumFrames(), 60)):
            f = t.GetFrameAtIndex(i)
            file = self.mine(f)
            out.append({'id': i, 'name': tidy(f.GetDisplayFunctionName() or '') if file else '(sistema)', 'file': file, 'line': f.GetLineEntry().GetLine() if file else None})
        while out and not out[-1]['file']:
            out.pop()
        return out

    # ---- valores ----
    def read_var(self, i, name, path=''):
        f = self.thread.GetFrameAtIndex(i)
        pc = f.GetPC() - (1 if i else 0)
        info = next((x for x in self.info if 'slide' in x and x['mod'] == f.GetModule()), None)
        if not info or not self.ver:
            return None
        v = next((v for v in info['dwarf'].visible(pc - info['slide'], f.GetLineEntry().GetLine()) if v['n'] == name), None)
        if not v:
            return None
        kind = info['dwarf'].mangled(v.get('t'))
        if not kind:
            c = f.FindVariable(name)
            return {'t': c.GetTypeName() or '', 'v': c.GetSummary() or c.GetValue() or ''} if c.GetSummary() or c.GetValue() else None
        at = self.where(f, v, pc - info['slide'])
        return at and self.call(f, at, kind, path)

    def where(self, f, v, pc):
        loc = v['loc'] if isinstance(v['loc'], str) else next((x[2] for x in v['loc'] if x[0] <= pc < x[1] and x[2]), '')
        at = None
        for op in loc.split(', '):
            m = re.match(r'(DW_OP_\w+)(?: (.*))?', op)
            if not m:
                return None
            name, arg = m[1], (m[2] or '').split()
            if name == 'DW_OP_fbreg':
                at = f.FindRegister('rbp').GetValueAsUnsigned() + int(arg[0])
            elif re.match(r'DW_OP_breg\d+$', name):
                at = f.FindRegister(arg[0].split('+')[0].split('-')[0].lower()).GetValueAsUnsigned() + int(re.search(r'[+-]\d+$', arg[0])[0] if re.search(r'[+-]\d+$', arg[0]) else 0)
            elif name == 'DW_OP_deref' and at is not None:
                e = lldb.SBError()
                at = self.process.ReadPointerFromMemory(at, e)
                if e.Fail():
                    return None
            elif name == 'DW_OP_plus_uconst' and at is not None:
                at += int(arg[0], 16)
            else:                                  # formas mais raras (funções assíncronas): o lldb sabe calcular
                a = f.FindVariable(v['n']).GetLoadAddress()
                return a if a != lldb.LLDB_INVALID_ADDRESS else None
        return at if at and at < 1 << 47 else None

    def call(self, f, at, kind, path):
        o = lldb.SBExpressionOptions()
        o.SetLanguage(lldb.eLanguageTypeC), o.SetTimeoutInMicroSeconds(2000000), o.SetTryAllThreads(True), o.SetIgnoreBreakpoints(True), o.SetUnwindOnError(True)
        q = lambda s: json.dumps(s, ensure_ascii=True).replace('$', '\\x24') if s.isascii() else '"' + ''.join('\\%03o' % b for b in s.encode()) + '"'
        r = f.EvaluateExpression(f'((char*(*)(unsigned long, const char*, const char*)){self.ver}UL)({at}UL, {q(kind)}, {q(path)})', o)
        e = lldb.SBError()
        text = self.process.ReadCStringFromMemory(r.GetValueAsUnsigned(), 1 << 20, e) if r.GetError().Success() and r.GetValueAsUnsigned() else None
        self.thread = self.process.GetThreadByID(self.thread.GetThreadID())
        d = json.loads(text) if text else None
        return None if not d or d.get('erro') else d

    def names(self, i):
        f = self.thread.GetFrameAtIndex(i)
        info = next((x for x in self.info if 'slide' in x and x['mod'] == f.GetModule()), None)
        return [v['n'] for v in info['dwarf'].visible(f.GetPC() - (1 if i else 0) - info['slide'], f.GetLineEntry().GetLine()) if not v['n'].startswith('$')] if info else []

    def vars(self, i):
        out = []
        for n in self.names(i):
            d = self.read_var(i, n)
            out.append({'name': n, 'value': d['v'] if d else '(indisponível)', 'type': d['t'] if d else '', 'ref': f'{i}|{n}|' if d and d.get('m') else None})
        return sorted(out, key=lambda v: v['name'] == 'self')

    def expand(self, ref):
        i, n, path = ref.split('|', 2)
        d = self.read_var(int(i), n, path) or {}
        join = lambda p, c: p + c if c.startswith('[') or not p else f'{p}.{c}'
        return [{'name': c['n'], 'value': c['v'], 'type': c['t'], 'ref': f"{i}|{n}|{join(path, c['n'])}" if c['m'] else None} for c in d.get('c', [])]

    def value(self, i, text):
        text = text.strip()
        m = re.fullmatch(r'(`?[^\W\d]\w*`?)((?:\??\.\w+|\??\[[^\]]*\])*)', text)
        if not m:
            return None
        n, path = m[1].strip('`'), m[2].replace('?', '').lstrip('.')
        if n not in self.names(i) and 'self' in self.names(i):       # "total" quer dizer "self.total"
            n, path = 'self', (m[1] + m[2]).replace('?', '')
        d = self.read_var(i, n, path)
        return d and {'value': d['v'], 'type': d['t'], 'ref': f'{i}|{n}|{path}' if d.get('m') else None}

    def compare(self, i, text):
        m = re.fullmatch(r'\s*(.+?)\s*(==|!=|<=|>=|<|>)\s*(.+?)\s*', text)
        if not m:
            d = self.value(i, text.lstrip('! '))
            return None if not d or d['value'] not in ('true', 'false') else (d['value'] == 'true') != text.strip().startswith('!')
        sides = []
        for s in (m[1], m[3]):
            if not re.fullmatch(r'-?\d+(\.\d+)?|".*"|true|false|nil', s):
                d = self.value(i, s)
                if not d:
                    return None
                s = d['value']
            sides.append(s)
        a, b = sides
        try:
            a, b = float(a), float(b)
        except ValueError:
            pass
        return {'==': a == b, '!=': a != b, '<': a < b, '>': a > b, '<=': a <= b, '>=': a >= b}[m[2]]

    def evaluate(self, i, text):
        d = self.value(i, text)
        if d:
            return d
        r = self.compare(i, text) if re.search(r'[=<>!]', text) else None
        return {'value': str(r).lower(), 'type': 'Bool', 'ref': None} if r is not None else {'error': 'Em Swift dá para ver variáveis, campos (pessoa.nome, itens[0]) e comparações (total > 3).'}

    # ---- andar ----
    def stopped(self):
        p = self.process
        t = next((t for t in p if t.GetStopReason() in (lldb.eStopReasonBreakpoint, lldb.eStopReasonException, lldb.eStopReasonSignal)), None) or next((t for t in p if t.GetStopReason() == lldb.eStopReasonPlanComplete), None)
        if not t:
            if self.why != 'pausar':
                return p.Continue()
            t = p.GetThreadAtIndex(0)
        self.thread, kind, text = t, 'passo', None
        p.SetSelectedThread(t)
        why = t.GetStopReason()
        if why == lldb.eStopReasonBreakpoint:
            kind, hits = 'ponto', [self.set.get(t.GetStopReasonDataAtIndex(k)) for k in range(0, t.GetStopReasonDataCount(), 2)]
            hits = [h for h in hits if h]
            if hits and all(h.get('when') for h in hits):
                try:
                    good = [self.compare(0, h['when']) for h in hits]
                except TypeError:
                    good = [None]
                if not any(g or g is None for g in good):      # condição que não dá para calcular: melhor parar do que esconder
                    self.why = None
                    return p.Continue()
                t = self.thread
        elif why == lldb.eStopReasonSignal and self.why != 'pausar':
            name = p.GetUnixSignals().GetSignalAsCString(t.GetStopReasonDataAtIndex(0))
            if name not in BAD:
                return p.Continue()
            kind, text = 'erro', {'SIGILL': 'O app parou em um erro do Swift (por exemplo: valor nil, índice fora da lista ou conta que passou do limite).', 'SIGTRAP': 'O app parou em um erro do Swift.', 'SIGABRT': 'O app se encerrou por um erro.'}.get(name, f'O app tentou usar memória inválida ({name}).')
        frames = self.frames(t)
        if self.step > 0 and kind == 'passo' and not (frames and frames[0]['file']):
            self.step -= 1
            return t.StepOut() if frames and self.step else p.Continue()
        self.step, self.why = 0, None
        if kind == 'erro' and frames and not frames[0]['file']:      # mostra a linha da pessoa que levou ao erro
            frames = [f for f in frames if f['file']]
        say(e='parado', reason=kind, text=text, frames=frames or [{'id': 0, 'name': '(sistema)', 'file': None, 'line': None}])

    def go(self, what):
        p, t = self.process, self.thread
        self.why = None
        if what == 'pausar':
            self.why = 'pausar'
            p.SendAsyncInterrupt()
            return
        if p.GetState() != lldb.eStateStopped:
            raise RuntimeError('O app não está parado.')
        self.step = 0 if what == 'seguir' else 12
        if what == 'seguir':
            p.Continue()
        elif what == 'passar':
            t.StepOver()
        elif what == 'entrar':
            t.StepInto()
        else:
            t.StepOut()
        if what == 'seguir':
            say(e='rodando')

    def handle(self, q):
        m, a = q['m'], q.get('a')
        if m == 'pontos':
            self.points = a
            if self.process:
                self.held(self.arrange)
            return True
        if m == 'ir':
            return self.go(a)
        if m == 'vars':
            return self.vars(a)
        if m == 'abrir':
            return self.expand(a)
        if m == 'calcular':
            return self.evaluate(a[0], a[1])
        return None

    def answer(self, q):
        try:
            say(id=q.get('id'), r=self.handle(q))
        except Exception as e:
            say(id=q.get('id'), erro=str(e))

    def run(self):
        self.prepare()
        say(e='pronto')
        while True:                                # os pontos chegam antes de o app abrir
            q = self.asks.get()
            if q['m'] == 'fim':
                return
            if q['m'] == 'ligar':
                break
            self.answer(q)
        self.attach()
        say(id=q.get('id'), r=True)
        ev = lldb.SBEvent()
        while True:
            busy = False
            while self.listener.GetNextEvent(ev):
                busy = True
                if not lldb.SBProcess.EventIsProcessEvent(ev) or lldb.SBProcess.GetRestartedFromEvent(ev):
                    continue
                st = lldb.SBProcess.GetStateFromEvent(ev)
                if st in (lldb.eStateExited, lldb.eStateDetached, lldb.eStateCrashed) and self.process.GetState() != lldb.eStateStopped:
                    return
                if st == lldb.eStateStopped and self.process.GetState() == lldb.eStateStopped:
                    self.stopped()
            try:
                q = self.asks.get(timeout=0.005 if busy else 0.02)
            except queue.Empty:
                continue
            if q['m'] == 'fim':
                return
            self.answer(q)

    def end(self):
        if self.process and self.process.GetState() not in (lldb.eStateExited, lldb.eStateDetached):
            if self.process.GetState() == lldb.eStateRunning:
                self.process.Stop()
                self.settle()
            for b in self.set:
                self.target.BreakpointDelete(b)
            self.process.Detach()


def start(dbg, app, exe, root):
    d = Debugger(dbg, app, exe, root)
    try:
        d.run()
    except Exception as e:
        say(e='erro', texto=str(e))
    finally:
        try:
            d.end()
        finally:
            try:
                os.remove(os.environ['ISIM_DATA'] + '/depurar-espera')
            except OSError:
                pass
            say(e='fim')
            OUT.flush()
            os._exit(0)
