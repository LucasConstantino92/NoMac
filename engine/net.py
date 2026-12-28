"""Internet lenta do iPhone: as conexões dos apps passam por aqui (engine/net.c), com atraso e velocidade limitada."""
import asyncio, mmap, struct, threading

# modo para net.c, kbit/s que chegam, kbit/s que saem, segundos de atraso em cada sentido
MODOS = {'normal': (0, 0, 0, 0), 'lenta': (1, 780, 330, 0.1), 'pessima': (1, 240, 200, 0.4), 'sem': (2, 0, 0, 0)}


class Balde:
    """A velocidade é do aparelho inteiro, não de cada conexão."""
    def __init__(self):
        self.livre = 0

    async def passa(self, n, kbits):
        agora = asyncio.get_running_loop().time()
        self.livre = max(agora, self.livre) + n * 8 / (kbits * 1000)
        await asyncio.sleep(self.livre - agora)


class Rede:
    def __init__(self, arquivo):
        with open(arquivo, 'w+b') as f:
            f.write(bytes(12))
            f.flush()
            self.memoria = mmap.mmap(f.fileno(), 12)
        self.modo, self.vezes, self.porta, self.destinos = 'normal', 0, 0, {}

    def muda(self, modo):
        if modo not in MODOS or modo == self.modo:
            return
        if MODOS[modo][0] == 1 and not self.porta:
            pronto = threading.Event()
            threading.Thread(target=lambda: asyncio.run(self.serve(pronto)), daemon=True).start()
            pronto.wait(3)
        self.modo = modo
        self.vezes += 1
        self.memoria[:8] = struct.pack('=II', MODOS[modo][0], self.porta)
        self.memoria[8:12] = struct.pack('=I', self.vezes)

    async def serve(self, pronto):
        rede = self

        class Aviso(asyncio.DatagramProtocol):
            def datagram_received(self, dados, de):
                minha, ip, porta = dados.decode().split()
                rede.destinos[int(minha)] = (ip, int(porta))

        self.chega, self.sai = Balde(), Balde()
        servidor = await asyncio.start_server(self.conexao, '127.0.0.1', 0)
        porta = servidor.sockets[0].getsockname()[1]
        await asyncio.get_running_loop().create_datagram_endpoint(Aviso, local_addr=('127.0.0.1', porta))
        self.porta = porta
        pronto.set()
        await servidor.serve_forever()

    async def conexao(self, r, w):
        minha = w.get_extra_info('peername')[1]
        for _ in range(100):      # o aviso e a conexão chegam por caminhos diferentes
            if minha in self.destinos:
                break
            await asyncio.sleep(0.01)
        destino = self.destinos.pop(minha, None)
        try:
            if not destino:
                return
            await asyncio.sleep(MODOS[self.modo][3] * 2)      # ida e volta para abrir a conexão
            r2, w2 = await asyncio.wait_for(asyncio.open_connection(*destino), 30)
            await asyncio.gather(self.cano(r, w2, self.sai, 2), self.cano(r2, w, self.chega, 1))
        except (OSError, asyncio.TimeoutError):
            pass
        finally:
            w.close()

    async def cano(self, r, w, balde, qual):
        fila, laco = asyncio.Queue(64), asyncio.get_running_loop()

        async def le():
            try:
                while dados := await r.read(4096):
                    await balde.passa(len(dados), MODOS[self.modo][qual] or 1e6)
                    await fila.put((laco.time() + MODOS[self.modo][3], dados))
            except OSError:
                pass
            await fila.put((0, b''))

        leitura = asyncio.create_task(le())
        try:
            while True:
                quando, dados = await fila.get()
                if not dados:
                    break
                await asyncio.sleep(max(0, quando - laco.time()))
                w.write(dados)
                await w.drain()
        except OSError:
            pass
        finally:
            leitura.cancel()
            w.close()
