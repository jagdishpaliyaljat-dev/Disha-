import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1080, 1920
OUT_DIR = "/data/user/0/ai.antigem/files/home/projects/Disha-/playstore-release/screenshots"
os.makedirs(OUT_DIR, exist_ok=True)

# Fonts
LATIN_BOLD = "/data/user/0/ai.antigem/files/usr/share/fonts/TTF/DejaVuSans-Bold.ttf"
LATIN_REG = "/data/user/0/ai.antigem/files/usr/share/fonts/TTF/DejaVuSans.ttf"
HINDI_VF = "/system/fonts/NotoSansDevanagari-VF.ttf"

def get_font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except:
        return ImageFont.load_default()

font_title_hi = get_font(HINDI_VF, 64)
font_title_en = get_font(LATIN_BOLD, 68)
font_sub_hi = get_font(HINDI_VF, 38)
font_body_hi = get_font(HINDI_VF, 32)
font_body_bold_hi = get_font(HINDI_VF, 36)
font_small_hi = get_font(HINDI_VF, 26)
font_badge = get_font(LATIN_BOLD, 28)
font_exam_pill = get_font(HINDI_VF, 26)

def create_base_canvas(top_color, bottom_color):
    img = Image.new("RGBA", (W, H))
    draw = ImageDraw.Draw(img)
    # Gradient
    r1, g1, b1 = top_color
    r2, g2, b2 = bottom_color
    for y in range(H):
        ratio = y / float(H)
        r = int(r1 + (r2 - r1) * ratio)
        g = int(g1 + (g2 - g1) * ratio)
        b = int(b1 + (b2 - b1) * ratio)
        draw.line([(0, y), (W, y)], fill=(r, g, b, 255))
    
    # Subtle glowing orbs
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse([-150, -150, 450, 450], fill=(255, 255, 255, 22))
    gdraw.ellipse([W - 350, 300, W + 250, 900], fill=(255, 200, 50, 18))
    gdraw.ellipse([100, 1200, 900, 2000], fill=(0, 200, 255, 20))
    glow = glow.filter(ImageFilter.GaussianBlur(80))
    img = Image.alpha_composite(img, glow)
    return img

