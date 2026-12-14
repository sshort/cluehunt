# Draws the parcel puzzle's how-to pictures (parcel-*.svg) from the real print files. The pictures
# belong to the Christmas hunt's guide, which lives in the sibling hunts repo (cluehunt-hunts).
# Run from anywhere: python3 scripts/parcel-pictures.py <app repo root> [output folder]
# The output folder defaults to <app repo root>/../cluehunt-hunts/christmas-table/guides/img.
import os, re, sys
root = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else f'{root}/../cluehunt-hunts/christmas-table/guides/img'
os.makedirs(OUT, exist_ok=True)
P = f'{root}/public/printables/christmas-present'
def inner(name):
    s = open(f'{P}/{name}').read()
    return s[s.index('>', s.index('<svg')) + 1:s.rindex('</svg>')]
SYMBOL = inner('christmas-present-insert-back.svg')
LETTERS = inner('christmas-present-insert-holly.svg')
SEAL_X = {'holly': 10, 'bell': 23, 'mitten': 37, 'snowflake': 50}

INK, RED, MUTED, PAPER, HL = '#1F2A24', '#cc3333', '#6b7670', '#fdf8ec', '#2F6B4F'
FONT = "font-family='Arial,Helvetica,sans-serif'"
def svg(w, h, body, title):
    return f"""<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {w} {h}' width='{w*3}' height='{h*3}' role='img' aria-label='{title}'>
<title>{title}</title>
<rect width='{w}' height='{h}' fill='#ffffff'/>
<defs><marker id='arr' viewBox='0 0 10 10' refX='8' refY='5' markerWidth='5' markerHeight='5' orient='auto-start-reverse'><path d='M0 0L10 5L0 10Z' fill='{INK}'/></marker></defs>
{body}
</svg>
"""
def text(x, y, s, size=5, anchor='middle', weight='normal', fill=INK):
    return f"<text x='{x}' y='{y}' {FONT} font-size='{size}' text-anchor='{anchor}' font-weight='{weight}' fill='{fill}'>{s}</text>"
def card(x, y, content):
    return f"<svg x='{x}' y='{y}' width='60' height='100' viewBox='0 0 60 100'>{content}</svg>"
# The four square windows' top-left corners, from the wrapper's cut file.
NET = open(f'{P}/christmas-present-net.svg').read()
WINDOWS = [(int(x), int(y)) for x, y, r in re.findall(r'M(\d+) (\d+)H(\d+)V\d+H\d+Z', NET) if int(r) - int(x) == 12]
def wrapper(dx, dy, labels=True, insert=None):
    out = [f"<g transform='translate({dx} {dy})'>",
           f"<path d='M25 0H125V100H150V200H125V225H25V200H0V100H25Z' fill='{PAPER}' stroke='{INK}' stroke-width='0.6'/>"]
    if insert:
        out.append(insert)
    else:
        for x, y in WINDOWS:
            out.append(f"<rect x='{x}' y='{y}' width='12' height='12' fill='#ffffff' stroke='{INK}' stroke-width='0.5'/>")
        out.append(f"<circle cx='75' cy='108' r='4' fill='#ffffff' stroke='{INK}' stroke-width='0.5'/>")
    out.append(f"<path d='M25 100H125 M25 200H125 M25 100V200 M125 100V200 M75 94V100' stroke='{RED}' stroke-width='0.6' stroke-dasharray='2 1.2' fill='none'/>")
    if labels:
        out += [text(75, 50, 'top flap', 6, fill=MUTED), text(75, 215, 'bottom flap', 6, fill=MUTED),
                f"<g transform='translate(12.5 150) rotate(-90)'>{text(0, 2, 'left flap', 6, fill=MUTED)}</g>",
                f"<g transform='translate(137.5 150) rotate(90)'>{text(0, 2, 'right flap', 6, fill=MUTED)}</g>"]
    out.append('</g>')
    return '\n'.join(out)

# 1. What you print and cut
body = [text(180, 12, 'What you make: the wrapper, then one insert card per team', 8, weight='bold'),
        wrapper(10, 30),
        f"<path d='M150 120L91 136' stroke='{INK}' stroke-width='0.4' marker-end='url(#arr)'/>", text(152, 121, 'round window', 5, 'start'),
        f"<path d='M50 176L73 189' stroke='{INK}' stroke-width='0.4' marker-end='url(#arr)'/>", text(48, 175, 'four', 5, 'end'), text(48, 181, 'windows', 5, 'end'),
        f"<path d='M50 115L83 126' stroke='{INK}' stroke-width='0.4' marker-end='url(#arr)'/>", text(48, 116, 'tick', 5, 'end'),
        f"<path d='M185 225H197' stroke='{RED}' stroke-width='0.6' stroke-dasharray='2 1.2'/>", text(200, 227, 'red: score (fold) lines', 5, 'start'),
        f"<path d='M185 234H197' stroke='{INK}' stroke-width='0.6'/>", text(200, 236, 'black: cut', 5, 'start'),
        text(85, 268, 'Parcel wrapper (cut and score) · 150 × 225 mm', 5.5, weight='bold'),
        card(185, 70, SYMBOL), text(215, 180, 'Insert card: symbol side', 5.5, weight='bold'), text(215, 187, 'the same for every team', 5, fill=MUTED),
        card(265, 70, LETTERS), text(295, 180, 'Insert card: letter side', 5.5, weight='bold'), text(295, 187, 'one per team (Team A: holly)', 5, fill=MUTED),
        text(255, 205, 'Print both at 100%: 60 × 100 mm', 5, fill=MUTED)]
