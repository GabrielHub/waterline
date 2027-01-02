"""Baked surface shaders, one per geology or timber. Each returns (colour, roughness, bump height in metres)."""
from core import CACHE


def cav(g):
    s, m, l = g.attr("cav", True).xyz(); return s, m, l


def seiryu(g, m):
    s, c, l = cav(g); P = g.P; vein = g.attr("vein"); tone = g.attr("tone")
    base = g.hsv(g.tri("seiryu-stone", .15), sat=.62, val=1.12)
    base = base * (1 + tone * .22) * g.mix((1, 1, 1), (.93, .92, .84), g.step(-.2, .6, g.noise(P, .06, 3, seed=3)))
    base = g.mix(base, (.42, .44, .46), g.step(.15, .6, s * -1) * .32)                 # abraded crests
    base = g.mix(base, base * (.42, .41, .36), g.step(.05, .55, c) * .75)               # pits hold silt
    base = g.mix(base, (.075, .072, .055), g.step(.25, .7, l + c * .4) * .5)
    calc = g.mix((.78, .77, .73), (.60, .57, .50), g.step(-.3, .7, g.noise(P, .012, 4, seed=8)))
    base = g.mix(base, calc, vein * (1 - g.step(.1, .6, c) * .5))
    h = g.tri("seiryu-stone", .15, data=True) * .0005 + g.tri("seiryu-stone", .047, data=True) * .00016 + g.noise(P, .0016, 4, .6) * .00004
    return base, g.mixf(.78, .55, vein) + g.noise(P, .004, 2) * .06, h


def dragon(g, m):
    s, c, l = cav(g); P = g.P; t, t2 = g.attr("tone"), g.attr("tone2")
    base = g.hsv(g.tri("dragon-stone", .11), h=.520, sat=.82, val=1.0)
    clay = g.mix((.235, .165, .098), (.150, .105, .068), g.step(-.4, .5, t2))                       # ochre to umber clay
    base = g.mix(base, clay, .38) * (1 + t * .28)
    base = g.mix(base, g.hsv(base, h=.485, sat=.55, val=.80), g.step(0, .7, g.noise(P, .045, 3, seed=5)) * .8)   # greyer bands
    base = g.mix(base, (.44, .345, .235), g.step(.10, .5, s * -1) * .5)                             # rubbed rims
    base = g.mix(base, base * (.36, .32, .28), g.step(.06, .55, c) * .85)
    base = g.mix(base, (.030, .024, .017), g.step(.22, .75, l + c * .3) * .7)
    h = g.tri("dragon-stone", .11, data=True) * .0004 + g.tri("dragon-stone", .035, data=True) * .00018 + g.noise(P, .0013, 4, .6) * .00008
    return base, .86 + g.noise(P, .004, 2) * .06, h


def lava(g, m):
    s, c, l = cav(g); P = g.P; t = g.attr("tone")
    base = g.hsv(g.tri("lava-rock", .09), h=.522, sat=.92, val=1.35); basalt = g.hsv(base, sat=.40, val=.72)
    base = g.mix(base, basalt, g.step(-.25, .45, t)); base = g.mix(base, (.16, .085, .060), g.step(.15, .8, g.noise(P, .03, 4, seed=4)) * .35)
    base = g.mix(base, base * 1.9 + (.010, .008, .007), g.step(.10, .55, s * -1) * .55); base = g.mix(base, base * (.30, .27, .27), g.step(.05, .5, c) * .85)
    h = g.tri("lava-rock", .045, data=True) * .00016 + g.noise(P, .0011, 4, .65) * .00012
    return base, .90, h


