#!/usr/bin/env python3
"""Ajusta o projeto Android que o Capacitor acabou de criar (roda no GitHub Actions, depois de "npx cap add android").
 - ícone do aplicativo = a logo branca da DTCar sobre o azul do app #2f6fb5 (app/icone.png; pedido do Danilo em 16/11/2026)
 - versão do aplicativo (nome = app/package.json, código = número da execução)
 - sem cópia de segurança automática do Android (o app guarda um acesso no cofre do aparelho)
 - chave fixa de assinatura (só se APK_KEYSTORE_ARQUIVO e APK_KEY_ALIAS existirem; senão fica o APK de depuração)
Uso: python3 app/preparar_android.py <numero_da_execucao>"""
import json, os, re, shutil, sys
from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
RES = os.path.join(AQUI, 'android', 'app', 'src', 'main', 'res')
GRADLE = os.path.join(AQUI, 'android', 'app', 'build.gradle')
MANIFESTO = os.path.join(AQUI, 'android', 'app', 'src', 'main', 'AndroidManifest.xml')
TAMANHOS = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}


def icones():
    base = Image.open(os.path.join(AQUI, 'icone.png')).convert('RGBA')
    # o ícone adaptativo do modelo é trocado por ícones comuns com o desenho da DTCar
    adaptativo = os.path.join(RES, 'mipmap-anydpi-v26')
    if os.path.isdir(adaptativo):
        shutil.rmtree(adaptativo)
    for dens, lado in TAMANHOS.items():
        pasta = os.path.join(RES, 'mipmap-' + dens)
        os.makedirs(pasta, exist_ok=True)
        im = base.resize((lado, lado), Image.LANCZOS)
        for nome in ('ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png'):
            im.save(os.path.join(pasta, nome))


def versao(codigo):
    nome = json.load(open(os.path.join(AQUI, 'package.json')))['version']
    g = open(GRADLE).read()
    g, n1 = re.subn(r'versionCode\s+\d+', 'versionCode ' + str(codigo), g, count=1)
    g, n2 = re.subn(r'versionName\s+"[^"]*"', 'versionName "' + nome + '"', g, count=1)
    if n1 != 1 or n2 != 1:
        sys.exit('Não achei versionCode/versionName no build.gradle')
    open(GRADLE, 'w').write(g)


def manifesto():
    m = open(MANIFESTO).read()
    if 'android:allowBackup="true"' in m:
        m = m.replace('android:allowBackup="true"', 'android:allowBackup="false"')
    else:
        sys.exit('Não achei allowBackup no AndroidManifest.xml')
    if 'android.permission.INTERNET' not in m:
        sys.exit('O app precisa da permissão de internet')
    open(MANIFESTO, 'w').write(m)


def assinatura():
    """Chave fixa: só mexe quando APK_KEYSTORE_ARQUIVO e APK_KEY_ALIAS existem (o workflow os define quando os segredos existem).
    Cria signingConfigs.release no build.gradle e liga no buildType release (sem minificar). As SENHAS não são escritas
    no arquivo: o gradle as lê das variáveis de ambiente APK_KEYSTORE_SENHA e APK_KEY_SENHA na hora de assinar."""
    arquivo = os.environ.get('APK_KEYSTORE_ARQUIVO')
    alias = os.environ.get('APK_KEY_ALIAS')
    if not arquivo or not alias:
        print('Sem chave fixa: APK de depuração')
        return
    g = open(GRADLE).read()
    if 'signingConfigs' in g:
        sys.exit('O build.gradle já tem signingConfigs; ajuste o preparar_android.py')
    bloco = (
        '    signingConfigs {\n'
        '        release {\n'
        '            storeFile file(' + json.dumps(arquivo) + ')\n'
        '            storePassword System.getenv("APK_KEYSTORE_SENHA")\n'
        '            keyAlias ' + json.dumps(alias) + '\n'
        '            keyPassword System.getenv("APK_KEY_SENHA")\n'
        '        }\n'
        '    }\n')
    g, n1 = re.subn(r'(\n)(\s*)buildTypes\s*\{', lambda m: '\n' + bloco + m.group(1) + m.group(2) + 'buildTypes {', g, count=1)
    g, n2 = re.subn(r'(buildTypes\s*\{\s*release\s*\{)', r'\1\n            signingConfig signingConfigs.release', g, count=1)
    g, n3 = re.subn(r'minifyEnabled\s+true', 'minifyEnabled false', g)
    if n1 != 1 or n2 != 1:
        sys.exit('Não achei buildTypes { release { no build.gradle')
    open(GRADLE, 'w').write(g)
    print('Chave fixa configurada no build.gradle (release)')


if __name__ == '__main__':
    icones()
    versao(sys.argv[1] if len(sys.argv) > 1 else '1')
    manifesto()
    assinatura()
    print('Projeto Android ajustado')
