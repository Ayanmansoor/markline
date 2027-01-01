# New heels collection: banner guide (Google Gemini)

Use this guide to make the home page banner for the new heels collection, for desktop and mobile.

## 1. Sizes

| Banner | Shape | Final file | Keep empty |
|---|---|---|---|
| Desktop | 16:9 | 2560 × 1440 px, WebP, under 2 MB | Top 30%, and 5% on the left and right |
| Mobile | 4:5 | 1080 × 1350 px, WebP, under 2 MB | Top 20%, and 6% on the left and right |

**Why the top must be empty:** the home page banner is 780 px high and the website cuts the image from the top. On a 1920 px wide screen, a 16:9 banner loses its top 28%. Put only wall, window or soft background there, never the headline, a face or a shoe. Screens wider than 1920 px cut more.

```text
Desktop, 16:9
+--------------------------------------------------+
|        EMPTY: wall and light only (top 30%)      |
|--------------------------------------------------|
|                          |                       |
|   MODEL + HEELS          |   HEADLINE            |
|   left 5% to 52%         |   short line          |
|                          |   SHOP NOW            |
|   heels large and sharp  |   right 57% to 94%    |
+--------------------------------------------------+
```

## 2. Brand rules

| Item | Rule |
|---|---|
| Brand name | Markline only. No other brand name, logo or slogan. |
| Mood | Elegant, festive, bright and clean |
| Setting | White or ivory interior, arched windows, marble floor, small gold details |
| Text colour | Near black, `#0F0F10` |
| Accent | Soft gold, used in small amounts |
| Headline font | Bold, clean sans-serif, with one line in an elegant serif |
| Button | Near black box with white text |
| Hero of the image | The heels. They must be the sharpest and brightest part. |

Use reference banners only for size and layout. Do not copy another brand's text, offer, model or scene.

## 3. Text on the banner

| Part | Text |
|---|---|
| Small line | NEW COLLECTION |
| Headline | THE NEW HEELS EDIT |
| Support line | Block heels, kitten heels and festive sparkle. |
| Button | SHOP NOW |

Other headlines: `STEP INTO SOMETHING NEW`, `NEW HEELS. NEW MOOD.`, `JUST LANDED: HEELS`

Add a discount or code only if that coupon is active in the CMS. Check the percentage, minimum order and code before publishing.

## 4. Products to use

Photos are in `D:\work\new-products`.

| Product | Good for | Look for the prompt |
|---|---|---|
| Rhinestone Mesh Mules, Mauve Pink | **Main banner** | Mauve pink block heel mule, sheer mesh upper with fan-shaped lines of pink stones, square open toe |
| Rhinestone Mesh Mules, Black | Evening banner | Same design in black with dark grey stones |
| Black Stone Work Heels | Wedding, festive | Black block heel, raised curved mesh upper covered in dark stones, round open toe |
| Black & White Bow Kitten Heels | Party, modern | Low kitten heel, white bow-style band, sparkling knot, glossy black square toe |
| Cross Strap Flower Heels | Day, family events | Black or dusty pink crossed straps with a small gold-tone flower, block heel |
| Taupe Buckle Mules | Office, neutral | Taupe wide band with a large rose gold-tone ornament, square toe, block heel |
| Blue Strappy Sandals | Casual, summer | Blue wide front band with slim crossing straps, block heel |
| Grey Toe Ring Sandals | Ethnic daily wear | Grey toe ring sandal with a gold-tone buckle, low kitten heel |

Attach 3 or 4 photos of each product: side, front angle, top and close-up. Use one product for a model banner and at most three for a collection banner.

## 5. Gemini rules

1. Set the aspect ratio in the tool: 16:9 for desktop, 4:5 for mobile. Choose 2K or higher.
2. Attach the product photos before pasting the prompt.
3. Generate a version **without text** first. Once the picture is right, add the text in Canva or Photoshop. This gives sharp text and correct spelling.
4. Ask for one change at a time. If the shoe changes, start again with the original photos.
5. Use a fictional model. Do not attach or name a real person.

## 6. Prompt A: main desktop banner with a model

Attach the Mauve Pink Rhinestone Mesh photos.

