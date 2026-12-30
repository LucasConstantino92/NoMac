#!/usr/bin/env python3
"""metro.py PORTA : o app do iPhone pede o JavaScript em localhost:PORTA, aqui no Linux; este programa leva cada
conexão, pela entrada e saída, até o servidor que já está aberto no Windows (o "npx expo start" de quem usa).

Blocos nos dois sentidos: [conexão: 4 bytes][tipo: 1 byte][tamanho: 4 bytes][conteúdo]. Tipos: A abre, D dados, F fecha.
"""
import asyncio, struct, sys

CAB = struct.Struct('>IcI')


async def main(porta):
    laco, abertas, proximo = asyncio.get_running_loop(), {}, 0
    leitor = asyncio.StreamReader(limit=1 << 20)
    await laco.connect_read_pipe(lambda: asyncio.StreamReaderProtocol(leitor), sys.stdin.buffer)
    transporte, protocolo = await laco.connect_write_pipe(asyncio.streams.FlowControlMixin, sys.stdout.buffer)
    saida = asyncio.StreamWriter(transporte, protocolo, None, laco)

    async def manda(n, tipo, dados=b''):
        saida.write(CAB.pack(n, tipo, len(dados)) + dados)
        await saida.drain()

    async def conexao(r, w):
        nonlocal proximo
        proximo += 1
        n = proximo
        abertas[n] = w
        try:
            await manda(n, b'A')
            while dados := await r.read(65536):
                await manda(n, b'D', dados)
        except (ConnectionError, OSError):
            pass
        if abertas.pop(n, None):
            await manda(n, b'F')
        w.close()

    try:
        servidor = await asyncio.start_server(conexao, '127.0.0.1', porta)
    except OSError:
        print('NOMAC-OCUPADA', file=sys.stderr, flush=True)
        return
    print('NOMAC-VIVO', file=sys.stderr, flush=True)
    async with servidor:
        try:
            while True:
                n, tipo, tamanho = CAB.unpack(await leitor.readexactly(CAB.size))
                dados = await leitor.readexactly(tamanho) if tamanho else b''
                w = abertas.get(n)
                if not w:
                    continue
                if tipo == b'D':
                    w.write(dados)
                    try:
                        await asyncio.wait_for(w.drain(), 20)
                    except (ConnectionError, OSError, asyncio.TimeoutError):
                        abertas.pop(n, None)
                        w.close()
                else:
                    abertas.pop(n, None)
                    w.close()
        except asyncio.IncompleteReadError:      # o NoMac fechou
            pass


try:
    asyncio.run(asyncio.wait_for(main(int(sys.argv[1])), None))
except (KeyboardInterrupt, BrokenPipeError):
    pass