def draw_header_texts(draw, badge_text, title_hi, subtitle_hi, badge_bg=(255, 107, 0)):
    # Badge
    bbox = font_badge.getbbox(badge_text)
    bw = (bbox[2] - bbox[0]) + 40
    bh = (bbox[3] - bbox[1]) + 20
    bx = (W - bw) // 2
    by = 100
    draw.rounded_rectangle([bx, by, bx + bw, by + bh], radius=bh//2, fill=badge_bg)
    draw.text((bx + 20, by + 8), badge_text, fill=(255, 255, 255), font=font_badge)

    # Title
    t_bbox = font_title_hi.getbbox(title_hi)
    tw = t_bbox[2] - t_bbox[0]
    draw.text(((W - tw) // 2, by + bh + 30), title_hi, fill=(255, 255, 255), font=font_title_hi)

    # Subtitle
    s_bbox = font_sub_hi.getbbox(subtitle_hi)
    sw = s_bbox[2] - s_bbox[0]
    draw.text(((W - sw) // 2, by + bh + 115), subtitle_hi, fill=(210, 225, 245), font=font_sub_hi)

def draw_phone_frame(draw, x, y, w, h):
    # Outer device bezel
    draw.rounded_rectangle([x-10, y-10, x+w+10, y+h+10], radius=54, fill=(15, 23, 42), outline=(71, 85, 105), width=4)
    # Screen background
    draw.rounded_rectangle([x, y, x+w, y+h], radius=46, fill=(10, 15, 30))
    
    # Top Status Bar
    draw.text((x + 40, y + 22), "10:00", fill=(200, 210, 225), font=font_small_hi)
    draw.text((x + w - 140, y + 22), "5G  100%", fill=(200, 210, 225), font=font_small_hi)
    
    # Speaker / Camera notch
    draw.rounded_rectangle([x + w//2 - 70, y + 16, x + w//2 + 70, y + 36], radius=10, fill=(25, 35, 55))

# ==========================================
# SCREENSHOT 1: 5th Option OMR Mastery
# ==========================================
def render_ss1():
    img = create_base_canvas((15, 23, 42), (2, 6, 23))
    draw = ImageDraw.Draw(img)
    draw_header_texts(draw, "⚡ RPSC & RSMSSB NEW PATTERN", "5वां विकल्प (अनुत्तरित प्रश्न) सपोर्ट", "नेगेटिव मार्किंग से बचने का 100% सटीक अभ्यास")
    
    # Phone frame
    px, py, pw, ph = 90, 360, 900, 1500
    draw_phone_frame(draw, px, py, pw, ph)
    
    # App Bar inside phone
    draw.rounded_rectangle([px, py+55, px+pw, py+135], radius=0, fill=(30, 41, 59))
    draw.text((px+40, py+75), "Disha PYQ • Rajasthan Mock Test", fill=(255, 255, 255), font=font_body_bold_hi)
    draw.rounded_rectangle([px+pw-160, py+72, px+pw-30, py+118], radius=12, fill=(234, 88, 12))
    draw.text((px+pw-145, py+80), "LIVE TEST", fill=(255, 255, 255), font=font_badge)

    # Question Card
    card_x, card_y = px + 40, py + 165
    draw.rounded_rectangle([card_x, card_y, card_x + 820, card_y + 360], radius=24, fill=(19, 29, 49), outline=(51, 65, 85), width=2)
    
    draw.rounded_rectangle([card_x+25, card_y+25, card_x+170, card_y+65], radius=8, fill=(37, 99, 235))
    draw.text((card_x+35, card_y+30), "Q. 45 / 150", fill=(255, 255, 255), font=font_small_hi)
    
    draw.text((card_x+25, card_y+90), "राजस्थान के किस जिले में 2026 में 'मरु महोत्सव'", fill=(255, 255, 255), font=font_body_bold_hi)
    draw.text((card_x+25, card_y+145), "का भव्य आयोजन किया गया है?", fill=(255, 255, 255), font=font_body_bold_hi)
    
    draw.text((card_x+25, card_y+220), "Exam: RPSC RAS Pre / RSMSSB CET 2026", fill=(148, 163, 184), font=font_small_hi)
    draw.text((card_x+25, card_y+265), "Subject: Rajasthan Art & Culture • Topic: Fairs & Festivals", fill=(56, 189, 248), font=font_small_hi)

    # 5 Options
    options = [
        ("(A)", "जैसलमेर (Jaisalmer)", False),
        ("(B)", "बाड़मेर (Barmer)", False),
        ("(C)", "बीकानेर (Bikaner)", False),
        ("(D)", "जोधपुर (Jodhpur)", False),
        ("(E)", "अनुत्तरित प्रश्न (Question not attempted)", True),
    ]
    
    opt_y = card_y + 390
    for prefix, opt_text, is_fifth in options:
        if is_fifth:
            fill_bg = (69, 26, 3)
            border_c = (249, 115, 22)
            txt_c = (254, 215, 170)
            badge_c = (234, 88, 12)
        else:
            fill_bg = (15, 23, 42)
            border_c = (51, 65, 85)
            txt_c = (241, 245, 249)
            badge_c = (71, 85, 105)

        draw.rounded_rectangle([card_x, opt_y, card_x + 820, opt_y + 115], radius=18, fill=fill_bg, outline=border_c, width=2)
        
        # OMR Bubble
        draw.ellipse([card_x + 30, opt_y + 32, card_x + 80, opt_y + 82], outline=border_c, width=3)
        draw.text((card_x + 40, opt_y + 38), prefix[1], fill=(255, 255, 255), font=font_badge)
        
        draw.text((card_x + 110, opt_y + 36), opt_text, fill=txt_c, font=font_body_hi)
        
        if is_fifth:
            draw.rounded_rectangle([card_x + 600, opt_y + 35, card_x + 790, opt_y + 80], radius=8, fill=(234, 88, 12))
            draw.text((card_x + 620, opt_y + 42), "5th OPTION", fill=(255, 255, 255), font=font_badge)

        opt_y += 135

    # Bottom Alert Banner
    draw.rounded_rectangle([card_x, opt_y + 10, card_x + 820, opt_y + 110], radius=16, fill=(30, 27, 75), outline=(129, 140, 248), width=2)
    draw.text((card_x + 30, opt_y + 25), "💡 1/3 नेगेटिव मार्किंग से सुरक्षित!", fill=(224, 231, 255), font=font_body_bold_hi)
    draw.text((card_x + 30, opt_y + 68), "यदि उत्तर नहीं आता तो 5वां गोला भरें और पेनल्टी से बचें।", fill=(199, 210, 254), font=font_small_hi)

    out_p = os.path.join(OUT_DIR, "screenshot_1_omr_5th_option.png")
    img.save(out_p, quality=95)
    print("Saved:", out_p)

# ==========================================
# SCREENSHOT 2: 20,000+ Topic Wise PYQ
# ==========================================
def render_ss2():
    img = create_base_canvas((24, 18, 59), (10, 10, 30))
    draw = ImageDraw.Draw(img)
    draw_header_texts(draw, "📚 20,000+ PREVIOUS YEAR QUESTIONS", "विषय और अध्याय अनुसार PYQ", "विस्तृत व्याख्या और शॉर्ट नोट्स के साथ उपलब्ध", badge_bg=(147, 51, 234))

    px, py, pw, ph = 90, 360, 900, 1500
    draw_phone_frame(draw, px, py, pw, ph)

    draw.rounded_rectangle([px, py+55, px+pw, py+135], radius=0, fill=(30, 41, 59))
    draw.text((px+40, py+75), "Disha PYQ • विषय सूची (Subjects)", fill=(255, 255, 255), font=font_body_bold_hi)

    subjects = [
        ("राजस्थान का इतिहास (History)", "3,450 Questions • 28 Topics", (239, 68, 68), "🏰"),
        ("राजस्थान का भूगोल (Geography)", "4,200 Questions • 34 Topics", (16, 185, 129), "🗺️"),
        ("कला एवं संस्कृति (Art & Culture)", "3,850 Questions • 31 Topics", (245, 158, 11), "🎭"),
        ("राजस्थान राजव्यवस्था (Polity)", "2,600 Questions • 22 Topics", (59, 130, 246), "⚖️"),
        ("राजस्थान अर्थव्यवस्था (Economy)", "2,100 Questions • 18 Topics", (168, 85, 247), "📈"),
        ("सामान्य विज्ञान एवं टेक (Science)", "3,800 Questions • 30 Topics", (20, 184, 166), "🔬"),
    ]

    card_x, cur_y = px + 40, py + 165
    for title, subtitle, color, icon in subjects:
        draw.rounded_rectangle([card_x, cur_y, card_x + 820, cur_y + 145], radius=20, fill=(20, 26, 45), outline=(51, 65, 85), width=2)
        
        # Color bar
        draw.rounded_rectangle([card_x + 20, cur_y + 25, card_x + 115, cur_y + 120], radius=16, fill=color)
        draw.text((card_x + 45, cur_y + 50), "PYQ", fill=(255, 255, 255), font=font_badge)

        # Texts
        draw.text((card_x + 140, cur_y + 32), title, fill=(255, 255, 255), font=font_body_bold_hi)
        draw.text((card_x + 140, cur_y + 85), subtitle, fill=(148, 163, 184), font=font_small_hi)

        # Arrow badge
        draw.rounded_rectangle([card_x + 720, cur_y + 45, card_x + 790, cur_y + 98], radius=14, fill=(30, 41, 59))
        draw.text((card_x + 745, cur_y + 53), "›", fill=(255, 255, 255), font=font_title_hi)

        cur_y += 170

    out_p = os.path.join(OUT_DIR, "screenshot_2_subjects_pyq.png")
    img.save(out_p, quality=95)
    print("Saved:", out_p)

# ==========================================
# SCREENSHOT 3: Detailed Explanation & Notes
# ==========================================
def render_ss3():
    img = create_base_canvas((4, 47, 46), (2, 20, 25))
    draw = ImageDraw.Draw(img)
    draw_header_texts(draw, "💡 CONCEPT CLARITY", "प्रत्येक प्रश्न की प्रमाणिक व्याख्या", "Disha 2020 ऑथेंटिक संदर्भ और शॉर्ट नोट्स", badge_bg=(13, 148, 136))

    px, py, pw, ph = 90, 360, 900, 1500
    draw_phone_frame(draw, px, py, pw, ph)

    draw.rounded_rectangle([px, py+55, px+pw, py+135], radius=0, fill=(30, 41, 59))
    draw.text((px+40, py+75), "हल एवं विस्तृत व्याख्या (Solution)", fill=(255, 255, 255), font=font_body_bold_hi)

    card_x, cur_y = px + 40, py + 165
    
    # Question brief box
    draw.rounded_rectangle([card_x, cur_y, card_x + 820, cur_y + 230], radius=20, fill=(19, 29, 49), outline=(51, 65, 85), width=2)
    draw.text((card_x + 30, cur_y + 25), "Q. कालीबंगा सभ्यता की खोज सर्वप्रथम किसने की थी?", fill=(255, 255, 255), font=font_body_bold_hi)
    draw.text((card_x + 30, cur_y + 80), "सही उत्तर: (B) अमलानंद घोष (A. Ghosh) - 1952", fill=(52, 211, 153), font=font_body_bold_hi)
    draw.text((card_x + 30, cur_y + 145), "RPSC 2nd Grade 2022 | RAS Pre 2021 | Patwar 2021", fill=(148, 163, 184), font=font_small_hi)

    cur_y += 260

    # Explanation card
    draw.rounded_rectangle([card_x, cur_y, card_x + 820, cur_y + 700], radius=22, fill=(15, 23, 42), outline=(13, 148, 136), width=3)
    draw.rounded_rectangle([card_x + 25, cur_y + 25, card_x + 230, cur_y + 72], radius=10, fill=(13, 148, 136))
    draw.text((card_x + 40, cur_y + 32), "विस्तृत नोट्स", fill=(255, 255, 255), font=font_badge)

    notes = [
        "• खोज: 1952 में अमलानंद घोष द्वारा की गई।",
        "• उत्खनन कार्य: 1961 से 1969 तक बी.बी. लाल एवं",
        "  बी.के. थापर के निर्देशन में संपन्न हुआ।",
        "• स्थिति: हनुमानगढ़ जिले में घग्घर (सरस्वती) नदी तट पर।",
        "• प्रमुख साक्ष्य: जुते हुए खेत (दोहरी फसल), अग्निकुंड,",
        "  काली चूड़ियां, लकड़ी की नाली और भूकंप के प्राचीनतम साक्ष्य।",
        "• विशेष: दीन-हीन बस्ती (कच्ची ईंटों के मकान मिले हैं)।"
    ]

    ny = cur_y + 105
    for line in notes:
        draw.text((card_x + 35, ny), line, fill=(241, 245, 249), font=font_body_hi)
        ny += 60

    cur_y += 730
    # Exam Repeat Alert
    draw.rounded_rectangle([card_x, cur_y, card_x + 820, cur_y + 150], radius=18, fill=(30, 41, 59), outline=(96, 165, 250), width=2)
    draw.text((card_x + 30, cur_y + 25), "🔥 7 बार परीक्षाओं में दोहराया गया प्रश्न!", fill=(251, 191, 36), font=font_body_bold_hi)
    draw.text((card_x + 30, cur_y + 80), "इस टॉपिक से हर साल 1-2 प्रश्न निश्चित रूप से पूछे जाते हैं।", fill=(203, 213, 225), font=font_small_hi)

    out_p = os.path.join(OUT_DIR, "screenshot_3_detailed_explanation.png")
    img.save(out_p, quality=95)
    print("Saved:", out_p)

# ==========================================
# SCREENSHOT 4: Rajasthan All Exams Coverage
# ==========================================
def render_ss4():
    img = create_base_canvas((30, 27, 75), (15, 10, 45))
    draw = ImageDraw.Draw(img)
    draw_header_texts(draw, "🎯 RAJASTHAN EXAM SPECIAL", "राजस्थान की सभी भर्ती परीक्षाओं हेतु", "RAS, CET, पटवार, VDO, शिक्षक ग्रेड I, II, III", badge_bg=(99, 102, 241))

    px, py, pw, ph = 90, 360, 900, 1500
    draw_phone_frame(draw, px, py, pw, ph)

    draw.rounded_rectangle([px, py+55, px+pw, py+135], radius=0, fill=(30, 41, 59))
    draw.text((px+40, py+75), "लक्ष्य भर्ती परीक्षा चुनें (Target Exam)", fill=(255, 255, 255), font=font_body_bold_hi)

    exams = [
        ("RPSC RAS / RTS", "Pre & Mains PYQs • 1993 - 2025", (225, 29, 72), "🏅"),
        ("RSMSSB CET (Graduation & 12th)", "समान पात्रता परीक्षा सम्पूर्ण हल", (13, 148, 136), "🎓"),
        ("शिक्षक भर्ती (Grade 1st, 2nd, 3rd)", "REET, वरिष्ठ अध्यापक एवं प्राध्यापक", (217, 119, 6), "👨‍🏫"),
        ("राजस्थान पुलिस SI व कांस्टेबल", "कांस्टेबल, उपनिरीक्षक प्रश्न बैंक", (37, 99, 235), "👮"),
        ("पटवार एवं ग्राम विकास अधिकारी (VDO)", "राजस्व एवं पंचायती राज भर्ती", (124, 58, 237), "📜"),
        ("पशु परिचर एवं कनिष्ठ लेखाकार (JA)", "नवीनतम सिलेबस आधारित मॉक टेस्ट", (5, 150, 105), "📑"),
    ]

    card_x, cur_y = px + 40, py + 165
    for title, subtitle, color, icon in exams:
        draw.rounded_rectangle([card_x, cur_y, card_x + 820, cur_y + 145], radius=20, fill=(20, 26, 45), outline=(51, 65, 85), width=2)
        
        # Icon box
        draw.rounded_rectangle([card_x + 20, cur_y + 25, card_x + 115, cur_y + 120], radius=16, fill=color)
        draw.text((card_x + 35, cur_y + 48), "EXAM", fill=(255, 255, 255), font=font_badge)

        # Texts
        draw.text((card_x + 140, cur_y + 32), title, fill=(255, 255, 255), font=font_body_bold_hi)
        draw.text((card_x + 140, cur_y + 85), subtitle, fill=(148, 163, 184), font=font_small_hi)

        # Arrow
        draw.rounded_rectangle([card_x + 720, cur_y + 45, card_x + 790, cur_y + 98], radius=14, fill=(30, 41, 59))
        draw.text((card_x + 745, cur_y + 53), "›", fill=(255, 255, 255), font=font_title_hi)

        cur_y += 170

    out_p = os.path.join(OUT_DIR, "screenshot_4_all_rajasthan_exams.png")
    img.save(out_p, quality=95)
    print("Saved:", out_p)

if __name__ == "__main__":
    render_ss1()
    render_ss2()
    render_ss3()
    render_ss4()
    print("All 4 screenshots generated successfully!")