def slate(g, m):
    s, c, l = cav(g); L = g.vec(g.attr("lu"), g.attr("lv"), g.attr("lw")); P = g.P; r = g.attr("rnd"); t = g.attr("tone"); w = g.attr("lw")
    base = g.hsv(g.tri("slate", .13), sat=.75, val=1.40) * (1 + (r - .5) * .34 + t * .10)
    base = g.mix(base, g.hsv(base, h=.47, sat=1.5, val=.95), r * .5)                                  # some beds lean green-grey
    rust = g.step(.25, .75, g.noise(P, .030, 4, seed=r * 9)) * g.step(-.1, .6, g.noise(L, .004, 3, seed=2)); base = g.mix(base, (.20, .115, .055), rust * .55)
    bed = g.noise(g.vec(g.attr("lu") * .06, g.attr("lv") * .06, w), .0009, 3, seed=3); base = base * (1 + bed * .16)
    base = g.mix(base, base * 1.45 + .006, g.step(.12, .5, s * -1) * .5); base = g.mix(base, base * .33, g.step(.06, .5, c) * .85)
    h = g.tri("slate", .13, data=True) * .00028 + g.tri("slate", .05, data=True) * .00010 + g.noise(P, .0009, 3) * .00003
    return base, .60 + g.noise(P, .01, 3) * .08 + rust * .2, h


def pebbles(g, m):
    s, c, l = cav(g); L = g.attr("loc", True); r = g.attr("rnd"); P = g.P; N = g.N
    gran = g.hsv(g.tri("river-stone", .055, p=L), sat=.9, val=1.05)
    grey = g.mix((.115, .118, .120), (.185, .182, .172), g.step(-.5, .5, g.noise(L, .012, 5, seed=r * 30)))          # basalt and greywacke
    tan = g.mix((.42, .315, .205), (.30, .205, .125), g.step(-.5, .5, g.noise(L, .010, 5, seed=r * 50)))             # quartzite
    red = g.mix((.205, .108, .076), (.125, .066, .050), g.step(-.4, .5, g.noise(L, .008, 5, seed=r * 70)))           # red sandstone
    pale = g.mix((.56, .53, .47), (.44, .40, .34), g.step(-.4, .5, g.noise(L, .009, 5, seed=r * 90)))
    k = g.math("FRACT", r * 7.31); pick = lambda a, b: g.step(a, a + .001, k) * g.step(b + .001, b, k)
    base = g.mix(grey, gran, pick(.28, .52)); base = g.mix(base, tan, pick(.52, .72)); base = g.mix(base, red, pick(.72, .84)); base = g.mix(base, pale, pick(.84, 1.1))
    x, y, z = L.xyz(); d = x * .5 + y * .35 + z * .8 + g.noise(L, .02, 4, seed=r * 20) * .0030
    band = g.noise(g.vec(d, r * .3, 0.0), .0028, 3, .7); base = base * (1 + band * .34 * g.step(.40, .50, g.math("FRACT", r * 13.7)))
    plain = 1 - pick(.28, .52); base = g.mix(base, base * .50, g.step(.30, .58, g.noise(L, .0012, 3, .6, seed=11)) * plain * .55); base = g.mix(base, base * 1.55 + .018, g.step(.34, .60, g.noise(L, .0010, 3, .6, seed=12)) * plain * .50)      # mineral grains
    base = g.mix(base, base * (.70, .60, .46), g.step(.05, .7, g.noise(L, .022, 5, .6, seed=r * 60)) * .55); base = g.mix(base, base * 1.30 + .02, g.step(.42, .62, g.noise(L, .0042, 4, .7, seed=13)) * .45)                                          # iron stains, bruises from other stones
    v = g.math("ABSOLUTE", d - (g.math("FRACT", r * 5.1) - .5) * .02); vein = g.step(.0010, .0004, v + g.noise(L, .004, 4, .6, seed=14) * .0007) * g.step(.66, .70, g.math("FRACT", r * 3.3))
    base = g.mix(base, (.66, .63, .57), vein * .85); base = base * (1 + g.noise(L, .0011, 3, .7) * .20)
    base = g.mix(base, base * (.62, .58, .48), g.step(.15, .6, l + c * .5) * .7)
    return base, .60 + g.noise(P, .006, 3) * .09, g.noise(L, .0009, 4, .6) * .00006


