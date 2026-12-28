"""A posição do iPhone na mão: inclinado, girado, sacudido. Os apps leem deste arquivo pela CoreMotion (engine/motion/)."""
import math, mmap, os, struct, subprocess, threading, time

PASSO, SUAVE = 0.01, 0.06      # segundos entre leituras / para chegar à posição pedida


def vezes(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz)


def posicao(frente, girar, lado):
    """Graus a partir do iPhone em pé: frente (90 = deitado na mesa, tela para cima), girar (em volta do próprio comprimento) e lado (como um volante, positivo à direita)."""
    x, y, z = (math.radians(v) / 2 for v in (90 - frente, girar, -lado))
    return vezes(vezes((math.sin(x), 0, 0, math.cos(x)), (0, math.sin(y), 0, math.cos(y))), (0, 0, math.sin(z), math.cos(z)))


class Movimento:
    def __init__(self, arquivo):
        fd = os.open(arquivo, os.O_RDWR | os.O_CREAT, 0o600)
        os.ftruncate(fd, 88)
        self.mapa = mmap.mmap(fd, 88)
        os.close(fd)
        self.vez, self.q, self.quer, self.sacode = 0, posicao(0, 0, 0), posicao(0, 0, 0), 0
        self.muda_algo = threading.Event()
        self.grava((0, 0, 0), (0, 0, 0))
        threading.Thread(target=self.anda, daemon=True).start()

    def grava(self, giro, forca):
        struct.pack_into('d', self.mapa, 0, self.vez + 1)
        struct.pack_into('10d', self.mapa, 8, *self.q, *giro, *forca)
        self.vez += 2
        struct.pack_into('d', self.mapa, 0, self.vez)

    def vai(self, frente=0, girar=0, lado=0):
        self.quer = posicao(frente, girar, lado)
        self.muda_algo.set()

    def sacudir(self):
        self.sacode = time.monotonic() + 0.7
        self.muda_algo.set()

    def anda(self):
        while True:
            self.muda_algo.wait()
            self.muda_algo.clear()
            antes = time.monotonic()
            while True:
                time.sleep(PASSO)
                agora = time.monotonic()
                dt, antes = agora - antes, agora
                falta = vezes((-self.q[0], -self.q[1], -self.q[2], self.q[3]), self.quer)      # o giro que falta, visto do aparelho
                if falta[3] < 0:
                    falta = tuple(-v for v in falta)
                seno = math.sqrt(sum(v * v for v in falta[:3]))
                angulo = 2 * math.atan2(seno, falta[3])
                sacode = agora < self.sacode
                if angulo < 1e-4 and not sacode:
                    self.q = self.quer
                    self.grava((0, 0, 0), (0, 0, 0))
                    break
                anda = angulo * (1 - math.exp(-dt / SUAVE))
                eixo = tuple(v / seno for v in falta[:3]) if seno > 1e-9 else (0, 0, 0)
                q = vezes(self.q, (*(v * math.sin(anda / 2) for v in eixo), math.cos(anda / 2)))
                n = math.sqrt(sum(v * v for v in q))
                self.q = tuple(v / n for v in q)
                onda = math.sin((self.sacode - agora) * 2 * math.pi * 5) if sacode else 0
                self.grava(tuple(v * anda / dt for v in eixo), (2.6 * onda, 0.5 * onda, 0.3 * onda))
