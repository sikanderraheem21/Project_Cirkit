"""Cirkit master. All dimensions are in the coordinate space of m.c, the Core Graphics
program that drew the approved film (not in this repo)."""
import json, os, shutil, struct, subprocess, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PUBLIC = ROOT/'public/brand'
APP = ROOT/'app'
KIT = ROOT/'brand-exports'
INK, PAPER, LIME = '15181B', 'F3F4F1', 'C8F04A'
PALETTES = dict(light=(INK,PAPER,LIME), dark=(PAPER,INK,LIME),
                black=('000000','none','none'), white=('FFFFFF','none','none'))
SIZES = (16,24,32,48,64,96,128,144,152,180,192,256,384,512,1024,2048,4096)
LETTERS = [(140,1.32,.51,'i'),(176,1.46,.51,'r'),(360,1.68,.52,'i'),(399,1.81,.52,'t')]

def rounded(x,y,w,h,r):
    b,t = x+w,y+h
    a = r*(1-.5522847498307936)
    return ' '.join(str(round(n,7)) if isinstance(n,float) else n if isinstance(n,str) else str(n)
        for n in ['M',x+r,y,'L',b-r,y,'C',b-a,y,b,y+a,b,y+r,'L',b,t-r,
        'C',b,t-a,b-a,t,b-r,t,'L',x+r,t,'C',x+a,t,x,t-a,x,t-r,
        'L',x,y+r,'C',x,y+a,x+a,y,x+r,y,'Z'])

def master(theme):
    ink,sleeve,lime = PALETTES[theme]
    groups = [[] for _ in range(6)]
    def path(d,w=5.6,fill='none',group=0):
        groups[group].append(dict(d=d,weight=w,fill=fill,stroke=ink))
    mono = lime=='none'
    path('M 70 0 L 50 0 C 22.386 0 0 22.386 0 50 C 0 77.614 22.386 100 50 100 L 70 100'
         if mono else 'M 82 0 L 50 0 C 22.386 0 0 22.386 0 50 C 0 77.614 22.386 100 50 100 L 82 100')
    for y in (0,100):
        path(rounded(92 if mono else 86,y-3.8,16 if mono else 22,7.6,1.8),3.8,lime)
        path(rounded(70,y-7,22,14,4),3.8,sleeve)
    stem = 'M 0 -35 L 0 12 M 0 52 L 0 100' if mono else 'M 0 -35 L 0 100'
    path(stem+' M 0 63 L 66 0 M 26 38 L 58 88 C 63 96 66 100 73 100',group=1)
    for y in (0,100):
        path(rounded(-5,y-5,10,10,5),0,ink,1)
    path(rounded(-9,12,18,40,6),4,lime,1)
    for y in (19,27,39):
        path(rounded(-9,y,18,3.8,0),0,ink,1)
    for i,(_,_,_,ch) in enumerate(LETTERS,2):
        if ch=='i':
            path('M 0 0 L 0 100',group=i)
            path(rounded(-6,-34,12,12,4),3.8,lime,i)
        elif ch=='r':
            path('M 0 100 L 0 0 M 0 40 C 0 17 15 -1 40 0',group=i)
        else:
            path('M 8 -27 L 8 74 C 8 96 20 104 42 98 M -8 0 L 39 0',group=i)
    return groups

def state(n):
    u = min(n,360-n)/60
    def ease(start,duration):
        x = max(0,min(1,(u-start)/duration))
        return x**3*(10+x*(-15+6*x))
    p,q = ease(.78,1.22),ease(1.16,1.1)
    z = 3.15-.46*q
    positions = [(0,0,1),(108+148*p,0,1)]
    for x,start,length,_ in LETTERS:
        v = ease(start,length)
        positions.append((x,13*(1-v),v))
    return z,960-z*(87+74*p+53*q),540-z*34,positions

def paint(c):
    return c if c=='none' else '#'+c

def svg(theme,kind):
    moving = kind=='motion'
    frame = 180 if kind=='wordmark' else 0
    view = {'mark':'-10 -65 200 200','wordmark':'-10 -45 462 162','motion':'0 0 1920 1080'}[kind]
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}" fill="none" stroke-linecap="round" stroke-linejoin="round">']
    frames = [state(n) for n in range(361)]
    def group(values,op):
        vals = [' '.join(f'{x:.7g}' for x in row) for row in values]
        out.append(f'<g transform="{op}({vals[frame]})">')
        if moving and len(set(vals))>1:
            out.append(f'<animateTransform attributeName="transform" type="{op}" dur="6s" repeatCount="indefinite" values="{";".join(vals)}"/>')
    if moving:
        group([(x,y) for _,x,y,_ in frames],'translate')
        group([(z,) for z,*_ in frames],'scale')
    for i,paths in enumerate(master(theme)):
        positions = [s[3][i] for s in frames]
        if not moving and not positions[frame][2]: continue
        group([(x,y) for x,y,_ in positions],'translate')
        for a in paths:
            stroke = paint(a['stroke']) if a['weight'] else 'none'
            out.append(f'<path d="{a["d"]}" stroke="{stroke}" stroke-width="{a["weight"]}" fill="{paint(a["fill"])}">')
            if moving and i>=2:
                vals = ';'.join(f'{v:.7g}' for _,_,v in positions)
                out.append(f'<animate attributeName="opacity" dur="6s" repeatCount="indefinite" values="{vals}"/>')
            out.append('</path>')
        out.append('</g>')
    if moving: out.append('</g></g>')
    return '\n'.join(out+['</svg>'])

