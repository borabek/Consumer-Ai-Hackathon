"""Builds Counter's document-reading test set: made-up notices with known answers.

Run:  python3 eval/make_set.py     (needs Pillow)
Writes eval/docs/*.jpg|png|pdf and eval/truth.json. Every document is fictional and marked SAMPLE.
"""
import json, os, random
from datetime import date
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "docs")
os.makedirs(OUT, exist_ok=True)
FONT_DIR = "/usr/share/fonts/truetype/dejavu/"
def font(name, size):
    try: return ImageFont.truetype(FONT_DIR + name, size)
    except OSError: return ImageFont.load_default()
SERIF, SERIF_B, SANS, HAND = "DejaVuSerif.ttf", "DejaVuSerif-Bold.ttf", "DejaVuSans.ttf", "DejaVuSansCondensed-Oblique.ttf"

rng = random.Random(42)
MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"]
def d_num(d): return d.strftime("%d/%m/%Y")
def d_long(d): return f"{d.day} {MONTHS[d.month-1]} {d.year}"
def d_short(d): return d.strftime("%d.%m.%y")
def money(n): return f"£{n:,.0f}" if n == int(n) else f"£{n:,.2f}"

def form4a(c, hand=False):
    W, H = 1240, 1754
    im = Image.new("RGB", (W, H), "#fdfdf8"); g = ImageDraw.Draw(im)
    fv = font(HAND if hand else "DejaVuSansMono.ttf", 30)
    g.text((70, 60), "Form 4A" if c["formType"] == "4A" else "Form 4", font=font(SERIF_B, 54), fill="#111")
    sub = ("Landlord's notice proposing a new rent for assured tenancies in the private rented sector" if c["formType"] == "4A"
           else "Landlord's Notice proposing a new rent under an Assured Periodic Tenancy of premises situated in England")
    g.text((70, 130), sub, font=font(SERIF, 22), fill="#222")
    g.line((70, 170, W - 70, 170), fill="#111", width=3)
    y = 200
    def sec(t):
        nonlocal y; g.rectangle((70, y, W - 70, y + 38), fill="#e8e8e8"); g.text((80, y + 6), t, font=font(SERIF_B, 24), fill="#111"); y += 54
    def row(n, label, val):
        nonlocal y; g.text((80, y), n, font=font(SERIF_B, 22), fill="#111"); g.text((150, y), label, font=font(SERIF, 22), fill="#333")
        g.line((640, y + 32, W - 80, y + 32), fill="#888", width=1); g.text((650, y - 2), val or "", font=fv, fill="#13235e" if hand else "#111"); y += 52
    sec("1. The tenant(s) details"); row("1.1", "Name(s) of tenant(s)", c["tenant"]); row("1.2", "Address of premises", c["address"])
    sec("2. Details of the landlord"); row("2.1", "Name", c["landlord"]); row("2.2", "Contact address", c.get("landlordAddress", ""))
    sec("4. The rent")
    per = "per week" if c["period"] == "week" else c.get("perText", "per month")
    row("4.1", "Current rent", f"{money(c['currentRent'])} {per}" if c.get("showPeriod", True) else money(c["currentRent"]))
    row("4.2", "The tenancy started on", c["fmt"](c["tenancyStart"]) if c.get("tenancyStart") else "")
    row("4.3", "Most recent rent increase was on", c["fmt"](c["lastIncrease"]) if c.get("lastIncrease") else "")
    row("4.4", "First increase after 11 Feb 2003", c["fmt"](c["firstSince2003"]) if c.get("firstSince2003") else "")
    row("4.5", "Proposed new rent", f"{money(c['proposedRent'])} {per}" if c.get("showPeriod", True) else money(c["proposedRent"]))
    row("4.6", "The new rent will start on", c["fmt"](c["startDate"]))
    sec("Signature")
    row("", "Signed", "P. Landlord" if c.get("signed", True) else "")
    row("", "Date", c["fmt"](c["noticeDate"]))
    g.text((70, H - 80), "SAMPLE FOR TESTING. NOT A REAL NOTICE.", font=font(SANS, 22), fill="#b02020")
    return im

def letter(c):
    W, H = 1240, 1754
    im = Image.new("RGB", (W, H), "#ffffff"); g = ImageDraw.Draw(im); f = font(SERIF, 30)
    lines = [c["landlord"], "", c["fmt"](c["noticeDate"]), "", f"Dear {c['tenant']},", "", f"Re: {c['address']}", "",
             "I am writing to let you know that your rent will increase", f"from {money(c['currentRent'])} per month to {money(c['proposedRent'])} per month,",
             f"starting on {c['fmt'](c['startDate'])}.", "", "Please update your standing order.", "", "Kind regards,", c["landlord"], "", "", "SAMPLE FOR TESTING. NOT A REAL LETTER."]
    y = 120
    for ln in lines: g.text((110, y), ln, font=f, fill="#111"); y += 46
    return im