def boulder(g, m):
    s, c, l = cav(g); P = g.P; t = g.attr("tone")
    base = g.hsv(g.tri("river-stone", .085), sat=.95, val=1.0) * (1 + t * .16); fine = g.tri("river-stone", .19); base = g.mix(base, fine, g.step(-.3, .5, g.noise(P, .04, 3)) * .5)
    base = g.mix(base, g.hsv(base, h=.49, sat=1.7, val=.92), g.step(-.1, .7, g.noise(P, .07, 4, seed=6)) * .7)      # iron-stained side
    x, y, z = P.xyz(); d = g.math("ABSOLUTE", x * .55 - y * .25 + z * .75 - .055 + g.noise(P, .06, 5, seed=3) * .008)
    vein = g.step(.0024, .0012, d + g.noise(P, .006, 3) * .0005); base = g.mix(base, (.60, .58, .53) * (1 + g.noise(P, .003, 3) * .2), vein * .9)
    base = g.mix(base, base * (.45, .43, .36), g.step(.08, .6, c + l * .5) * .8); base = g.mix(base, base * 1.25, g.step(.1, .5, s * -1) * .4)
    silt = g.step(.045, .0, z + g.noise(P, .03, 4, seed=8) * .02); base = g.mix(base, base * (.62, .62, .46), silt * .7)
    return base, .66 + g.noise(P, .008, 3) * .08, g.tri("river-stone", .085, data=True) * .00008 + g.noise(P, .001, 3) * .00004


def petrified(g, m):
    s, c, l = cav(g); P = g.P; r, a, t, k, q = [g.attr(n) for n in ("ring", "along", "tone", "rnd", "ang")]
    uv = g.vec(a / .15 + q * .05, r / .085 + (k - .5) * .12, 0); base = g.hsv(g.img("petrified-wood", uv), sat=.80, val=.92)
    x, y, z = P.xyz(); fib = g.noise(g.vec(q * .06, r, a * .05), .0011, 4, .6); base = base * (1 + fib * .17) * (1 + t * .18)
    ring = g.noise(g.vec(r, 0.0, a * .02), .0031, 3, .6); base = base * (1 + ring * .10 * g.step(-.3, .5, g.noise(P, .018, 2, seed=5)))
    base = g.mix(base, g.hsv(base, sat=.35, val=.75), g.step(.2, .8, g.noise(P, .05, 3, seed=2)) * .8)                # grey, chert-like zones
    base = g.mix(base, (.62, .565, .47), g.attr("crack") * g.step(-.1, .4, g.noise(P, .02, 3)) * .65)               # chalcedony in cracks
    base = g.mix(base, base * 1.35 + .012, g.step(.1, .5, s * -1) * .5); base = g.mix(base, base * (.34, .30, .27), g.step(.06, .5, c) * .85)
    return base, .56 + g.noise(P, .01, 3) * .1 - g.attr("crack") * .15, fib * .00008 + g.noise(P, .001, 3) * .00005


def sandstone(g, m):
    s, c, l = cav(g); P = g.P; b, t = g.attr("bed"), g.attr("tone"); x, y, z = P.xyz(); Q = g.vec(x, y, b)
    base = g.hsv(g.tri("sandstone", .16, p=Q), sat=.66, val=.88) * (1 + t * .14)
    band = g.noise(g.vec(x * .02, y * .02, b), .006, 4, .65, seed=2); base = g.mix(base, g.hsv(base, h=.478, sat=1.35, val=.72), g.step(.1, .7, band) * .75)
    base = g.mix(base, (.56, .47, .35), g.step(.15, .75, band * -1) * .5); base = base * (1 + g.noise(P, .0008, 2) * .16)
    base = g.mix(base, base * 1.25 + .01, g.step(.1, .5, s * -1) * .45); base = g.mix(base, base * (.40, .35, .29), g.step(.05, .55, c) * .8)
    base = g.mix(base, (.050, .040, .028), g.step(.3, .8, l + c * .3) * .5)
    return base, .90, g.tri("sandstone", .16, p=Q, data=True) * .00035 + g.noise(P, .0008, 3, .6) * .00010