```text
Create a premium fashion campaign banner for the Indian women's footwear brand
"Markline", announcing a new heels collection.

FORMAT
Wide landscape banner, 16:9 aspect ratio, high resolution.

PRODUCT (most important)
The model wears the exact heels from the attached photos: mauve pink block
heel mules with a sheer mesh upper, fan-shaped lines of small pink stones, a
square open toe, a beige insole and a tan sole.
Use the photos as the only source. Keep the shape, heel height, colour, stone
pattern and toe shape exactly the same. Left and right shoes are a matching
pair. Do not redesign them and do not add straps or logos.

LAYOUT
- The top 30% of the image contains only soft white wall and window light. No
  face, text, shoe or important object is in this area.
- Left side, from 5% to 52% of the width: the model.
- Right side, from 57% to 94% of the width: clean, bright, empty background
  for text.
- Keep 5% empty space at the left and right edges.

MODEL AND POSE
A fictional adult Indian woman, elegant and confident, with a natural
expression. She sits on a low white marble step, leaning back slightly, with
her legs extended towards the camera. Her head stays below the top 30% of the
image. Both heels are fully visible in the lower part of the image, close to
the camera, large and in perfect focus.
Outfit: a deep wine festive outfit with an embroidered blouse and flowing
draped trousers that end above the ankle, so the fabric never covers the
heels. Small gold earrings.

SCENE
Bright ivory interior with tall arched windows, subtle wall mouldings, white
flowers in a gold vase and a polished marble floor with soft reflections.
The background is slightly out of focus.

CAMERA AND LIGHT
Low camera angle near shoe height, 35 mm lens look. Soft natural daylight from
the windows, gentle shadows, true product colours. The stones have a small,
natural sparkle.

QUALITY
Looks like a real professional fashion photograph. Natural skin texture,
correct hands, feet and toes, realistic fabric. No plastic skin, no
illustration and no 3D look.

DO NOT ADD
Text, letters, logo, watermark, price, discount, button, other brand names,
other people or other shoes.
```

### To let Gemini add the text

Replace the last section of the prompt with this:

```text
TEXT
Place this text in the empty area on the right, left-aligned and below the top
30% of the image. Spell it exactly as written and add no other words:
Small line: NEW COLLECTION
Headline, very large: THE NEW HEELS EDIT
Support line: Block heels, kitten heels and festive sparkle.
Button: SHOP NOW
Text colour is near black, #0F0F10. The headline is a bold, clean sans-serif.
The button is a near black box with white text. Keep generous space between
the lines.

DO NOT ADD
Logo, watermark, price, discount, other brand names, other people or other
shoes.
```

## 7. Prompt B: collection banner without a model

Attach photos of Mauve Pink Rhinestone Mesh, Black & White Bow and Blue Strappy.

```text
Create a premium product campaign banner for the Indian women's footwear brand
"Markline", announcing a new heels collection.

FORMAT
Wide landscape banner, 16:9 aspect ratio, high resolution.

PRODUCTS (most important)
Show exactly three single shoes, each copied exactly from the attached photos:
1. Mauve pink block heel mule with sheer mesh and fan-shaped lines of stones
2. Black and white kitten heel with a bow-style band and sparkling knot
3. Blue block heel sandal with slim crossing straps
Keep each shape, heel, colour and detail the same. Do not mix the designs.

LAYOUT
- The top 30% of the image contains only soft ivory wall and light.
- Left side, from 5% to 55% of the width: the three shoes on white marble
  steps of different heights, side view, toes pointing right. They do not
  overlap. The mauve pink shoe is in front and the largest.
- Right side, from 60% to 94% of the width: clean, empty background for text.

SCENE AND LIGHT
Ivory wall, white marble steps, a few white flowers and one small gold object.
Soft daylight from the left, gentle natural shadows, true product colours. All
three shoes are in sharp focus.

QUALITY
Looks like a real studio photograph, not a 3D render.

DO NOT ADD
Text, letters, logo, watermark, price, discount, people or other shoes.
```

## 8. Mobile banner

Do not crop the desktop banner. Use Prompt A or B again with the same photos, and replace `FORMAT` and `LAYOUT` with this:

```text
FORMAT
Portrait banner, 4:5 aspect ratio, high resolution.

LAYOUT
- The top 20% of the image contains only soft white wall and window light.
- From 20% to 48% of the height: clean, bright, empty background for text.
- From 48% to 96% of the height: the heels, large and in perfect focus.
- If there is a model, show her only from the waist down.
- Keep 6% empty space at the left and right edges.
```

If you use this with Prompt A, also delete the sentence about her head.

## 9. Fix a bad result

| Problem | Send this |
|---|---|
| Shoe design changed | `Replace the shoes with the exact pair from the attached photos. Keep everything else the same.` |
| Head or text too high | `Move the model and all text down so the top 30% is only empty wall. Keep everything else the same.` |
| Heels too small | `Move the camera closer to the heels so they are larger. Keep both fully visible.` |
| Dress covers the heels | `Shorten the fabric so both heels are fully visible. Keep everything else the same.` |
| Feet or hands look wrong | `Correct the anatomy of the feet and hands. Keep the shoes and pose the same.` |
| Looks artificial | `Make it look like an unedited camera photo, with natural skin texture and natural light.` |
| Spelling is wrong | `Remove all text and keep the area empty.` Then add the text in Canva. |

## 10. Check before uploading

- [ ] The heels match the real product
- [ ] The top 30% (desktop) or 20% (mobile) has nothing important
- [ ] Spelling is correct and there is no other brand name
- [ ] Any offer shown is active in the CMS
- [ ] Feet, toes and hands look natural
- [ ] No Gemini mark is visible in the corner
- [ ] Files are the right size and under 2 MB
- [ ] The banner links to the heels collection, and those products are live

After uploading, check the home page on a phone, a laptop and a large screen.