jobs = []
def draw(file,w,h,theme='light',kind='mark',bg=None,span=None,n=None):
    file.parent.mkdir(parents=True,exist_ok=True)
    z,dx,dy,positions = state(n if n is not None else 180 if kind=='wordmark' else 0)
    if n is None:
        z = w/(span or (200 if kind=='mark' else 462))
        dx,dy = w/2-z*(90 if kind=='mark' else 221),h/2-z*(35 if kind=='mark' else 36)
    shapes = []
    if bg:
        shapes.append(dict(d=rounded(-2000,-2000,4000,4000,0),weight=0,stroke=bg,fill=bg,x=0,y=0,alpha=1))
    for paths,(x,y,alpha) in zip(master(theme),positions):
        if alpha: shapes.extend(dict(a,x=x,y=y,alpha=alpha) for a in paths)
    jobs.append(json.dumps(dict(file=str(file),w=w,h=h,z=z,dx=dx,dy=dy,shapes=shapes)))

def render(tmp):
    subprocess.run(['/usr/bin/swift','-module-cache-path',os.getenv('CIRKIT_CACHE',str(tmp/'cache')),str(HERE/'render.swift')],
                   input='\n'.join(jobs),text=True,check=True)
    jobs.clear()

# FFmpeg CLI, libvpx and WebP encoder docs, 2026-12-24. Input rate precedes -i.
def ff(*args):
    subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-y',*map(str,args)],check=True)

def exact_loop(file):
    # Google WebP RIFF Container, 2026-12-24. ANMF stores uint24 millisecond delays.
    data = bytearray(file.read_bytes())
    pos, total, last = 12, 0, None
    while pos < len(data):
        length = int.from_bytes(data[pos+4:pos+8], 'little')
        if data[pos:pos+4] == b'ANMF':
            last = slice(pos+20,pos+23)
            delay = int.from_bytes(data[last], 'little')
            total += delay
        pos += 8 + length + length % 2
    if last is None or abs(total-6000) > 2:
        raise ValueError('Unexpected WebP timeline')
    data[last] = (delay+6000-total).to_bytes(3,'little')
    file.write_bytes(data)

def export(tmp):
    icons = PUBLIC/'icons'
    motion = KIT/'motion'
    motion.mkdir(parents=True,exist_ok=True)
    for theme in PALETTES:
        for kind in ('mark','wordmark','motion'):
            base = PUBLIC/kind
            base.mkdir(parents=True,exist_ok=True)
            target = base if theme in ('light','dark') else KIT/kind
            target.mkdir(parents=True,exist_ok=True)
            (target/f'{theme}.svg').write_text(svg(theme,kind))
            if kind=='motion': continue
            for w in SIZES if kind=='mark' else (256,512,1024,2048,4096):
                h = w if kind=='mark' else round(w*162/462)
                draw(KIT/kind/theme/f'{w}.png',w,h,theme,kind)
            draw(KIT/kind/f'{theme}.pdf',w,h,theme,kind)
    for w in (16,32,48,180,192,512):
        draw(icons/f'{w}.png',w,w,bg=PAPER,span=196 if w<50 else 232)
        if w in (192,512): draw(icons/f'maskable-{w}.png',w,w,bg=PAPER,span=300)
    draw(KIT/'profile.png',1080,1080,bg=PAPER,span=268)
    for name,h in [('opengraph',630),('twitter',600)]:
        draw(APP/f'{name}-image.png',1200,h,'light','wordmark',PAPER,624)
    for n in range(360):
        draw(tmp/f'{n:03}.png',1920,1080,n=n)
    render(tmp)
    for kind in ('mark','wordmark'):
        for theme in PALETTES:
            ff('-i',KIT/kind/theme/'4096.png','-c:v','libwebp','-lossless',1,KIT/kind/f'{theme}.webp')
    favicon = svg('light','mark').replace('>\n','>\n<rect x="-10" y="-65" width="200" height="200" fill="#F3F4F1"/>\n',1)
    (APP/'icon.svg').write_text(favicon)
    (icons/'favicon.svg').write_text(favicon)
    shutil.copyfile(icons/'180.png',APP/'apple-icon.png')
    header = struct.pack('<HHH',0,1,3)
    data = b''
    for w in (16,32,48):
        png = (icons/f'{w}.png').read_bytes()
        header += struct.pack('<BBBBHHII',w,w,0,0,1,32,len(png),54+len(data))
        data += png
    (APP/'favicon.ico').write_bytes(header+data)
    for n,name in [(0,'opening'),(180,'expanded')]:
        shutil.copyfile(tmp/f'{n:03}.png',motion/f'{name}.png')
    seq = ['-framerate',60,'-i',tmp/'%03d.png']
    vp9 = ['-c:v','libvpx-vp9','-b:v',0,'-crf',18,'-row-mt',1,'-threads',6,'-speed',4]
    ff(*seq,*vp9,'-pix_fmt','yuva420p','-auto-alt-ref',0,motion/'transparent.webm')
    ff('-i',HERE/'Cirkit.mp4',*vp9,'-vf','scale=1280:720','-crf',26,motion/'cirkit.webm')
    ff(*seq,'-vf','scale=960:540','-c:v','libwebp_anim','-lossless',1,'-loop',0,motion/'cirkit.webp')
    exact_loop(motion/'cirkit.webp')
    ff('-i',HERE/'Cirkit.mp4','-filter_complex',
       'fps=25,scale=640:360:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none','-loop',0,motion/'cirkit.gif')

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        export(Path(tmp))