open(f'{OUT}/parcel-1-pieces.svg', 'w').write(svg(340, 275, '\n'.join(body), 'The parcel wrapper and the two sides of an insert card'))

# 2. Make each team's insert card
stack = (f"<g transform='translate(222 44)'><rect x='4' y='-4' width='60' height='100' fill='{PAPER}' stroke='{INK}' stroke-width='0.5'/>"
         + text(34, -6, '', 4) + "</g>" + card(222, 44, SYMBOL))
body = [text(160, 12, 'Make each team’s insert card: glue the two sides back to back', 8, weight='bold'),
        card(10, 40, SYMBOL), text(40, 150, 'symbol side', 5),
        text(87, 92, '+', 14, weight='bold'),
        card(105, 40, LETTERS), text(135, 150, 'Team A’s letter side', 5), text(135, 157, '(the holly one)', 5, fill=MUTED),
        f"<path d='M172 90H212' stroke='{INK}' stroke-width='0.8' marker-end='url(#arr)'/>",
        text(192, 80, 'glue the plain', 5), text(192, 86, 'backs together', 5), stack,
        text(255, 156, 'Team A’s insert card', 5.5, weight='bold'),
        text(255, 163, 'top edges level, both printed sides out', 5, fill=MUTED),
        text(160, 182, 'Make one for each team, each with its own letter side. Hand it to the team symbol side up: the letters stay hidden.', 5, fill=MUTED)]
open(f'{OUT}/parcel-2-insert.svg', 'w').write(svg(320, 190, '\n'.join(body), 'Glue a team’s letter side behind a symbol side to make its insert card'))

# 3. Line up the team's symbol
x0 = 75 - SEAL_X['holly']
placed = (f"<rect x='25' y='100' width='100' height='100' fill='{PAPER}'/>"
          f"<g opacity='0.95'>{card(x0, 100, SYMBOL)}</g>"
          f"<circle cx='75' cy='106' r='7' fill='none' stroke='{HL}' stroke-width='1.2'/>")
body = [text(185, 12, 'Players: lay the insert card letters-down, their symbol under the tick', 8, weight='bold'),
        wrapper(10, 30, labels=True, insert=placed),
        f"<path d='M172 110L95 134' stroke='{HL}' stroke-width='0.5' marker-end='url(#arr)'/>",
        text(174, 104, 'Team A’s holly sits right under the tick,', 5, 'start'),
        text(174, 111, 'on the round window', 5, 'start'),
        f"<path d='M172 128L118 129' stroke='{INK}' stroke-width='0.5' marker-end='url(#arr)'/>",
        text(174, 130, 'top edge against the top fold line', 5, 'start'),
        text(174, 150, 'Each team slides the card sideways until', 5, 'start'),
        text(174, 157, 'its own symbol is under the tick: Team B’s bell,', 5, 'start'),
        text(174, 164, 'Team C’s mitten, Team D’s snowflake.', 5, 'start'),
        text(174, 178, 'A wrong symbol still shows a real word', 5, 'start', fill=MUTED),
        text(174, 185, '(STOCKING, SNOWBALL or REINDEER), but not', 5, 'start', fill=MUTED),
        text(174, 192, 'the answer.', 5, 'start', fill=MUTED)]
open(f'{OUT}/parcel-3-line-up.svg', 'w').write(svg(370, 265, '\n'.join(body), 'Line the team’s symbol up with the tick'))

# 4. Fold, turn over, read
LET = ['EN', 'VE', 'LO', 'PE']
back = [f"<g transform='translate(190 40)'><rect width='100' height='100' fill='{PAPER}' stroke='{INK}' stroke-width='0.6'/>"]
for (x, y), pair in zip(WINDOWS, LET):
    bx = 150 - x - 12 - 25  # the parcel turned over: left and right swap
    back.append(f"<rect x='{bx}' y='{y-100}' width='12' height='12' fill='#ffffff' stroke='{INK}' stroke-width='0.5'/>")
    back.append(text(bx + 6, y - 100 + 7.6, pair, 5.2, weight='bold'))
back.append('</g>')
folds = [wrapper(10, 30, labels=False),
         f"<path d='M14 150H40' stroke='{HL}' stroke-width='1' marker-end='url(#arr)'/>", f"<path d='M156 150H130' stroke='{HL}' stroke-width='1' marker-end='url(#arr)'/>",
         text(20, 145, '1', 7, weight='bold', fill=HL), text(150, 145, '1', 7, weight='bold', fill=HL),
         f"<path d='M85 248V222' stroke='{HL}' stroke-width='1' marker-end='url(#arr)'/>", text(92, 244, '2', 7, weight='bold', fill=HL),
         f"<path d='M85 36V60' stroke='{HL}' stroke-width='1' marker-end='url(#arr)'/>", text(92, 44, '3', 7, weight='bold', fill=HL),
         text(85, 268, '1 side flaps in · 2 bottom flap up · 3 top flap down, then a sticker', 5)]
body = [text(170, 12, 'Fold it closed, turn it over and read the windows top to bottom', 8, weight='bold'),
        *folds, f"<path d='M168 150H186' stroke='{INK}' stroke-width='0.8' marker-end='url(#arr)'/>", text(177, 145, 'turn over', 4.5),
        *back, text(240, 155, 'Team A reads EN · VE · LO · PE', 5.5, weight='bold'), text(240, 163, '= ENVELOPE, the answer', 5.5, weight='bold', fill=HL)]
open(f'{OUT}/parcel-4-fold-read.svg', 'w').write(svg(310, 275, '\n'.join(body), 'Fold the parcel, turn it over and read ENVELOPE'))