def quartz(g, m):
    s, c, l = cav(g); P = g.P; w, r, t = g.attr("prism"), g.attr("rnd"), g.attr("tone"); on = g.step(.0, .015, w)
    veil = g.noise(P, .006, 5, .62, seed=r * 12); cloud = g.step(-.5, .7, veil + t * .4)
    milk = g.mix((.84, .835, .815), (.66, .665, .665), cloud); clear = g.mix((.20, .215, .215), (.46, .475, .47), cloud)       # clear tips read darker than the milky root
    cr = g.mix(milk, clear, g.step(.25, .85, w + (r - .5) * .4 + veil * .15)); fr = g.step(.94, 1.0, g.noise(P, .012, 2, dist=1.2, seed=r * 5, ridged=True)); pl = g.tri("milky-quartz", .055, p=P + g.vec(r * .3, r * .17, r * .23)); cr = cr * g.mix((1.0, 1.0, 1.0), g.hsv(pl, sat=.35, val=1.9), .30); cr = g.mix(cr, (.86, .86, .84), fr * .12)
    mat = g.hsv(g.tri("milky-quartz", .12), sat=.9, val=.98); cr = g.mix(cr, cr * (1.0, .93, .80), g.step(.2, .9, r) * .4); base = g.mix(mat, cr, on)
    iron = g.step(.10, .7, c * 1.1 + l * .7 + g.noise(P, .010, 4, seed=7) * .22) * g.step(.45, .0, w); base = g.mix(base, (.40, .215, .075), iron * .72)
    base = g.mix(base, base * (.55, .47, .38), g.step(.3, .9, l + c * .4) * .7)
    return base, g.mixf(.50, .12, on) + g.step(-.2, .8, g.noise(P, .008, 3, seed=9)) * .08 + iron * .35, g.noise(P, .0014, 3) * .00005 * (1 - on * .9)


def holey(g, m):
    s, c, l = cav(g); P = g.P; t, t2 = g.attr("tone"), g.attr("tone2")
    base = g.hsv(g.tri("holey-limestone", .16), sat=.95, val=.86) * (1 + t * .13)
    base = g.mix(base, g.hsv(base, h=.49, sat=1.9, val=.80), g.step(0, .7, t2 + c * .5) * .6); base = g.mix(base, (.30, .295, .275), g.step(.1, .8, g.noise(P, .05, 5, .6, seed=3)) * .40)
    base = g.mix(base, base * 1.12, g.step(.1, .5, s * -1) * .4); base = g.mix(base, base * (.55, .49, .39), g.step(.06, .6, c) * .8); base = g.mix(base, (.110, .092, .064), g.step(.2, .8, l + c * .25) * .6)
    return base, .86, g.tri("holey-limestone", .16, data=True) * .0003 + g.noise(P, .0012, 4, .6) * .00009


# ---------------------------------------------------------------- timber
def _limb(g, plate, tile, data=False, off=0.0):
    """Plate laid along the fibres of the two nearest limbs, mixed where they join."""
    a = g.tri(plate, tile, p=g.attr("q1", True) + (off, 0, 0), n=g.attr("n1", True), data=data); b = g.tri(plate, tile, p=g.attr("q2", True) + (off, 0, 0), n=g.attr("n2", True), data=data); w = g.attr("w"); return a * w + b * (1 - w)


def _fibre(g, size, stretch, detail=3, rough=.55, seed=0):
    """Fine streaks along the grain."""
    f = lambda k: g.noise(g.attr(k, True) * (1 / stretch, 1, 1), size, detail, rough, seed=seed); w = g.attr("w"); return f("q1") * w + f("q2") * (1 - w)


def _wood(g, plate, tile, hue=.5, sat=1.0, val=1.0, dark=(.030, .018, .010), pale=1.35, relief=.0005, fine=.00010, rough=.80, tone=.2):
    s, c, l = cav(g); P = g.P; k = g.attr("knot"); e = g.attr("end")
    base = g.hsv(_limb(g, plate, tile), h=hue, sat=sat, val=val); st = _fibre(g, .0016, 26, 4, .6, 3); big = _fibre(g, .009, 9, 3, .5, 5)
    base = base * (1 + st * .26 + big * tone); base = g.mix(base, base * .45, g.step(1.0, .35, k) * .8); base = base * (1 + g.math("SINE", k * 9.0) * .12 * g.step(2.2, .8, k))
    base = g.mix(base, base * pale + .008, g.step(.10, .55, s * -1) * .55); base = g.mix(base, base * .42, g.step(.05, .5, c) * .85); base = g.mix(base, dark, g.step(.20, .8, l + c * .35) * .65)
    base = g.mix(base, base * .62, e * g.step(-.4, .5, g.noise(P, .002, 3)))
    h = _limb(g, plate, tile, True) * relief + st * fine + g.noise(P, .0011, 2) * .00003
    return base, rough + st * .05, h


