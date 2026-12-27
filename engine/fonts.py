"""As letras do iPhone em todos os pesos. O motor só traz a comum e finge o negrito: médio, seminegrito e leve saíam iguais
à comum. As de fonts/ são a mesma Adwaita Sans (licença OFL), uma por peso."""
import os
import shutil

AQUI = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts')
CASA = os.path.expanduser('~/.local/share/nomac/fontes')


def arruma():
    """Copia as letras para o Linux (ler do Windows é lento) e devolve o que o motor precisa no ambiente."""
    conf = CASA + '.conf'
    try:
        os.makedirs(CASA, exist_ok=True)
        for f in os.listdir(AQUI):
            de, para = os.path.join(AQUI, f), os.path.join(CASA, f)
            if f.endswith('.ttf') and not (os.path.isfile(para) and os.path.getsize(para) == os.path.getsize(de)):
                shutil.copyfile(de, para + '.novo')
                os.replace(para + '.novo', para)
        texto = f'<?xml version="1.0"?>\n<fontconfig><include ignore_missing="yes">/etc/fonts/fonts.conf</include><dir>{CASA}</dir></fontconfig>\n'
        if not os.path.isfile(conf) or open(conf).read() != texto:
            with open(conf + '.novo', 'w') as s:
                s.write(texto)
            os.replace(conf + '.novo', conf)
    except OSError:
        return {}
    return {'FONTCONFIG_FILE': conf}