def phone_photo(im, strength):
    """Simulate a phone photo: rotation, shadow, blur, low contrast, JPEG."""
    bg = Image.new("RGB", (im.width + 240, im.height + 240), (95, 80, 64)); bg.paste(im, (120, 120))
    bg = bg.rotate(rng.uniform(-6, 6) * strength, resample=Image.BICUBIC, expand=False, fillcolor=(95, 80, 64))
    shade = Image.new("L", bg.size, 0); sd = ImageDraw.Draw(shade)
    sd.ellipse((-bg.width // 2, -bg.height // 3, bg.width, int(bg.height * 0.8)), fill=int(70 * strength))
    bg = Image.composite(Image.new("RGB", bg.size, (30, 30, 30)), bg, shade.filter(ImageFilter.GaussianBlur(160)))
    bg = bg.filter(ImageFilter.GaussianBlur(0.6 + 1.6 * strength))
    bg = ImageEnhance.Contrast(bg).enhance(1 - 0.35 * strength)
    return bg.resize((bg.width * 3 // 4, bg.height * 3 // 4))

D = date
base = dict(tenant="Alex Sample", address="Flat 3, 12 Sample Road, London E8 1ZZ", landlord="Harbour Lane Lettings Ltd",
            landlordAddress="1 Example Yard, London E1 0ZZ", period="month", formType="4A")
cases = [
  dict(id="01_clean", currentRent=1650, proposedRent=1950, tenancyStart=D(2025,3,1), startDate=D(2027,1,1), noticeDate=D(2026,10,20), fmt=d_num),
  dict(id="02_long_dates", currentRent=1200, proposedRent=1290, tenancyStart=D(2024,6,15), startDate=D(2027,2,15), noticeDate=D(2026,11,30), fmt=d_long),
  dict(id="03_short_dates", currentRent=980, proposedRent=1050, tenancyStart=D(2023,9,1), lastIncrease=D(2025,9,1), firstSince2003=D(2024,9,1), startDate=D(2026,12,1), noticeDate=D(2026,9,25), fmt=d_short),
  dict(id="04_weekly", period="week", currentRent=310, proposedRent=335, tenancyStart=D(2024,1,8), startDate=D(2027,1,4), noticeDate=D(2026,10,26), fmt=d_num),
  dict(id="05_pence", currentRent=1545.78, proposedRent=1650, tenancyStart=D(2022,5,1), lastIncrease=D(2025,5,1), firstSince2003=D(2023,5,1), startDate=D(2026,12,1), noticeDate=D(2026,9,28), fmt=d_num),
  dict(id="06_unsigned", currentRent=900, proposedRent=990, tenancyStart=D(2024,2,1), startDate=D(2027,2,15), noticeDate=D(2026,11,10), fmt=d_num, signed=False, landlordAddress=""),
  dict(id="07_no_period", currentRent=2100, proposedRent=2300, tenancyStart=D(2024,4,1), startDate=D(2027,2,1), noticeDate=D(2026,11,20), fmt=d_num, showPeriod=False),
  dict(id="08_pcm", currentRent=1400, proposedRent=1500, tenancyStart=D(2025,1,10), startDate=D(2027,1,10), noticeDate=D(2026,11,5), fmt=d_long, perText="pcm"),
  dict(id="09_old_form4", formType="4", currentRent=1100, proposedRent=1180, tenancyStart=D(2023,7,1), startDate=D(2026,7,1), noticeDate=D(2026,4,28), fmt=d_num),
  dict(id="10_letter", formType="letter", currentRent=1350, proposedRent=1500, startDate=D(2027,1,1), noticeDate=D(2026,11,15), fmt=d_long),
  dict(id="11_handwritten", currentRent=850, proposedRent=925, tenancyStart=D(2024,10,1), startDate=D(2027,1,1), noticeDate=D(2026,10,22), fmt=d_num, hand=True),
  dict(id="12_handwritten_long", currentRent=1725, proposedRent=1850, tenancyStart=D(2023,3,20), lastIncrease=D(2025,3,20), firstSince2003=D(2024,3,20), startDate=D(2027,3,20), noticeDate=D(2026,12,1), fmt=d_long, hand=True),
]
truth = []
for c in cases:
    c = {**base, **c}
    im = letter(c) if c["formType"] == "letter" else form4a(c, hand=c.get("hand", False))
    variants = [("scan", None), ("photo", 0.6), ("bad_photo", 1.0), ("pdf", None)]
    for vname, strength in variants[:2] if c["id"] not in ("01_clean", "06_unsigned", "07_no_period", "11_handwritten") else variants:
        name = f"{c['id']}_{vname}"
        if vname == "scan": path = name + ".png"; im.convert("L").resize((930, 1316)).save(os.path.join(OUT, path), optimize=True)
        elif vname == "pdf": path = name + ".pdf"; im.convert("RGB").resize((930, 1316)).save(os.path.join(OUT, path), "PDF", resolution=110)
        else: path = name + ".jpg"; phone_photo(im, strength).save(os.path.join(OUT, path), quality=72)
        iso = lambda d: d.isoformat() if d else None
        sec = None
        if c["formType"] == "4A":
            sec = {k: "filled" for k in ["tenantNames", "propertyAddress", "landlordName", "landlordAddress", "currentRent", "tenancyStart", "newRent", "startDate", "signature"]}
            if not c.get("landlordAddress"): sec["landlordAddress"] = "blank"
            if not c.get("signed", True): sec["signature"] = "blank"
        truth.append({"file": path, "variant": vname, "formType": c["formType"], "currentRent": c["currentRent"], "proposedRent": c["proposedRent"],
                      "period": None if not c.get("showPeriod", True) else c["period"], "startDate": iso(c["startDate"]), "noticeDate": iso(c["noticeDate"]),
                      "tenancyStart": iso(c.get("tenancyStart")), "lastIncrease": iso(c.get("lastIncrease")), "firstSince2003": iso(c.get("firstSince2003")), "sections": sec})
json.dump(truth, open(os.path.join(HERE, "truth.json"), "w"), indent=1)
print(len(truth), "documents written to", OUT)