def driftwood(g, m):
    base, r, h = _wood(g, "driftwood", .11, hue=.507, sat=.80, val=1.10, pale=1.5, relief=.0007, fine=.00014, tone=.26); P = g.P; t = g.noise(P, .06, 3, seed=4)
    return g.mix(base, g.hsv(base, sat=.62, val=1.30), g.step(0, .8, t) * .55), r, h


def mopani(g, m):
    """Two woods in one: dark, close-grained heart with an oily polish, and pale sapwood that the sand blast left dry and grooved."""
    s, c, l = cav(g); P = g.P; dark, r, h = _wood(g, "driftwood", .085, hue=.510, sat=.95, val=.82, dark=(.016, .009, .005), pale=1.45, relief=.00022, fine=.00007, tone=.22)
    st, band = _fibre(g, .0013, 22, 4, .6, 13), _fibre(g, .0060, 10, 3, .5, 15); pale = g.mix((.33, .185, .080), (.47, .300, .150), g.step(-.5, .6, band + st * .5)) * (1 + st * .22); pale = g.mix(pale, (.27, .135, .060), g.step(.15, .7, g.noise(P, .018, 4, seed=8)) * .55)
    pale = g.mix(pale, pale * (.50, .40, .32), g.step(.05, .5, c) * .85); pale = g.mix(pale, (.060, .034, .018), g.step(.25, .85, l + c * .3) * .6); pale = g.mix(pale, pale * 1.18, g.step(.1, .5, s * -1) * .5)
    x, y, z = P.xyz(); f = g.noise(P, .070, 3, .5, seed=21) * 1.15 + _fibre(g, .016, 7, 3, .55, 17) * .42 + c * .45 + (z - .055) * 5.5 - y * 5.0 - .10; w = g.step(-.05, .06, f); rim = g.step(-.16, -.02, f) * g.step(.10, .0, f)      # a dark line where the two meet
    base = g.mix(g.mix(dark, pale, w), (.040, .017, .009), rim * .55); return base, g.mixf(.52, .84, w) + st * .05, h * (1 - w) + w * (st * .00030 + band * .00045 + g.noise(P, .0010, 2) * .00004)


def bogwood(g, m):
    base, r, h = _wood(g, "driftwood", .12, hue=.518, sat=.74, val=.95, pale=1.6, relief=.0008, fine=.00018, tone=.30); P = g.P
    return g.mix(base, (.125, .088, .058), g.step(.15, .9, g.noise(P, .05, 4, seed=4)) * .35), r + .04, h


def spider(g, m):
    s, c, l = cav(g); base, r, h = _wood(g, "spider-wood", .085, hue=.497, sat=.92, val=.78, dark=(.075, .040, .020), pale=1.22, relief=.00022, fine=.00006, rough=.74, tone=.20); P = g.P
    bark = g.step(.28, .60, _fibre(g, .012, 5, 4, .6, 9) + g.step(.05, .5, c) * .35 - g.step(.1, .5, s * -1) * .3); base = g.mix(base, (.125, .066, .036) * (_fibre(g, .0022, 8, 3, .6, 8) * .35 + 1), bark * .62)       # shreds of bark stay in the hollows
    tip = g.step(.0042, .0018, g.attr("r")); return g.mix(base, base * (.72, .62, .54), tip * .6), r, h + bark * .00025


def manzanita(g, m):
    s, c, l = cav(g); base, r, h = _wood(g, "spider-wood", .10, hue=.486, sat=1.02, val=.62, dark=(.055, .026, .016), pale=1.2, relief=.00012, fine=.00004, rough=.62, tone=.24); P = g.P
    skin = g.step(-.30, .25, _fibre(g, .016, 6, 4, .55, 12) - g.step(.1, .5, s * -1) * .25); red = g.mix((.185, .062, .036), (.115, .040, .026), g.step(-.5, .5, _fibre(g, .004, 5, 3, .5, 2))); red = red * (1 + _fibre(g, .0014, 9, 3, .6, 6) * .3)
    return g.mix(base, red, skin * .82 * (1 - g.attr("end"))), g.mixf(.70, .48, skin), h + skin * .00022                          # smooth red skin, sandblasted through to pale wood


def bonsai(g, m):
    base, r, h = _wood(g, "driftwood", .075, hue=.503, sat=.60, val=1.75, dark=(.045, .029, .018), pale=1.35, relief=.00035, fine=.00009, tone=.22); P = g.P
    return g.mix(base, (.30, .215, .140), g.step(-.1, .8, _fibre(g, .010, 7, 4, .55, 9)) * .45), r, h


def cholla(g, m):
    s, c, l = cav(g); P = g.P; q = g.attr("q1", True); inn = g.attr("inner"); N = g.N; st = g.noise(q * (.035, 1, 1), .0014, 4, .6, seed=3)
    base = g.hsv(g.tri("spider-wood", .07, p=q, n=N), .495, .72, .80) * (1 + st * .30) * (1 + g.noise(q * (.2, 1, 1), .012, 3, seed=5) * .22); base = g.mix(base, (.36, .285, .20), g.step(-.2, .7, g.noise(P, .03, 4, seed=6)) * .35)
    rim = g.step(.0035, .0004, g.attr("rim")); base = g.mix(base, base * (.66, .58, .50), rim * .6); base = g.mix(base, base * (.62, .52, .42), inn * .8); base = g.mix(base, base * .45, g.step(.08, .6, c + l * .4) * .75); base = g.mix(base, base * 1.25, g.step(.1, .5, s * -1) * .4)
    return base, .84 + st * .05, st * .00012 + g.noise(P, .0011, 3) * .00005


def bamboo(g, m):
    s, c, l = cav(g); P = g.P; w, i, n, r = g.attr("along"), g.attr("idx"), g.attr("node"), g.attr("rad"); cs = g.attr("cs", True); x, y, R = cs.xyz(); k = g.math("FRACT", i * .381 + .2); Q = g.vec(w * .04, x * R, y * R) + g.vec(i * .37, i * .11, 0.0); st = g.noise(Q, .0011, 4, .6, seed=2)
    base = g.hsv(g.tri("bamboo-culm", .09, p=g.vec(x * R + i * .013, y * R, w), n=g.N), h=.5, sat=.90, val=.80); tint = g.mix((1.0, .93, .74), (.66, .74, .50), g.step(.15, .85, k + g.noise(P, .09, 3, seed=4) * .25)); base = base * tint * (1 + st * .14)
    mott = g.step(.35, .75, g.noise(g.vec(w * .5, x * R, y * R) + (0, 3, 0), .006, 5, .62, seed=7)); base = g.mix(base, base * (.52, .40, .28), mott * .55)
    ab = g.math("ABSOLUTE", n); node = g.step(.0055, .0008, ab); base = g.mix(base, base * (.55, .44, .32), node * .75); base = g.mix(base, (.50, .44, .32), g.step(.0016, .0004, g.math("ABSOLUTE", n - .0012)) * .45); base = base * (1 + g.step(.018, .004, n) * g.step(0, .002, n) * .16)
    inner = g.step(.93, .84, r); wood = g.mix((.42, .33, .20), (.26, .19, .11), g.step(-.4, .5, g.noise(P, .0012, 3))); base = g.mix(base, wood, inner); base = g.mix(base, base * .30, g.step(.15, .8, l * .8 + c * .5) * inner * .9)
    base = g.mix(base, base * (.60, .56, .40), g.step(.05, .0, P.xyz()[2] + g.noise(P, .02, 4, seed=8) * .02) * .6); return base, g.mixf(.42, .80, inner) + mott * .12 + st * .05, st * .00004 + g.noise(P, .0012, 3) * .00002


# ---------------------------------------------------------------- botanicals
def leaf(g, m):
    name = "raw:" + str(CACHE / f"{m['plate']}_fill"); uv = g.attr("px", True); u = g.vec(uv.a[:, 0], uv.a[:, 1], 0.0); P = g.P; under = g.step(.4, .6, g.attr("side")); i = g.attr("idx"); k = g.math("FRACT", i * .618 + .15)
    base = g.img(name, u, tile=.13, wrap=False); vein = g.img(name, u, data=True, tile=.13, wrap=False); q = g.vec(uv.a[:, 0], uv.a[:, 1] * 1.5, i * 3.1)
    base = g.hsv(base, h=k * .016 + .497, sat=k * -.20 + .93, val=k * .42 + .70); base = g.mix(base, base * (.44, .38, .34), g.step(.05, .75, g.noise(q, .30, 5, .6, seed=2)) * .75)                    # soaked, darker patches
    back = g.mix(g.hsv(base, h=.508, sat=.80, val=1.12), (.33, .205, .110), .42); base = g.mix(base, back, under); base = g.mix(base, (.050, .036, .026), g.step(.35, .9, g.noise(q, .06, 5, .62, seed=6)) * .5); base = base * (1 + g.noise(q, .008, 3, .6, seed=9) * .16)
    s = under * 1.7 + .55; return base, g.mixf(.58, .72, under) + g.noise(q, .05, 3, seed=4) * .08, vein * s * .00026 + g.noise(q, .016, 3, seed=5) * .00006


def cones(g, m):
    s, c, l = cav(g); P = g.P; r = g.attr("rr"); i = g.attr("idx"); k = g.math("FRACT", i * .618); n = g.noise(P, .0012, 4, .6, seed=k * 9); base = g.mix((.088, .052, .032), (.155, .098, .062), g.step(-.5, .7, n + k - .5))
    base = g.mix(base, (.27, .19, .125), g.step(.72, 1.02, r) * g.step(-.1, .6, g.noise(P, .0021, 3, seed=3)) * .55); base = g.mix(base, base * .28, g.step(.72, .42, r) * .8); base = g.mix(base, base * .5, g.step(.1, .6, c) * .6); base = g.mix(base, base * 1.5, g.step(.12, .6, s * -1) * .45)
    return base, .78 + n * .05, n * .00004 + g.noise(P, .0004, 2) * .000012


def pods(g, m):
    s, c, l = cav(g); P = g.P; L = g.attr("loc", True); k = g.attr("kind"); z = g.attr("ax"); cs = g.attr("cs", True); x, y, _ = cs.xyz(); sd = g.attr("seed"); lotus = g.step(.6, .4, k); boat = g.step(1.4, 1.6, k)
    Q = g.vec(z * .10, x * .03, y * .03); st = g.noise(Q, .0013, 4, .6, seed=2); b = g.noise(L, .012, 5, .6, seed=k * 3)
    a0 = g.mix((.205, .125, .070), (.335, .225, .135), g.step(-.5, .6, b)); a0 = g.mix(a0, (.105, .060, .036), g.step(.3, .9, g.noise(L, .02, 5, .6, seed=8)) * .6)
    a1 = g.mix(g.hsv(g.tri("driftwood", .06, p=L), h=.525, sat=.85, val=1.35), (.21, .135, .078), g.step(-.4, .8, b) * .45 + .30); a2 = g.mix((.125, .066, .038), (.23, .135, .078), g.step(-.4, .6, b))
    base = g.mix(g.mix(a1, a2, boat), a0, lotus) * (1 + st * .28); base = g.mix(base, (.050, .034, .027), sd * lotus * g.step(.05, .5, c + .15) * .85); base = g.mix(base, base * .40, g.step(.10, .7, c * .8 + l * .7) * .8); base = g.mix(base, base * 1.35 + .008, g.step(.1, .5, s * -1) * .5)
    return base, .76 + st * .05, st * .00012 + g.noise(L, .001, 3) * .00004


FAMILY = {k: v for k, v in list(globals().items()) if callable(v) and not k.startswith("_") and k != "cav" and getattr(v, "__module__", "") == __name__}
